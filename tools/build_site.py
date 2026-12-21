#!/usr/bin/env python3
"""Build the complete site into _site/ from the page files and digests/.

Usage: python3 tools/build_site.py

Every edition is validated with the gather skill's format definition. If any
is broken, nothing is written and the previous _site/ stays as it was.

Work across editions happens here, once, and is written into each edition's
copy in _site/: which stories are new, which repeat an earlier story, which
later stories follow one up, and which are the top picks. The page only reads
these marks.

Set SITE_URL to the public address so the feed carries full links; the GitHub
workflow does this.
"""
import hashlib
import json
import os
import re
import shutil
import sys
from datetime import date, datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / ".agents" / "skills" / "ai-news-gather" / "scripts"))
import register_format as rf  # noqa: E402

SITE = ROOT / "_site"
PAGE_FILES = ["index.html", "css", "js", "fonts", "img"]

# Top picks: the first TOP_PICKS stories by rank. When none of them carries
# RESERVED_TOPIC, the highest-ranked story that does, at a priority no lower
# than RESERVED_MAX_PRIORITY, takes the last place. An edition whose run block
# has "reserved_place": false keeps its first TOP_PICKS stories as they are.
TOP_PICKS = 5
RESERVED_TOPIC = "drupal"
RESERVED_MAX_PRIORITY = 2

FEED_EDITIONS = 10
FEED_STORIES = 5
SITE_TITLE = "AI News You Can Use"
SITE_DESCRIPTION = "Useful AI news for Drupal professionals: what happened, why it matters, and whether you need to do anything."


def edition_files():
    return sorted((ROOT / "digests").glob("*/*.json"))


def read_edition(path):
    """One edition, validated. Raises ValueError naming what is wrong."""
    data = json.loads(path.read_text(encoding="utf-8"))
    problems = rf.validate_run_file(data)
    if problems:
        raise ValueError("; ".join(problems[:5]))
    end = data["run"]["range_end"]
    if path.stem != end or path.parent.name != end[:4]:
        raise ValueError(f"an edition ending {end} belongs at digests/{end[:4]}/{end}.json")
    return {"id": end, "file": f"digests/{end[:4]}/{end}.json", "data": data}


def load_editions():
    """Every edition, oldest first, and a list of problems (empty when all are valid)."""
    editions, problems = [], []
    for path in edition_files():
        try:
            editions.append(read_edition(path))
        except (ValueError, OSError) as error:
            problems.append(f"{path.relative_to(ROOT)}: {error}")
    editions.sort(key=lambda e: e["id"])
    return editions, problems


def link_stories(editions):
    """Give every item a story key. An item joins an earlier edition's story when
    its page is listed under that story's related addresses, or the reverse, or
    it is the same page. Items in one edition never join each other.

    Returns {story key: [(edition, item), ...]} in edition order, and sets
    item["story"] on every item."""
    known = {}    # normalised address -> story key, from earlier editions only
    stories = {}
    for edition in editions:
        added = {}
        for item in edition["data"]["items"]:
            addresses = [item["url"]] + [r["url"] for r in item["related"]]
            keys = [rf.normalise(a) for a in addresses]
            story = next((known[k] for k in keys if k in known), item["id"])
            item["story"] = story
            stories.setdefault(story, []).append((edition, item))
            for k in keys:
                added.setdefault(k, story)
        for k, story in added.items():
            known.setdefault(k, story)
    return stories


def choose_picks(items, reserve=True):
    """Mark the top picks in one edition's items, which are in rank order."""
    top = items[:TOP_PICKS]
    if reserve and top and not any(RESERVED_TOPIC in i["topics"] for i in top):
        reserved = next((i for i in items[TOP_PICKS:]
                         if RESERVED_TOPIC in i["topics"] and i["priority"] <= RESERVED_MAX_PRIORITY), None)
        if reserved:
            top = top[:-1] + [reserved]
    for item in items:
        item["pick"] = item in top


def mark(editions):
    """Add the page's marks to every item, and each edition's count of new stories."""
    stories = link_stories(editions)
    for edition in editions:
        items = edition["data"]["items"]
        choose_picks(items, edition["data"]["run"].get("reserved_place", True))
        fresh = [i for i in items if stories[i["story"]][0][0] is edition]
        edition["new_count"] = len(fresh) if 0 < len(fresh) < len(items) else None
        for item in items:
            appearances = stories[item["story"]]
            item["new"] = edition["new_count"] is not None and item in fresh
            item["also_in"] = [e["id"] for e, _ in appearances if e["id"] < edition["id"]]
            # A later appearance on a different page is a follow-up; on the same page, a repeat.
            item["follow_ups"] = [{"id": i["id"], "edition": e["id"], "headline": i["headline"]}
                                  for e, i in appearances if e["id"] > edition["id"] and i["id"] != item["id"]]
    return stories


