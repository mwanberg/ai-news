#!/usr/bin/env python3
"""Check a gather draft, then write the register file and a run-details file.

Usage:
  python3 finalize.py run/draft.json --start YYYY-MM-DD --end YYYY-MM-DD --mode weekly \
      --notes run/notes-*.md --out register-run-YYYY-MM-DD.json

draft.json is a JSON array of items (see the schema in SKILL.md). The script
checks every rule that can be checked mechanically and writes the register
file only if there are no problems. To each item it adds id, source_domain,
lane, source_known and rank; it fills every unused field with null (or [] for
related), so the file always has the same shape; and it puts a description of
the format at the top of the file. The format itself is defined in
register_format.py.

With --notes it also reads the scouts' notes files, prints what each source
produced, and writes a run-details file next to the register.

Options: --check-only checks the draft and writes nothing. --searches PATH
reads the search definitions from somewhere other than the skill folder.

Exit status: 0 written (or checked clean), 1 the draft has problems, 2 the
command or its input files could not be used.
"""
import argparse
import datetime as dt
import difflib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import register_format as rf  # noqa: E402

MODES = ["weekly", "monthly", "full"]
# Fields the editor must fill in (takeaway is checked separately: it may be null but must be stated).
REQUIRED = ["url", "headline", "title", "source", "publisher_kind", "date", "date_basis", "kind",
            "topics", "ai_angle", "summary", "why", "action", "priority", "found_via", "basis"]
OPTIONAL = ["takeaway", "caveat", "source_note", "author", "related", "process_note", "checked", "fixed"]
SCRIPT_OWNED = ["id", "source_domain", "lane", "source_known", "rank"]  # recomputed if a draft carries them
SECONDARY_LIMIT = 3  # most items per run that may rest on a secondary source
LEAD_LIMIT = 3       # most priority-1 items per run
DIGEST_LIMIT = 10    # most priority-1 and priority-2 items together: the quick read
# Wording that means the item was not verified, so it does not belong here.
UNVERIFIED = re.compile(
    r"\b(unverified|not verified|date unknown|could not (be )?verified)\b|^lead:",
    re.I)


def fail(message):
    """Stop because the command or an input file cannot be used."""
    print(message, file=sys.stderr)
    sys.exit(2)


def in_domains(host, domains):
    """True when host is one of the domains or a subdomain of one."""
    return any(host == d or host.endswith("." + d) for d in domains)


def parse_date(value, label):
    try:
        return dt.date.fromisoformat(value)
    except (TypeError, ValueError):
        fail(f"{label} must be a date like 2026-12-08, got: {value!r}")


def default_searches_path():
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "searches.json")


def load_source_rules(path=None):
    """Read searches.json: pointer-only, secondary and known domains, the
    version, and every source (id -> lane, status, cadence) in file order."""
    path = path or default_searches_path()
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        pointers = {d.lower() for d in data.get("pointer_only", [])}
        secondary = {d.lower() for d in data.get("secondary", [])}
        known = set(secondary) | {d.lower() for d in data.get("known_sites", [])}
        sources = {}
        for block in data.get("blocks", []):
            cadence = block.get("cadence")
            for listing in block.get("listings", []):
                known.add(rf.host_of(listing.get("url", "")))
                lane = "pointer" if listing.get("role") in ("pointer", "leads") else "listing"
                sources[listing["id"]] = {"lane": lane, "status": listing.get("status", "?"), "cadence": cadence}
            for query in block.get("queries", []):
                sources[query["id"]] = {"lane": "open", "status": query.get("status", "?"), "cadence": cadence}
            for scope in block.get("scopes", []):
                known.update(site.lower() for site in scope.get("sites", []))
                sources[scope["id"]] = {"lane": "scoped", "status": scope.get("status", "?"), "cadence": cadence}
        known.discard("")
        return {"pointers": pointers, "secondary": secondary, "known": known,
                "version": data.get("version"), "sources": sources}
    except (OSError, ValueError, KeyError, AttributeError, TypeError):
        fail(f"The search definitions at {path} are missing or unreadable. "
             f"They normally sit in the skill folder, one level above this script; use --searches to point elsewhere.")


