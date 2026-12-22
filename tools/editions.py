#!/usr/bin/env python3
"""Add a gather run as an edition, change a story's place, or package a skill for upload.

Nothing here puts the site online: pushing to main does that.

Usage:
  python3 tools/editions.py add RUN_FILE [--report FILE] [--details FILE]
  python3 tools/editions.py take STORY [STORY ...] --from RUN_FILE [--edition YYYY-MM-DD]
  python3 tools/editions.py priority STORY N [--edition YYYY-MM-DD]
  python3 tools/editions.py move STORY --above OTHER [--edition YYYY-MM-DD]
  python3 tools/editions.py reserve on|off [--edition YYYY-MM-DD]
  python3 tools/editions.py package [gather|thumbnails]

add       validates the run file, writes it as digests/<year>/<end date>.json
          (replacing an edition with the same end date), files the report and
          details under runs/<year>/<end date>/, updates the source list in the
          gather skill's searches.json, builds the site, and prints a summary
          ending with the files it changed.
take      copies stories from another run file for the same dates into an edition,
          the latest by default, updates its counts and the source list, and
          builds. A story already in the edition gets the other run's text and
          keeps its place. The run's claims_checked and mismatches_fixed still
          count only the run the edition was added from.
priority  sets one story's priority (1, 2 or 3) in an edition, the latest by
          default, re-sorts that edition by the format's rank rule, and builds.
move      places one story directly above another in an edition, keeping its
          priority, and builds. That edition then keeps this order.
reserve   turns the top picks' reserved place on or off for one edition, the
          latest by default, and builds. Off, the picks are the edition's first
          stories by rank; the rule is at the top of tools/build_site.py.
package   writes ai-news-gather.zip (the default) or ai-news-thumbnails.zip, the
          skill's folder as a zip to upload to another agent, such as claude.ai.

STORY and OTHER are a story's id or words from its headline that match only that story.

Exit status: 0 done, 1 an input or an edition has problems.
"""
import argparse
import json
import shutil
import sys
import zipfile
from collections import Counter
from datetime import date
from pathlib import Path

import build_site
from build_site import ROOT, rf

SKILL = ROOT / ".agents" / "skills" / "ai-news-gather"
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
        searches["version"] = f"{recent[0]['id']}-edition"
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
        stop("Edition not added. The run file has problems:\n  " + "\n  ".join(problems))

    end = run_file["run"]["range_end"]
    target = edition_path(end)
    replaced = target.exists()
    rf.write_json(str(target), run_file)
    changed = [target]
    runs = ROOT / "runs" / end[:4] / end
    report = None
    for given, name in ((args.report, "report.md"), (args.details, "details.md")):
        if given:
            runs.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(given, runs / name)
            changed.append(runs / name)
    if args.report:
        report = Path(args.report).read_text(encoding="utf-8")

    editions, problems = build_site.load_editions()
    if problems:
        stop("Saved the edition, but other editions have problems:\n  " + "\n  ".join(problems))
    sources_before = SEARCHES.read_text(encoding="utf-8")
    notes = update_sources(editions)
    if SEARCHES.read_text(encoding="utf-8") != sources_before:
        changed.append(SEARCHES)
    links = links_for(editions, end)
    built = build_or_stop()

    run = run_file["run"]
    print(f"{'Replaced' if replaced else 'Added'} the edition of {end}: {run['item_count']} stories, "
          f"{run['digest_count']} in the digest. {len(built)} edition(s) built into _site/.")
    if replaced:
        print("This replaced an existing edition with the same end date. "
              "Any priority changes or moves made to that edition are gone.")
    print("\nRepeats of earlier stories:" if links else "\nRepeats of earlier stories: none")
    for line in links:
        print("  " + line)
    print("\nSource list:" if notes else "\nSource list: counts updated, no other changes")
    for line in notes:
        print("  " + line)
    current = json.loads(SEARCHES.read_text(encoding="utf-8"))["version"]
    if run.get("searches_version") != current:
        print(f"\nThe gather skill's source list is now version {current}; this run used "
              f"{run.get('searches_version')}. If you gather with an uploaded copy of the skill, package it and upload the new one.")
    if report is None:
        print("\nNo run report given, so there are no run conditions or stories to check to show.")
    else:
        for heading in REPORT_SECTIONS:
            print(f"\nFrom the run report, {heading}:\n" + (section(report, heading) or "(section missing)"))
    print_changed(changed)


