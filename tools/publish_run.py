#!/usr/bin/env python3
"""Publish a gather run as an edition, change a story's place, or package the gather skill.

Usage:
  python3 tools/publish_run.py add RUN_FILE [--report FILE] [--details FILE]
  python3 tools/publish_run.py priority STORY_ID N [--edition YYYY-MM-DD]
  python3 tools/publish_run.py move STORY_ID --above OTHER_ID [--edition YYYY-MM-DD]
  python3 tools/publish_run.py package

add       validates the run file, writes it as digests/<year>/<end date>.json
          (replacing an edition with the same end date), files the report and
          details under runs/<year>/<end date>/, updates the source list in the
          gather skill's searches.json, builds the site, and prints a summary.
priority  sets one story's priority (1, 2 or 3) in an edition, the latest by
          default, re-sorts that edition by the format's rank rule, and builds.
move      places one story directly above another in an edition, keeping its
          priority, and builds. That edition then keeps this order.
package   writes ai-news-gather.skill, the gather skill as a zip for claude.ai.

Exit status: 0 done, 1 an input or an edition has problems.
"""
import argparse
import json
import shutil
import sys
import zipfile
from datetime import date
from pathlib import Path

import build_site
from build_site import ROOT, rf

SKILL = ROOT / ".claude" / "skills" / "ai-news-gather"
SEARCHES = SKILL / "searches.json"
SOURCE_WEEKS = 5     # weeks of results kept in each source's "kept" list
FLAG_AFTER = 2       # weeks with nothing kept before a source is listed
REMOVE_AFTER = 3     # weeks with nothing kept before a source is removed
REPORT_SECTIONS = ("Run conditions", "For you to check")


def stop(message):
    print(message)
    sys.exit(1)


def edition_path(end):
    return ROOT / "digests" / end[:4] / f"{end}.json"


def section(text, heading):
    """The body of one '## heading' section of a Markdown report, or None."""
    lines, inside = [], False
    for line in text.splitlines():
        if line.startswith("## "):
            inside = line[3:].strip() == heading
            continue
        if inside:
            lines.append(line)
    body = "\n".join(lines).strip()
    return body or None


def update_sources(editions):
    """Set each source's "kept" counts from recent editions and apply the removal
    rule in the gather skill's maintaining.md. Returns lines for the summary."""
    searches = json.loads(SEARCHES.read_text(encoding="utf-8"))
    weeks = {}  # (year, week) -> latest edition that week
    for edition in editions:
        weeks[date.fromisoformat(edition["id"]).isocalendar()[:2]] = edition
    recent = [weeks[w] for w in sorted(weeks, reverse=True)]

    notes, structural = [], False
    for block in searches["blocks"]:
        ran = [e for e in recent if e["data"]["run"].get("mode") in ("full", block["cadence"])]
        for kind in ("listings", "queries", "scopes"):
            kept_entries = []
            for entry in block.get(kind, []):
                counts = [sum(1 for i in e["data"]["items"] if i["found_via"] == entry["id"]) for e in ran]
                if counts:
                    entry["kept"] = counts[:SOURCE_WEEKS]
                if any(counts) and entry.get("status") != "proven":
                    entry["status"], structural = "proven", True
                    notes.append(f"{entry['id']} is now proven")
                idle = counts[:REMOVE_AFTER]
                if entry.get("status") in ("trial", "proven") and len(idle) == REMOVE_AFTER and not any(idle):
                    structural = True
                    notes.append(f"{entry['id']} removed: nothing kept in {REMOVE_AFTER} weeks")
                    continue
                if entry.get("status") in ("trial", "proven") and len(counts) >= FLAG_AFTER and not any(counts[:FLAG_AFTER]):
                    notes.append(f"{entry['id']} kept nothing in {FLAG_AFTER} weeks; removed after {REMOVE_AFTER}")
                kept_entries.append(entry)
            if kind in block:
                block[kind] = kept_entries
    if structural:
        searches["version"] = f"{recent[0]['id']}-publish"
    rf.write_json(str(SEARCHES), searches)
    return notes


def links_for(editions, end):
    """Lines describing how the edition's stories join earlier ones."""
    stories = build_site.mark(editions)
    edition = next(e for e in editions if e["id"] == end)
    lines = []
    for item in edition["data"]["items"]:
        first_edition, first = stories[item["story"]][0]
        if first_edition is edition:
            continue
        how = "same page" if first["id"] == item["id"] else "linked by related addresses"
        lines.append(f"{item['id']} \"{item['headline']}\" repeats {first['id']} \"{first['headline']}\" "
                     f"(edition {first_edition['id']}, {how})")
    return lines


def build_or_stop():
    editions, problems = build_site.build()
    if problems:
        stop("The site was not built. Fix these first:\n  " + "\n  ".join(problems))
    return editions