def check(item, n, start, end, rules):
    """Return a list of problems with one draft item."""
    if not isinstance(item, dict):
        return [f"item {n}: must be an object"]
    errs = []
    label = f"item {n} ({str(item.get('headline') or item.get('title') or '?')[:50]})"

    def err(msg):
        errs.append(f"{label}: {msg}")

    known_fields = REQUIRED + OPTIONAL + SCRIPT_OWNED
    for field in item:
        if field not in known_fields:
            close = difflib.get_close_matches(field, REQUIRED + OPTIONAL, n=1)
            err(f"unknown field {field!r}" + (f"; did you mean {close[0]!r}?" if close else "; remove it"))
    for field in REQUIRED:
        if item.get(field) in (None, "", []):
            err(f"missing {field}")
    for field in REQUIRED + OPTIONAL:
        kind = rf.KIND_OF.get(field, "")
        if (kind.startswith("text") or kind in ("date", "url") or kind.startswith("enum")) \
                and item.get(field) is not None and not isinstance(item[field], str):
            err(f"{field} must be text, got {type(item[field]).__name__}")
    if errs:
        return errs  # the checks below assume the right types

    url = item.get("url") or ""
    if not rf.is_url(url):
        err("url must be a full http(s) address")
    elif in_domains(rf.host_of(url), rules["pointers"]):
        err("url is a digest or tracker (pointer only); use the story's own page or drop the item")

    if item.get("date"):
        if not rf.is_date(item["date"]):
            err(f"date must be YYYY-MM-DD, got {item['date']!r}")
        elif not start <= dt.date.fromisoformat(item["date"]) <= end:
            err(f"date {item['date']} is outside the range {start} to {end}")

    for field in ("date_basis", "kind", "action", "publisher_kind", "basis"):
        if item.get(field) and item[field] not in rf.ENUMS[field]:
            err(f"{field} must be one of {sorted(rf.ENUMS[field])}")

    via = item.get("found_via")
    if via and via != "supplied" and via not in rules["sources"]:
        err(f"found_via {via!r} is not a source id in searches.json (or 'supplied')")
    if (via == "supplied") != (item.get("basis") == "supplied"):
        err("found_via 'supplied' and basis 'supplied' go together: use both for owner-supplied text, neither otherwise")

    checked = item.get("checked")
    if not isinstance(checked, int) or isinstance(checked, bool) or checked < 1:
        err("missing checked: open the item's page and check every claim (section 4 of SKILL.md), then record how many you checked")
    fixed = item.get("fixed", 0)
    if not isinstance(fixed, int) or isinstance(fixed, bool) or fixed < 0:
        err("fixed must be a whole number: the mismatches you corrected (section 4 of SKILL.md)")

    topics = item.get("topics")
    if topics:
        if not isinstance(topics, list) or not 1 <= len(topics) <= 3:
            err("topics must be a list of one to three, the main one first")
        else:
            bad = [t for t in topics if t not in rf.TOPICS]
            if bad:
                err(f"unknown topics {bad}; allowed: {rf.TOPICS}")
            if len(set(map(str, topics))) != len(topics):
                err("topics repeats a topic")

    if item.get("priority") is not None and (isinstance(item["priority"], bool) or item["priority"] not in rf.PRIORITIES):
        err("priority must be 1, 2 or 3")

    if "takeaway" not in item:
        err("missing takeaway (a sentence, or null for a context-only item)")
    elif item["takeaway"] is None:
        if item.get("action") not in ("know", "watch"):
            err("takeaway is null, so action must be 'know' or 'watch'")
    elif not item["takeaway"].strip():
        err("takeaway is empty; write one sentence or use null")

    if item.get("basis") == "reported" and not (item.get("caveat") or "").strip():
        err("basis is 'reported', so the caveat must tell the reader the item rests on a news report")

    if item.get("kind") == "opinion" and not item.get("author"):
        err("opinion items need an author: the person's name, or the organization for an unsigned post")

    for field, limit in rf.WORD_LIMITS.items():
        if item.get(field) and rf.words(item[field]) > limit:
            err(f"{field} has {rf.words(item[field])} words; the limit is {limit}")
    for field in ("headline", "title", "summary", "why", "takeaway", "ai_angle", "caveat", "source_note"):
        if item.get(field) and UNVERIFIED.search(item[field]):
            err(f"{field} reads as unverified; verify the item or remove it")
    for field in rf.READER_TEXT:
        for pattern, what in rf.MARKUP:
            if item.get(field) and pattern.search(item[field]):
                err(f"{field} contains {what}; reader fields are plain text, and addresses belong in url or related")

    related = item.get("related") or []
    if not isinstance(related, list):
        err("related must be a list")
    else:
        seen = set()
        for r in related:
            if not isinstance(r, dict) or not isinstance(r.get("opened"), bool):
                err(f"each related entry must say whether its page was opened in this run: "
                    f'{{"url": "...", "opened": true}} or {{"url": "...", "opened": false}}; got {r!r}')
            elif not rf.is_url(r.get("url")):
                err(f"related entry is not a full web address: {r.get('url')!r}")
            elif url and rf.normalise(r["url"]) == rf.normalise(url):
                err("related repeats the item's own url")
            elif rf.normalise(r["url"]) in seen:
                err(f"related lists {r['url']} twice")
            else:
                seen.add(rf.normalise(r["url"]))
    return errs


