#!/usr/bin/env python3
"""Rebuild the site's generated data from the files in digests/.

Run from anywhere:  python3 tools/build_site_data.py [--out DIR]

Writes three files (into the site folder, or DIR if given):
  editions.json  the list of editions, newest first
  register.json  a short record of every story in every edition, with follow-ups
  feed.xml       an RSS feed with one entry per edition

Uses only the Python standard library. Each digest file is named for the last
day it covers, for example digests/2026-12-08.json. If any file is broken or
uses an unknown format, the script stops without writing anything, so the
published site keeps working.

Set the SITE_URL environment variable to the site's public address so the feed
can use full links. The GitHub workflow does this automatically.
"""
import json
import os
import re
import sys
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from urllib.parse import urlsplit
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
KNOWN_FORMATS = {"2"}   # keep in step with SETTINGS.knownFormats in js/config.js
FEED_STORIES = 5        # stories listed per edition in the feed
SITE_TITLE = "AI News You Can Use"
SITE_DESCRIPTION = "Useful AI news for Drupal professionals: what happened, why it matters and whether you need to do anything."


def read_edition(path):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", path.stem):
        raise ValueError("file name must be a date such as 2026-12-08.json")
    data = json.loads(path.read_text(encoding="utf-8"))
    version = str((data.get("format") or {}).get("version", "2"))
    if version not in KNOWN_FORMATS:
        raise ValueError(f"digest format {version} is not supported yet (known: {', '.join(sorted(KNOWN_FORMATS))})")
    items = data.get("items")
    if not isinstance(items, list) or not items:
        raise ValueError("no stories found under 'items'")
    items = sorted((i for i in items if isinstance(i, dict)), key=lambda i: i.get("rank") or 9999)
    return {"id": path.stem, "file": f"digests/{path.name}", "run": data.get("run") or {}, "items": items}


def canonical(url):
    """A web address reduced to the parts that identify the page."""
    try:
        parts = urlsplit(str(url).strip())
    except ValueError:
        return None
    host = parts.netloc.lower().removeprefix("www.")
    if not host:
        return None
    return host + parts.path.rstrip("/") + ("?" + parts.query if parts.query else "")


def find_follow_ups(editions):
    """Map each story id to later stories that list it under 'related'."""
    seen = {}        # canonical url -> (edition id, story id)
    follow_ups = {}  # story id -> list of later stories
    for edition in sorted(editions, key=lambda e: e["id"]):
        for item in edition["items"]:
            for related in item.get("related") or []:
                earlier = seen.get(canonical((related or {}).get("url")))
                if earlier and earlier[1] != item.get("id"):
                    entry = {"id": item.get("id"), "edition": edition["id"], "headline": item.get("headline")}
                    if entry not in follow_ups.setdefault(earlier[1], []):
                        follow_ups[earlier[1]].append(entry)
        for item in edition["items"]:
            key = canonical(item.get("url"))
            if key:
                seen.setdefault(key, (edition["id"], item.get("id")))
    return follow_ups


def edition_summary(edition):
    run = edition["run"]
    return {
        "id": edition["id"],
        "file": edition["file"],
        "range_start": run.get("range_start"),
        "range_end": run.get("range_end") or edition["id"],
        "generated": run.get("generated"),
        "item_count": len(edition["items"]),
        "lead_headlines": [i.get("headline") for i in edition["items"][:3] if i.get("headline")],
    }


def register_items(editions, follow_ups):
    for edition in editions:
        for item in edition["items"]:
            record = {
                "id": item.get("id"),
                "edition": edition["id"],
                "headline": item.get("headline"),
                "date": item.get("date"),
                "source": item.get("source"),
                "topics": item.get("topics") or [],
                "action": item.get("action"),
                "priority": item.get("priority"),
                "rank": item.get("rank"),
            }
            if follow_ups.get(item.get("id")):
                record["follow_ups"] = follow_ups[item["id"]]
            yield record


def long_date(value):
    try:
        day = datetime.strptime(str(value)[:10], "%Y-%m-%d")
    except ValueError:
        return str(value)
    return f"{day.day} {day:%B %Y}"


def feed(editions, site_url):
    base = site_url.rstrip("/") + "/" if site_url else ""
    entries = []
    for edition in editions:
        run = edition["run"]
        link = f"{base}?edition={edition['id']}"
        try:
            published = datetime.fromisoformat(str(run.get("generated")).replace("Z", "+00:00"))
        except ValueError:
            published = datetime.strptime(edition["id"], "%Y-%m-%d").replace(tzinfo=timezone.utc)
        stories = "".join(
            "<li><strong>" + escape(str(i.get("headline") or "")) + "</strong> " + escape(str(i.get("why") or "")) + "</li>"
            for i in edition["items"][:FEED_STORIES])
        body = "<ul>" + stories + "</ul>"
        lead = edition["items"][0].get("headline") or ""
        title = "Edition of " + long_date(run.get("range_end") or edition["id"]) + ": " + lead
        permalink = "true" if base else "false"
        entries.append(
            "    <item>\n"
            f"      <title>{escape(title)}</title>\n"
            f"      <link>{escape(link)}</link>\n"
            f'      <guid isPermaLink="{permalink}">{escape(link)}</guid>\n'
            f"      <pubDate>{format_datetime(published)}</pubDate>\n"
            f"      <description>{escape(body)}</description>\n"
            "    </item>")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0">\n  <channel>\n'
        f"    <title>{escape(SITE_TITLE)}</title>\n    <link>{escape(base or './')}</link>\n"
        f"    <description>{escape(SITE_DESCRIPTION)}</description>\n    <language>en-GB</language>\n"
        + "\n".join(entries) + "\n  </channel>\n</rss>\n")


def main():
    out = ROOT
    if "--out" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--out") + 1]).resolve()
        out.mkdir(parents=True, exist_ok=True)

    editions, problems = [], []
    for path in sorted((ROOT / "digests").glob("*.json")):
        try:
            editions.append(read_edition(path))
        except Exception as error:  # report every broken file, then stop
            problems.append(f"{path.name}: {error}")
    if problems:
        print("Nothing was written. Fix these files first:", *problems, sep="\n  ")
        return 1
    if not editions:
        print("No digest files found in digests/.")
        return 1

    editions.sort(key=lambda e: e["id"], reverse=True)
    follow_ups = find_follow_ups(editions)

    def write(name, text):
        (out / name).write_text(text, encoding="utf-8")

    def as_json(value, **options):
        return json.dumps(value, ensure_ascii=False, **options) + "\n"

    write("editions.json", as_json({"editions": [edition_summary(e) for e in editions]}, indent=2))
    write("register.json", as_json({"items": list(register_items(editions, follow_ups))}, separators=(",", ":")))
    write("feed.xml", feed(editions, os.environ.get("SITE_URL", "")))

    stories = sum(len(e["items"]) for e in editions)
    print(f"Wrote editions.json, register.json and feed.xml: {len(editions)} edition(s), {stories} stories, "
          f"{sum(len(v) for v in follow_ups.values())} follow-up link(s). Latest: {editions[0]['id']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
