#!/usr/bin/env python3
"""Merge one run file into the master register.

Usage:
  python3 merge_register.py data/register.json register-run-YYYY-MM-DD.json [--dry-run]
      [--same NEW_ID=EXISTING_ID ...] [--distinct NEW_ID ...] [--replace ID ...]

The rules, and the practice each follows:

1. Check before changing. The run file and the master are both validated
   first; if either has a problem, nothing is written.
2. Stable ids. An item is matched by its id. A new id is added.
3. The first version stands. An item already in the master is not rewritten
   by a later run: a re-run words the same news differently, and published
   text should not churn. This also keeps anything the owner edited by hand.
   Use --replace ID to take the newer version on purpose.
4. Related links only grow. A later run's related links are added to the
   item; a link once marked opened stays opened.
5. Disagreement is reported, not resolved silently. If a later run gives a
   different date, title, site or basis for the same id, the master keeps its
   value and the report lists the difference.
6. Possible duplicates go to a person. A new item whose page is listed as
   related by an existing item, or which lists an existing item's page as
   related, may be the same story under another address. It is held and
   reported, not added. Rerun with --same NEW=EXISTING to record it as an
   alias of the existing item, or --distinct NEW to add it as its own item.
7. The same input twice changes nothing.
8. Every item records where it came from: first_run and last_run hold the
   end dates of the first and latest runs that carried it.
9. The file is replaced in one step, so a failure never leaves it half written.

The master is {"format": ..., "runs": [...], "items": [...]}. Items are in
order of first_run (newest first), then rank within that run.

Exit status: 0 done (held items are reported, not an error), 1 an input file
has problems and nothing was written, 2 the command could not be used.
"""
import argparse
import copy
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import register_format as rf  # noqa: E402

FORMAT_FIELDS = set(rf.ORDER)
FACT_FIELDS = ["date", "title", "source_domain", "basis"]
MERGE_FIELDS = {
    "first_run": "End date of the first run that carried the item. rank is the item's position in that run.",
    "last_run": "End date of the latest run that carried the item.",
    "aliases": "Ids of other pages recorded as the same story.",
}


def fail(message, code=2):
    print(message, file=sys.stderr)
    sys.exit(code)


def empty_master():
    return {"format": master_format(), "runs": [], "items": []}


def master_format():
    block = rf.format_block()
    block["fields"].update(MERGE_FIELDS)
    block["notes"][-1] = "Items are in order of first_run, newest first, then rank."
    return block


def validate_master(master):
    if not isinstance(master, dict) or not isinstance(master.get("items"), list) or not isinstance(master.get("runs"), list):
        return ['the master must be an object with "format", "runs" and "items"']
    version = (master.get("format") or {}).get("version")
    if version != rf.FORMAT_VERSION:
        return [f"master format version is {version!r}; this script reads version {rf.FORMAT_VERSION!r}"]
    errs, seen = [], set()
    for n, item in enumerate(master["items"], 1):
        label = f"master item {n}"
        errs += rf.validate_record(item, label)
        if not isinstance(item, dict):
            continue
        for field in ("first_run", "last_run"):
            if not rf.is_date(item.get(field)):
                errs.append(f"{label}: {field} must be a date")
        if not isinstance(item.get("aliases"), list):
            errs.append(f"{label}: aliases must be a list")
        for key in [item.get("id")] + list(item.get("aliases") or []):
            if key in seen:
                errs.append(f"{label}: id {key} appears twice in the master")
            seen.add(key)
    return errs


def union_related(existing, incoming):
    """Add incoming related links to existing ones. Returns True if anything changed."""
    by_url = {rf.normalise(r["url"]): r for r in existing}
    changed = False
    for r in incoming:
        key = rf.normalise(r["url"])
        if key not in by_url:
            entry = {"url": r["url"], "opened": r["opened"]}
            existing.append(entry)
            by_url[key] = entry
            changed = True
        elif r["opened"] and not by_url[key]["opened"]:
            by_url[key]["opened"] = True
            changed = True
    return changed


def possible_duplicate(item, master_items):
    """The existing item that may be the same story as this new one, or None."""
    url = rf.normalise(item["url"])
    related = {rf.normalise(r["url"]) for r in item["related"]}
    for existing in master_items:
        if url in {rf.normalise(r["url"]) for r in existing["related"]}:
            return existing, "the existing item lists this page as related"
        if rf.normalise(existing["url"]) in related:
            return existing, "this item lists the existing item's page as related"
    return None, None