def tidy(item):
    """Clean the text of a draft item in place: one line per field, single spaces."""
    if not isinstance(item, dict):
        return item
    for field, value in list(item.items()):
        item[field] = rf.clean_text(value)
    if isinstance(item.get("topics"), list):
        item["topics"] = [rf.clean_text(t) for t in item["topics"]]
    if isinstance(item.get("related"), list):
        for r in item["related"]:
            if isinstance(r, dict) and isinstance(r.get("url"), str):
                r["url"] = r["url"].strip()
    return item


def build_register(items, start, end, mode, rules, generated):
    """Check a list of draft items and build the register.

    Returns (register, errors, warnings, kept). register is None when there are errors.
    kept counts the items per found_via source."""
    errors, warnings, seen, secondary_count = [], [], {}, 0
    items = [tidy(i) for i in items]
    for n, item in enumerate(items, 1):
        problems = check(item, n, start, end, rules)
        errors += problems
        if problems or not isinstance(item, dict):
            continue
        host = rf.host_of(item["url"])
        item["id"] = rf.make_id(item["url"])
        if item["id"] in seen:
            errors.append(f"item {n}: same page as item {seen[item['id']]}; one story is one item")
        seen[item["id"]] = n
        via = item["found_via"]
        item["lane"] = "supplied" if via == "supplied" else rules["sources"][via]["lane"]
        item["source_domain"] = host
        item["source_known"] = in_domains(host, rules["known"])
        if not item["source_known"] and not (item.get("source_note") or "").strip():
            errors.append(f"item {n}: {host} is a new source, so it needs a source_note "
                          f"saying who publishes it and why they are credible")
        if in_domains(host, rules["secondary"]):
            secondary_count += 1
            if item.get("priority") != 3 or item.get("basis") != "reported":
                errors.append(f"item {n}: rests on a secondary source, so priority must be 3 and basis "
                              f"'reported'; better, use the project's own page as the item")
    if secondary_count > SECONDARY_LIMIT:
        errors.append(f"{secondary_count} items rest on a secondary source; the limit is {SECONDARY_LIMIT}. "
                      f"Replace some with the original pages or drop them.")

    priorities = [i.get("priority") for i in items if isinstance(i, dict)]
    leads, digest = priorities.count(1), priorities.count(1) + priorities.count(2)
    if leads > LEAD_LIMIT:
        errors.append(f"{leads} items are priority 1; the limit is {LEAD_LIMIT}. Priority 1 leads the digest.")
    if digest > DIGEST_LIMIT:
        errors.append(f"{digest} items are priority 1 or 2; the digest holds at most {DIGEST_LIMIT}. "
                      f"Move the rest to priority 3 (register only); do not drop them.")
    if errors:
        return None, errors, warnings, {}

    # Two items that point at each other's page are probably one story.
    by_url = {rf.normalise(i["url"]): n for n, i in enumerate(items, 1)}
    for n, item in enumerate(items, 1):
        for r in item.get("related") or []:
            other = by_url.get(rf.normalise(r["url"]))
            if other:
                warnings.append(f"item {n} lists item {other}'s page as related; if they are one story, merge them")

    records = []
    for item in sorted(items, key=rf.rank_key):
        record = {}
        for name, kind, _ in rf.FIELDS:
            value = item.get(name)
            if name == "related":
                value = [{"url": r["url"], "opened": r["opened"]} for r in (value or [])]
            elif kind == "text?" and not value:
                value = None
            record[name] = value
        record["rank"] = len(records) + 1
        records.append(record)

    kept, main_topic, any_topic = {}, {}, {}
    for record in records:
        kept[record["found_via"]] = kept.get(record["found_via"], 0) + 1
        main_topic[record["topics"][0]] = main_topic.get(record["topics"][0], 0) + 1
        for t in record["topics"]:
            any_topic[t] = any_topic.get(t, 0) + 1
    new_sites = sorted({r["source_domain"] for r in records if not r["source_known"]})
    register = {
        "format": rf.format_block(),
        "run": {
            "mode": mode,
            "range_start": str(start),
            "range_end": str(end),
            "generated": generated,
            "searches_version": rules["version"],
            "item_count": len(records),
            "lead_count": leads,
            "digest_count": digest,
            "register_only_count": len(records) - digest,
            "new_sources": new_sites,
            "new_source_count": len(new_sites),
            "new_source_item_count": sum(1 for r in records if not r["source_known"]),
            "claims_checked": sum(i["checked"] for i in items),
            "mismatches_fixed": sum(i.get("fixed", 0) for i in items),
            "by_main_topic": dict(sorted(main_topic.items())),
            "by_any_topic": dict(sorted(any_topic.items())),
        },
        "items": records,
    }
    problems = rf.validate_run_file(register)
    if problems:  # a fault in this script, not in the draft
        return None, ["internal check failed: " + p for p in problems], warnings, {}
    return register, [], warnings, kept