def search_index(stories):
    """Each story once, at its newest appearance, grouped by that edition's year."""
    years = {}
    for appearances in stories.values():
        edition, item = appearances[-1]
        record = {key: item[key] for key in ("id", "story", "headline", "date", "url", "source", "topics", "action",
                                             "priority", "rank", "pick", "also_in", "follow_ups")}
        record["edition"] = edition["id"]
        years.setdefault(edition["id"][:4], []).append(record)
    return years


def edition_entry(edition):
    run = edition["data"]["run"]
    items = edition["data"]["items"]
    return {"id": edition["id"], "file": edition["file"], "range_start": run["range_start"],
            "range_end": run["range_end"], "generated": run.get("generated"), "item_count": len(items),
            "new_count": edition["new_count"], "lead_headline": items[0]["headline"]}


def long_date(value):
    day = date.fromisoformat(value)
    return f"{day:%B} {day.day}, {day.year}"


def feed(editions, site_url):
    """The RSS feed: one item per edition, listing only the stories new in it,
    so a subscriber is never sent a story twice. Top picks come first, then the
    rest by rank, up to FEED_STORIES, with a count of any more. An edition with
    nothing new gets no item."""
    base = site_url.rstrip("/") + "/" if site_url else ""
    entries = []
    for edition in editions[:FEED_EDITIONS]:
        run, items = edition["data"]["run"], edition["data"]["items"]
        fresh = [i for i in items if not i["also_in"]]
        if not fresh:
            continue
        shown = sorted(fresh, key=lambda i: not i["pick"])[:FEED_STORIES]
        link = f"{base}?edition={edition['id']}"
        try:
            published = datetime.fromisoformat(str(run.get("generated")).replace("Z", "+00:00"))
        except ValueError:
            published = datetime.fromisoformat(edition["id"]).replace(tzinfo=timezone.utc)
        body = "<ul>" + "".join(f"<li><strong>{escape(i['headline'])}</strong> {escape(i['why'])}</li>"
                                for i in shown) + "</ul>"
        more = len(fresh) - len(shown)
        if more:
            body += f'<p><a href="{escape(link)}">{more} more new {"story" if more == 1 else "stories"} in this edition</a></p>'
        title = f"Edition of {long_date(edition['id'])}: {shown[0]['headline']}"
        entries.append(
            "    <item>\n"
            f"      <title>{escape(title)}</title>\n"
            f"      <link>{escape(link)}</link>\n"
            f'      <guid isPermaLink="{"true" if base else "false"}">{escape(link)}</guid>\n'
            f"      <pubDate>{format_datetime(published)}</pubDate>\n"
            f"      <description>{escape(body)}</description>\n"
            "    </item>")
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n'
            f"    <title>{escape(SITE_TITLE)}</title>\n    <link>{escape(base or './')}</link>\n"
            f"    <description>{escape(SITE_DESCRIPTION)}</description>\n    <language>en-US</language>\n"
            + "\n".join(entries) + "\n  </channel>\n</rss>\n")


PRELOAD_MARKER = "<!-- preload hints:"
# Scripts left out of the modulepreload hints: the head script, which is not a
# module and goes into the page inline, and every script whose name starts with
# NOT_PRELOADED_PREFIX, the circuit title's modules, which load only for a
# reader who turned the title effect on.
NOT_PRELOADED = {"head.js"}
NOT_PRELOADED_PREFIX = "circuit-"
HEAD_SCRIPT = '<script src="js/head.js"></script>'


def add_preloads(page):
    """Put preload hints into the built index.html in place of its marker line:
    every module the page imports and the edition list, so they load together
    instead of one after another. The head script preloads the edition."""
    modules = sorted(p.name for p in (ROOT / "js").glob("*.js")
                     if p.name not in NOT_PRELOADED and not p.name.startswith(NOT_PRELOADED_PREFIX))
    hints = [f'<link rel="modulepreload" href="js/{name}">' for name in modules]
    hints.append('<link rel="preload" href="editions.json" as="fetch" crossorigin>')
    lines = page.read_text(encoding="utf-8").splitlines(keepends=True)
    marked = [i for i, line in enumerate(lines) if line.startswith(PRELOAD_MARKER)]
    if len(marked) != 1:
        raise ValueError(f"index.html needs exactly one line starting {PRELOAD_MARKER}")
    lines[marked[0]] = "".join(hint + "\n" for hint in hints)
    page.write_text("".join(lines), encoding="utf-8")


def inline_head(page, latest):
    """Replace the page's head script tag with the script itself, so it runs
    without waiting for a request. The tag carries the latest edition's file,
    which the script preloads unless the address names another."""
    text = page.read_text(encoding="utf-8")
    if text.count(HEAD_SCRIPT) != 1:
        raise ValueError(f"{page.name} needs exactly one {HEAD_SCRIPT}")
    script = (page.parent / "js" / "head.js").read_text(encoding="utf-8")
    page.write_text(text.replace(HEAD_SCRIPT, f'<script data-latest="{latest["file"]}">\n{script}</script>'), encoding="utf-8")