def merge(master, run_file, same=None, distinct=(), replace=()):
    """Merge a validated run file into a validated master, in place.

    Returns a report: dict of lists (added, unchanged, updated, replaced, aliased, held, conflicts)
    and "changed" (bool)."""
    same, distinct, replace = dict(same or {}), set(distinct), set(replace)
    run = run_file["run"]
    end = run["range_end"]
    report = {k: [] for k in ("added", "unchanged", "updated", "replaced", "aliased", "held", "conflicts")}
    before = json.dumps(master, sort_keys=True)
    index = {}
    for item in master["items"]:
        index[item["id"]] = item
        for alias in item["aliases"]:
            index[alias] = item

    incoming_ids = {i["id"] for i in run_file["items"]}
    for new_id, old_id in same.items():
        if new_id not in incoming_ids:
            fail(f"--same {new_id}={old_id}: {new_id} is not an item in this run file")
        if old_id not in index:
            fail(f"--same {new_id}={old_id}: {old_id} is not an item in the master")
    for wanted in (distinct | replace) - incoming_ids:
        fail(f"{wanted} is not an item in this run file")

    for item in run_file["items"]:
        existing = index.get(item["id"])
        if existing is None and item["id"] in same:
            existing = index[same[item["id"]]]
            existing["aliases"].append(item["id"])
            union_related(existing["related"], [{"url": item["url"], "opened": True}] + [
                r for r in item["related"] if rf.normalise(r["url"]) != rf.normalise(existing["url"])])
            existing["last_run"] = max(existing["last_run"], end)
            index[item["id"]] = existing
            report["aliased"].append((item, existing))
            continue
        if existing is None:
            other, reason = (None, None) if item["id"] in distinct else possible_duplicate(item, master["items"])
            if other is not None:
                report["held"].append((item, other, reason))
                continue
            record = copy.deepcopy(item)
            record.update({"first_run": end, "last_run": end, "aliases": []})
            master["items"].append(record)
            index[record["id"]] = record
            report["added"].append(record)
            continue
        if item["id"] in replace and item["id"] == existing["id"]:
            for field in FORMAT_FIELDS - {"related", "rank"}:
                existing[field] = copy.deepcopy(item[field])
            union_related(existing["related"], item["related"])
            existing["last_run"] = max(existing["last_run"], end)
            report["replaced"].append(existing)
            continue
        if item["id"] == existing["id"]:
            for field in FACT_FIELDS:
                if item[field] != existing[field]:
                    report["conflicts"].append((existing, field, existing[field], item[field]))
        grew = union_related(existing["related"], [
            r for r in item["related"] if rf.normalise(r["url"]) != rf.normalise(existing["url"])])
        later = end > existing["last_run"]
        if later:
            existing["last_run"] = end
        report["updated" if grew or later else "unchanged"].append(existing)

    entry = {k: run.get(k) for k in ("range_start", "range_end", "mode", "generated", "item_count")}
    if entry not in master["runs"] and (report["added"] or report["updated"] or report["replaced"]
                                        or report["aliased"] or not master["runs"]):
        master["runs"].append(entry)
        master["runs"].sort(key=lambda r: (r["range_end"], r.get("generated") or ""))
    master["format"] = master_format()
    master["items"].sort(key=lambda i: (-int(i["first_run"].replace("-", "")), i["rank"], i["id"]))
    report["changed"] = json.dumps(master, sort_keys=True) != before
    return report


def print_report(report, dry_run):
    def line(item):
        return f"{item['id']}  {item['date']}  {item['headline'][:70]}"
    counts = ", ".join(f"{len(report[k])} {k}" for k in ("added", "unchanged", "updated", "replaced", "aliased", "held"))
    print(("DRY RUN, nothing written. " if dry_run else "") + counts + ".")
    for item in report["added"]:
        print("  added    ", line(item))
    for item, existing in report["aliased"]:
        print(f"  same as   {existing['id']}:", line(item))
    for item in report["replaced"]:
        print("  replaced ", line(item))
    if report["conflicts"]:
        print("\nKept the master's value where a later run disagrees:")
        for existing, field, old, new in report["conflicts"]:
            print(f"  {existing['id']}  {field}: master has {old!r}, this run has {new!r}")
    if report["held"]:
        print("\nHELD, not added: each may be a story the register already has. Decide, then rerun with")
        print("--same NEW=EXISTING (one story) or --distinct NEW (two stories):")
        for item, existing, reason in report["held"]:
            print(f"  new      {line(item)}\n           {item['url']}")
            print(f"  existing {line(existing)}\n           {existing['url']}\n           ({reason})")


def load_json(path, what):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except OSError as exc:
        fail(f"Cannot read the {what} {path}: {exc}")
    except ValueError as exc:
        fail(f"The {what} {path} is not valid JSON: {exc}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("master", help="the master register; created if it does not exist")
    ap.add_argument("run", help="a run file written by finalize.py")
    ap.add_argument("--dry-run", action="store_true", help="report what would change and write nothing")
    ap.add_argument("--same", nargs="*", default=[], metavar="NEW=EXISTING", help="a held item is the same story as an existing one")
    ap.add_argument("--distinct", nargs="*", default=[], metavar="NEW", help="a held item is its own story; add it")
    ap.add_argument("--replace", nargs="*", default=[], metavar="ID", help="take this run's version of an existing item")
    args = ap.parse_args(argv)
    same = {}
    for pair in args.same:
        if pair.count("=") != 1:
            fail(f"--same takes NEW=EXISTING, got {pair!r}")
        new_id, old_id = pair.split("=")
        same[new_id] = old_id

    run_file = load_json(args.run, "run file")
    master = load_json(args.master, "master register") if os.path.exists(args.master) else empty_master()
    problems = [f"run file: {p}" for p in rf.validate_run_file(run_file)] + \
               [f"master: {p}" for p in validate_master(master)]
    if problems:
        print(f"NOT MERGED: {len(problems)} problem(s)\n")
        for p in problems:
            print(" -", p)
        sys.exit(1)

    report = merge(master, run_file, same, args.distinct, args.replace)
    print_report(report, args.dry_run)
    if args.dry_run:
        return
    if not report["changed"] and os.path.exists(args.master):
        print("The master already has everything in this run; file left as it is.")
        return
    remaining = validate_master(master)
    if remaining:  # a fault in this script, not in the inputs
        fail("internal check failed, nothing written: " + "; ".join(remaining), 1)
    rf.write_json(args.master, master)
    print(f"Wrote {args.master}: {len(master['items'])} item(s) from {len(master['runs'])} run(s).")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:  # the reader of our output went away; the files are already written
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