def read_notes(paths):
    """Pull the 'sources' and 'skipped' sections out of the scouts' notes files."""
    per_source, skipped, codes, warnings = {}, [], {}, []
    for path in paths:
        try:
            with open(path, encoding="utf-8") as fh:
                lines = fh.read().splitlines()
        except OSError as exc:
            warnings.append(f"cannot read {path}: {exc}")
            continue
        section, entries, saw_sources = None, [], False
        for line in lines:
            if line.startswith("## "):
                section = line[3:].strip().lower()
                continue
            text = line.strip()
            if section == "sources" and text.startswith("-"):
                saw_sources = True
                parts = [p.strip() for p in text.lstrip("- ").split("|")]
                rng = re.search(r"in range:\s*(\d+)", text)
                picked = re.search(r"picked:\s*(\d+)", text)
                if parts and parts[0]:
                    per_source[parts[0].split()[0].strip("`")] = (rng.group(1) if rng else "?", picked.group(1) if picked else "?")
            elif section == "skipped":
                m = re.match(r"not-ai:\D*(\d+)", text)
                if m:
                    codes["not-ai"] = codes.get("not-ai", 0) + int(m.group(1))
                elif text.startswith("-"):
                    parts = [p.strip() for p in text.lstrip("- ").split("|")]
                    code = parts[1] if len(parts) >= 2 else ""
                    if re.fullmatch(r"[a-z][a-z-]*", code):
                        codes[code] = codes.get(code, 0) + 1
                    else:  # a title or address in the code's place means the fields are out of order
                        warnings.append(f"{os.path.basename(path)}: skipped line not counted, second field is not a "
                                        f"skip code: {text[:80]}")
                    entries.append(text)
        if not saw_sources:
            warnings.append(f"{path} has no 'sources' lines; the source table will be incomplete")
        skipped.append((os.path.basename(path), entries))
    return per_source, skipped, codes, warnings


def source_table(sources, mode, per_source, kept):
    """Rows of: source id, status, entries in range, picked, items kept."""
    rows = []
    for sid, info in sources.items():
        in_mode = mode in (None, "full") or info["cadence"] == mode
        if not in_mode and sid not in per_source and not kept.get(sid):
            continue
        rng, picked = per_source.get(sid, ("-", "-"))
        rows.append((sid, info["status"], rng, picked, str(kept.get(sid, 0))))
    if kept.get("supplied"):
        rows.append(("supplied", "-", "-", "-", str(kept["supplied"])))
    return rows