def print_changed(paths):
    print("\nChanged files, for git:\n  " + " ".join(str(p.relative_to(ROOT)) for p in paths))


def load_edition(args):
    """The edition named by --edition, the latest by default."""
    editions, problems = build_site.load_editions()
    if problems:
        stop("Fix these editions first:\n  " + "\n  ".join(problems))
    end = args.edition or editions[-1]["id"]
    edition = next((e for e in editions if e["id"] == end), None)
    if edition is None:
        stop(f"No edition ends {end}.")
    return edition["data"], end


def find_story(items, wanted, end):
    """The one story whose id is `wanted`, or whose headline contains it."""
    matches = [i for i in items if i["id"] == wanted] or \
              [i for i in items if wanted.lower() in i["headline"].lower()]
    if len(matches) != 1:
        found = "".join(f"\n  {i['id']}  {i['headline']}" for i in matches)
        stop(f"{len(matches)} stories in the edition of {end} match {wanted!r}." +
             (f" Use one of these ids:{found}" if found else ""))
    return matches[0]


def save_order(data, end):
    """Number the edition's items in their list order, write it, and build."""
    for rank, entry in enumerate(data["items"], 1):
        entry["rank"] = rank
    rf.write_json(str(edition_path(end)), data)
    build_or_stop()


def priority(args):
    data, end = load_edition(args)
    item = find_story(data["items"], args.story, end)
    before = item["rank"]
    item["priority"] = args.n
    data["items"].sort(key=rf.rank_key)
    counts = [sum(1 for i in data["items"] if i["priority"] == p) for p in (1, 2, 3)]
    data["run"].update(lead_count=counts[0], digest_count=counts[0] + counts[1], register_only_count=counts[2])
    save_order(data, end)
    print(f"\"{item['headline']}\" is now priority {args.n}, rank {item['rank']} (was {before}) in the edition of {end}.")
    print_changed([edition_path(end)])


def move(args):
    data, end = load_edition(args)
    item = find_story(data["items"], args.story, end)
    other = find_story(data["items"], args.above, end)
    if other is item:
        stop("A story cannot be placed above itself.")
    before = item["rank"]
    data["items"].remove(item)
    data["items"].insert(data["items"].index(other), item)
    save_order(data, end)
    print(f"\"{item['headline']}\" is now rank {item['rank']} (was {before}), above \"{other['headline']}\", "
          f"in the edition of {end}.")
    print_changed([edition_path(end)])


def place(items, item):
    """Put one story into an edition's items. A story on the same page is replaced
    where it stands and keeps its priority; a new one goes after the last story of
    its priority or higher. Returns True when it replaced one."""
    for n, existing in enumerate(items):
        if existing["id"] == item["id"]:
            items[n] = {**item, "priority": existing["priority"]}
            return True
    after = [n for n, existing in enumerate(items) if existing["priority"] <= item["priority"]]
    items.insert(after[-1] + 1 if after else 0, item)
    return False


def count_items(run, items):
    """Set the run totals that can be counted from the items."""
    priorities = Counter(i["priority"] for i in items)
    new = [i for i in items if not i["source_known"]]
    sites = sorted({i["source_domain"] for i in new})
    run.update(item_count=len(items), lead_count=priorities[1], digest_count=priorities[1] + priorities[2],
               register_only_count=priorities[3], new_sources=sites, new_source_count=len(sites),
               new_source_item_count=len(new),
               by_main_topic=dict(sorted(Counter(i["topics"][0] for i in items).items())),
               by_any_topic=dict(sorted(Counter(t for i in items for t in i["topics"]).items())))