def add(args):
    try:
        run_file = json.loads(Path(args.run_file).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        stop(f"Cannot read {args.run_file}: {error}")
    problems = rf.validate_run_file(run_file)
    if problems:
        stop("Not published. The run file has problems:\n  " + "\n  ".join(problems))

    end = run_file["run"]["range_end"]
    target = edition_path(end)
    replaced = target.exists()
    rf.write_json(str(target), run_file)
    runs = ROOT / "runs" / end[:4] / end
    report = None
    for given, name in ((args.report, "report.md"), (args.details, "details.md")):
        if given:
            runs.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(given, runs / name)
    if args.report:
        report = Path(args.report).read_text(encoding="utf-8")

    editions, problems = build_site.load_editions()
    if problems:
        stop("Saved the edition, but other editions have problems:\n  " + "\n  ".join(problems))
    notes = update_sources(editions)
    links = links_for(editions, end)
    built = build_or_stop()

    run = run_file["run"]
    print(f"{'Replaced' if replaced else 'Added'} the edition of {end}: {run['item_count']} stories, "
          f"{run['digest_count']} in the digest. {len(built)} edition(s) built into _site/.")
    print("\nRepeats of earlier stories:" if links else "\nRepeats of earlier stories: none")
    for line in links:
        print("  " + line)
    print("\nSource list:" if notes else "\nSource list: counts updated, no other changes")
    for line in notes:
        print("  " + line)
    current = json.loads(SEARCHES.read_text(encoding="utf-8"))["version"]
    if run.get("searches_version") != current:
        print(f"\nThe gather skill's source list is now version {current}; this run used "
              f"{run.get('searches_version')}. If you gather on claude.ai, package the skill and upload the new copy.")
    if report is None:
        print("\nNo run report given.")
    else:
        for heading in REPORT_SECTIONS:
            print(f"\nFrom the run report, {heading}:\n" + (section(report, heading) or "(section missing)"))


def find_story(args, story_id):
    """The edition named by --edition (the latest by default) and one of its stories."""
    editions, problems = build_site.load_editions()
    if problems:
        stop("Fix these editions first:\n  " + "\n  ".join(problems))
    end = args.edition or editions[-1]["id"]
    edition = next((e for e in editions if e["id"] == end), None)
    if edition is None:
        stop(f"No edition ends {end}.")
    item = next((i for i in edition["data"]["items"] if i["id"] == story_id), None)
    if item is None:
        stop(f"No story {story_id} in the edition of {end}.")
    return edition["data"], item, end


def save_order(data, end):
    """Number the edition's items in their list order, write it, and build."""
    for rank, entry in enumerate(data["items"], 1):
        entry["rank"] = rank
    rf.write_json(str(edition_path(end)), data)
    build_or_stop()


def priority(args):
    data, item, end = find_story(args, args.story_id)
    before = item["rank"]
    item["priority"] = args.n
    data["items"].sort(key=rf.rank_key)
    counts = [sum(1 for i in data["items"] if i["priority"] == p) for p in (1, 2, 3)]
    data["run"].update(lead_count=counts[0], digest_count=counts[0] + counts[1], register_only_count=counts[2])
    save_order(data, end)
    print(f"\"{item['headline']}\" is now priority {args.n}, rank {item['rank']} (was {before}) in the edition of {end}.")


def move(args):
    data, item, end = find_story(args, args.story_id)
    other = next((i for i in data["items"] if i["id"] == args.above), None)
    if other is None or other is item:
        stop(f"No other story {args.above} in the edition of {end}.")
    before = item["rank"]
    data["items"].remove(item)
    data["items"].insert(data["items"].index(other), item)
    save_order(data, end)
    print(f"\"{item['headline']}\" is now rank {item['rank']} (was {before}), above \"{other['headline']}\", "
          f"in the edition of {end}.")


def package(_args):
    target = ROOT / "ai-news-gather.skill"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(SKILL.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                archive.write(path, path.relative_to(SKILL.parent))
    print(f"Wrote {target.name}. Upload it to claude.ai to replace the gather skill there.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    adding = commands.add_parser("add", help="publish a run file as an edition")
    adding.add_argument("run_file")
    adding.add_argument("--report", help="the run report (Markdown)")
    adding.add_argument("--details", help="the run details (Markdown)")
    adding.set_defaults(handler=add)
    ranking = commands.add_parser("priority", help="change a story's priority")
    ranking.add_argument("story_id")
    ranking.add_argument("n", type=int, choices=[1, 2, 3])
    ranking.add_argument("--edition", help="end date of the edition (default: the latest)")
    ranking.set_defaults(handler=priority)
    moving = commands.add_parser("move", help="place a story above another, keeping its priority")
    moving.add_argument("story_id")
    moving.add_argument("--above", required=True, help="id of the story to place it above")
    moving.add_argument("--edition", help="end date of the edition (default: the latest)")
    moving.set_defaults(handler=move)
    packing = commands.add_parser("package", help="zip the gather skill for claude.ai")
    packing.set_defaults(handler=package)
    args = parser.parse_args()
    args.handler(args)


if __name__ == "__main__":
    main()