def format_table(rows):
    out = ["| source | status | in range | picked | items kept |", "|---|---|---|---|---|"]
    out += ["| " + " | ".join(r) + " |" for r in rows]
    return "\n".join(out)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("draft")
    ap.add_argument("--start", required=True)
    ap.add_argument("--end", required=True)
    ap.add_argument("--mode", choices=MODES, default=None)
    ap.add_argument("--notes", nargs="*", default=[], help="the scouts' notes files")
    ap.add_argument("--out", help="the register file to write")
    ap.add_argument("--details", default=None, help="run-details file (default: next to --out)")
    ap.add_argument("--searches", default=None, help="path to searches.json (default: the skill folder)")
    ap.add_argument("--check-only", action="store_true", help="check the draft and write nothing")
    args = ap.parse_args(argv)
    if not args.out and not args.check_only:
        fail("Give --out FILE, or --check-only to check without writing.")

    start, end = parse_date(args.start, "--start"), parse_date(args.end, "--end")
    if start > end:
        fail("--start is after --end")
    try:
        with open(args.draft, encoding="utf-8") as fh:
            items = json.load(fh)
    except OSError as exc:
        fail(f"Cannot read {args.draft}: {exc}")
    except ValueError as exc:
        fail(f"{args.draft} is not valid JSON: {exc}")
    if not isinstance(items, list):
        fail("The draft must be a JSON array of items.")

    rules = load_source_rules(args.searches)
    generated = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    register, errors, warnings, kept = build_register(items, start, end, args.mode, rules, generated)
    if errors:
        print(f"NOT WRITTEN: {len(errors)} problem(s) to fix in {args.draft}\n")
        for e in errors:
            print(" -", e)
        sys.exit(1)

    # Write the files first and report afterwards, so a closed output stream cannot leave the job half done.
    run = register["run"]
    per_source, skipped, codes, notes_warnings = read_notes(args.notes)
    table = format_table(source_table(rules["sources"], args.mode, per_source, kept))
    details = None
    if not args.check_only:
        rf.write_json(args.out, register)
        if args.notes:
            details = args.details
            if not details:
                folder, name = os.path.split(args.out)
                name = re.sub(r"^register-run-", "run-details-", os.path.splitext(name)[0])
                if not name.startswith("run-details-"):
                    name = "run-details-" + name
                details = os.path.join(folder, name + ".md")
            with open(details, "w", encoding="utf-8") as fh:
                fh.write(f"# Run details {end}\nMode: {args.mode or 'not given'}. Range: {start} to {end}. "
                         f"Search definitions: {rules['version']}.\n\n## Sources\n{table}\n\n## Skipped by code\n")
                fh.write("".join(f"- {c}: {n}\n" for c, n in sorted(codes.items())) or "- none recorded\n")
                fh.write("\n## Skipped entries\nEntries coded not-ai are counted above and not listed.\n")
                for name, entries in skipped:
                    fh.write(f"\n### {name}\n" + ("\n".join(entries) if entries else "- none") + "\n")

    if args.check_only:
        print(f"OK: {run['item_count']} item(s) pass every check; nothing written (--check-only)")
    else:
        print(f"OK: wrote {run['item_count']} item(s) to {args.out}: {run['digest_count']} in the digest, "
              f"{run['register_only_count']} register only")
    print(f"   claims checked: {run['claims_checked']}; mismatches fixed: {run['mismatches_fixed']}")
    if run["new_sources"]:
        print(f"   new sources ({run['new_source_count']}): " + ", ".join(run["new_sources"]))
    print("   by main topic: " + ", ".join(f"{t} {c}" for t, c in run["by_main_topic"].items()))
    for w in warnings:
        print("   check:", w)
    print("\nSources:\n" + table)
    if codes:
        print("\nSkipped by code: " + ", ".join(f"{c} {n}" for c, n in sorted(codes.items())))
    for w in notes_warnings:
        print("   note:", w)
    if details:
        print(f"\nWrote run details to {details}")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:  # the reader of our output went away; the files are already written
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