def fingerprint(data):
    return hashlib.sha256(data).hexdigest()[:10]


def version_assets(site):
    """Stamp every address of a stylesheet, script or font in the built site
    with a fingerprint of its content (css/site.css?v=3f2a...), so a browser
    fetches a changed file fresh and never mixes an old file with new ones.

    Fonts and stylesheets are stamped one by one. Scripts share one stamp for
    all of them: a script's stamp has to change when anything it imports
    changes, and one stamp over every script does that simply. Data files are
    left as they are; the page checks them on every visit.

    Returns the stamp for each address, keyed like 'css/site.css'."""
    fonts = {f"fonts/{p.name}": fingerprint(p.read_bytes()) for p in (site / "fonts").glob("*.woff2")}
    stamps = dict(fonts)

    def font_url(m):
        if m[1] not in fonts:
            raise ValueError(f"a stylesheet refers to {m[1]}, which is not a .woff2 in fonts/")
        return f'url("../{m[1]}?v={fonts[m[1]]}")'

    for css in sorted((site / "css").glob("*.css")):
        text = re.sub(r'url\("\.\./(fonts/[^"?]+)"\)', font_url, css.read_text(encoding="utf-8"))
        css.write_text(text, encoding="utf-8")
        stamps[f"css/{css.name}"] = fingerprint(text.encode())
    scripts = sorted((site / "js").glob("*.js"))
    script_stamp = fingerprint(b"".join(p.read_bytes() for p in scripts))
    for js in scripts:
        stamps[f"js/{js.name}"] = script_stamp
        # Relative imports: from './x.js', import('./x.js') and import './x.js'.
        text = re.sub(r"""(\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)(['"])(\./[\w.-]+\.js)\2""",
                      lambda m: f"{m[1]}{m[2]}{m[3]}?v={script_stamp}{m[2]}", js.read_text(encoding="utf-8"))
        js.write_text(text, encoding="utf-8")
    for page in sorted(site.glob("*.html")):
        text = re.sub(r'\b(href|src)="((?:css|js|fonts)/[^"?]+)"',
                      lambda m: f'{m[1]}="{m[2]}?v={stamps[m[2]]}"' if m[2] in stamps else m[0],
                      page.read_text(encoding="utf-8"))
        page.write_text(text, encoding="utf-8")
    check_stamped(site)
    return stamps


# An asset address in a form the stamping does not match, left without ?v=.
UNSTAMPED = {
    "css": re.compile(r"""url\(\s*['"]?(?!data:)([^'")?]+)['"]?\s*\)"""),
    "js": re.compile(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]((?:\.{1,2}/|/)[^'"?\s]+)['"]"""),
    "html": re.compile(r'\b(?:href|src)="((?:\./|/)?(?:css|js|fonts)/[^"?]+)"'),
}


def check_stamped(site):
    """Stop the build if any stylesheet, script or font address went unstamped,
    since one unstamped file is enough for a browser to mix old with new."""
    found = []
    for kind, glob in (("css", "css/*.css"), ("js", "js/*.js"), ("html", "*.html")):
        for path in sorted(site.glob(glob)):
            found += [f"{path.relative_to(site)}: {m}" for m in UNSTAMPED[kind].findall(path.read_text(encoding="utf-8"))]
    if found:
        raise ValueError("asset addresses left without a fingerprint:\n  " + "\n  ".join(found))


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def build():
    """Build the site. Returns (editions newest first, problems)."""
    editions, problems = load_editions()
    if problems or not editions:
        return [], problems or ["no editions found under digests/<year>/"]
    stories = mark(editions)
    editions.reverse()

    staging = ROOT / "_site.new"
    shutil.rmtree(staging, ignore_errors=True)
    for name in PAGE_FILES:
        source = ROOT / name
        if source.is_dir():
            shutil.copytree(source, staging / name)
        else:
            staging.mkdir(exist_ok=True)
            shutil.copy2(source, staging / name)
    add_preloads(staging / "index.html")
    inline_head(staging / "index.html", editions[0])
    # After the preloads, so each modulepreload address is stamped like the
    # import it stands for.
    version_assets(staging)
    for edition in editions:
        write_json(staging / edition["file"], edition["data"])
    years = search_index(stories)
    for year, records in years.items():
        write_json(staging / "search" / f"{year}.json", {"items": records})
    write_json(staging / "editions.json", {"editions": [edition_entry(e) for e in editions],
                                           "search_years": sorted(years, reverse=True)})
    (staging / "feed.xml").write_text(feed(editions, os.environ.get("SITE_URL", "")), encoding="utf-8")

    shutil.rmtree(SITE, ignore_errors=True)
    staging.rename(SITE)
    return editions, []


def main():
    editions, problems = build()
    if problems:
        print("Nothing was built. Fix these first:", *problems, sep="\n  ")
        return 1
    stories = sum(len(e["data"]["items"]) for e in editions)
    print(f"Built _site/: {len(editions)} edition(s), {stories} stories. Latest: {editions[0]['id']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