def take(args):
    data, end = load_edition(args)
    try:
        other = json.loads(Path(args.run_file).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        stop(f"Cannot read {args.run_file}: {error}")
    problems = rf.validate_run_file(other)
    if problems:
        stop("Nothing taken. The run file has problems:\n  " + "\n  ".join(problems))
    for key in ("range_start", "range_end"):
        if other["run"][key] != data["run"][key]:
            stop(f"Nothing taken. The run file's {key} is {other['run'][key]}; the edition's is {data['run'][key]}.")

    taken = [find_story(other["items"], wanted, end) for wanted in args.stories]
    lines = [f"{'Replaced' if place(data['items'], item) else 'Added'} \"{item['headline']}\"" for item in taken]
    count_items(data["run"], data["items"])
    data["run"].setdefault("combined_with", []).append(
        {"generated": other["run"].get("generated"), "taken": [item["id"] for item in taken]})
    save_order(data, end)

    sources_before = SEARCHES.read_text(encoding="utf-8")
    notes = update_sources(build_site.load_editions()[0])
    changed = [edition_path(end)]
    if SEARCHES.read_text(encoding="utf-8") != sources_before:
        changed.append(SEARCHES)
    print("\n".join(lines))
    print(f"The edition of {end} now has {data['run']['item_count']} stories, {data['run']['digest_count']} in the digest.")
    for line in notes:
        print("Source list: " + line)
    print_changed(changed)


def reserve(args):
    data, end = load_edition(args)
    if args.state == "off":
        data["run"]["reserved_place"] = False
    else:
        data["run"].pop("reserved_place", None)
    rf.write_json(str(edition_path(end)), data)
    build_or_stop()
    print(f"The reserved place in the top picks is {args.state} for the edition of {end}.")
    print_changed([edition_path(end)])


def package(args):
    skill = SKILL.parent / f"ai-news-{args.skill}"
    target = ROOT / f"{skill.name}.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(skill.rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                archive.write(path, path.relative_to(skill.parent))
    print(f"Wrote {target.name}. Upload it to the agent that runs the {args.skill} skill, in place of any older copy.")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    adding = commands.add_parser("add", help="add a run file as an edition")
    adding.add_argument("run_file")
    adding.add_argument("--report", help="the run report (Markdown)")
    adding.add_argument("--details", help="the run details (Markdown)")
    adding.set_defaults(handler=add)
    taking = commands.add_parser("take", help="copy stories from another run file into an edition")
    taking.add_argument("stories", nargs="+", metavar="story", help="a story's id, or words from its headline")
    taking.add_argument("--from", dest="run_file", required=True, help="the run file to copy them from")
    taking.add_argument("--edition", help="end date of the edition (default: the latest)")
    taking.set_defaults(handler=take)
    ranking = commands.add_parser("priority", help="change a story's priority")
    ranking.add_argument("story", help="the story's id, or words from its headline")
    ranking.add_argument("n", type=int, choices=[1, 2, 3])
    ranking.add_argument("--edition", help="end date of the edition (default: the latest)")
    ranking.set_defaults(handler=priority)
    moving = commands.add_parser("move", help="place a story above another, keeping its priority")
    moving.add_argument("story", help="the story's id, or words from its headline")
    moving.add_argument("--above", required=True, help="the other story's id, or words from its headline")
    moving.add_argument("--edition", help="end date of the edition (default: the latest)")
    moving.set_defaults(handler=move)
    reserving = commands.add_parser("reserve", help="turn the top picks' reserved place on or off")
    reserving.add_argument("state", choices=["on", "off"])
    reserving.add_argument("--edition", help="end date of the edition (default: the latest)")
    reserving.set_defaults(handler=reserve)
    packing = commands.add_parser("package", help="zip a skill for upload to another agent")
    packing.add_argument("skill", nargs="?", choices=["gather", "thumbnails"], default="gather")
    packing.set_defaults(handler=package)
    args = parser.parse_args()
    args.handler(args)


if __name__ == "__main__":
    main()
