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
import json
import os
import shutil
import sys
from datetime import date, datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / ".claude" / "skills" / "ai-news-gather" / "scripts"))
import register_format as rf  # noqa: E402

SITE = ROOT / "_site"
PAGE_FILES = ["index.html", "styleguide.html", "css", "js", "fonts"]

# Top picks: the first TOP_PICKS stories by rank. When none of them carries
# RESERVED_TOPIC, the highest-ranked story that does, at a priority no lower
# than RESERVED_MAX_PRIORITY, takes the last place.
TOP_PICKS = 5
RESERVED_TOPIC = "drupal"
RESERVED_MAX_PRIORITY = 2

FEED_EDITIONS = 10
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


def choose_picks(items):
    """Mark the top picks in one edition's items, which are in rank order."""
    top = items[:TOP_PICKS]
    if top and not any(RESERVED_TOPIC in i["topics"] for i in top):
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
        choose_picks(items)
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
        record = {key: item[key] for key in ("id", "story", "headline", "date", "source", "topics", "action",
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
    base = site_url.rstrip("/") + "/" if site_url else ""
    entries = []
    for edition in editions[:FEED_EDITIONS]:
        run, items = edition["data"]["run"], edition["data"]["items"]
        link = f"{base}?edition={edition['id']}"
        try:
            published = datetime.fromisoformat(str(run.get("generated")).replace("Z", "+00:00"))
        except ValueError:
            published = datetime.fromisoformat(edition["id"]).replace(tzinfo=timezone.utc)
        picks = [i for i in items if i["pick"]]
        body = "<ul>" + "".join(f"<li><strong>{escape(i['headline'])}</strong> {escape(i['why'])}</li>"
                                for i in picks) + "</ul>"
        title = f"Edition of {long_date(edition['id'])}: {items[0]['headline']}"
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
