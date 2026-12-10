#!/usr/bin/env python3
"""Tests for register_format.py, finalize.py and merge_register.py.

Run from anywhere:  python3 test_scripts.py
Standard library only; every test uses made-up items and a temporary folder."""
import contextlib
import copy
import datetime as dt
import io
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import finalize  # noqa: E402
import merge_register as mr  # noqa: E402
import register_format as rf  # noqa: E402

START, END = dt.date(2026, 11, 30), dt.date(2026, 12, 8)
RULES = {"pointers": {"tracker.example"}, "secondary": {"secondary.example"}, "known": {"known.example"},
         "version": "test", "sources": {"list-a": {"lane": "listing", "status": "proven", "cadence": "weekly"},
                                        "q-a": {"lane": "open", "status": "trial", "cadence": "weekly"}}}


def dump(obj, path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh)


def read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def draft(n=1, **changes):
    item = {
        "url": f"https://known.example/post-{n}", "headline": f"Example tool {n} adds an AI feature",
        "title": f"Announcing example {n}", "source": "Known Example", "publisher_kind": "vendor",
        "date": "2026-12-01", "date_basis": "page", "kind": "release", "topics": ["dev-tools"],
        "ai_angle": "The feature is an AI assistant.", "summary": "Example released a thing.",
        "why": "You can now do a thing.", "action": "try", "priority": 3, "found_via": "list-a",
        "basis": "primary", "takeaway": "Try the thing on a test site.", "checked": 5,
    }
    item.update(changes)
    return item


def build(items):
    return finalize.build_register(copy.deepcopy(items), START, END, "weekly", RULES, "2026-12-08T00:00:00Z")


def run_file(items, end="2026-12-08", generated="2026-12-08T00:00:00Z"):
    register, errors, _, _ = finalize.build_register(
        copy.deepcopy(items), START, dt.date.fromisoformat(end), "weekly", RULES, generated)
    assert not errors, errors
    return register


class Format(unittest.TestCase):
    def test_same_page_same_id(self):
        base = rf.make_id("https://example.org/a")
        for other in ("http://www.example.org/a/", "https://EXAMPLE.org/a?utm_source=x", "https://example.org/a#part"):
            self.assertEqual(rf.make_id(other), base)
        self.assertNotEqual(rf.make_id("https://example.org/a?page=2"), base)

    def test_arxiv_abstract_and_pdf_are_one_paper(self):
        self.assertEqual(rf.make_id("https://arxiv.org/abs/2612.04309"), rf.make_id("https://arxiv.org/pdf/2612.04309v2.pdf"))

    def test_clean_text(self):
        self.assertEqual(rf.clean_text("  two words \n here "), "two words here")
        self.assertIsNone(rf.clean_text(None))

    def test_format_block_names_every_field(self):
        self.assertEqual(list(rf.format_block()["fields"]), rf.ORDER)


class Finalize(unittest.TestCase):
    def test_every_field_present_and_empty_ones_null(self):
        register, errors, _, _ = build([draft()])
        self.assertEqual(errors, [])
        item = register["items"][0]
        self.assertEqual(list(item), rf.ORDER)
        self.assertIsNone(item["caveat"])
        self.assertIsNone(item["author"])
        self.assertEqual(item["related"], [])
        self.assertEqual(item["source_domain"], "known.example")
        self.assertEqual(rf.validate_run_file(register), [])

    def test_rank_order(self):
        items = [draft(1, priority=3, action="try"), draft(2, priority=2, action="know", takeaway=None),
                 draft(3, priority=2, action="act"), draft(4, priority=1, action="know", takeaway=None),
                 draft(5, priority=3, action="try", date="2026-12-05")]
        register, errors, _, _ = build(items)
        self.assertEqual(errors, [])
        self.assertEqual([i["url"][-1] for i in register["items"]], ["4", "3", "2", "5", "1"])
        self.assertEqual([i["rank"] for i in register["items"]], [1, 2, 3, 4, 5])

    def test_counts(self):
        items = [draft(1, priority=1, topics=["security", "drupal"]),
                 draft(2, url="https://new.example/a", source_note="A maker of examples."),
                 draft(3, url="https://new.example/b", source_note="A maker of examples.")]
        run = build(items)[0]["run"]
        self.assertEqual((run["item_count"], run["lead_count"], run["digest_count"], run["register_only_count"]), (3, 1, 1, 2))
        self.assertEqual((run["new_source_count"], run["new_source_item_count"], run["new_sources"]), (1, 2, ["new.example"]))
        self.assertEqual(sum(run["by_main_topic"].values()), 3)
        self.assertEqual(run["by_any_topic"]["drupal"], 1)

    def assert_error(self, items, text):
        register, errors, _, _ = build(items)
        self.assertIsNone(register)
        self.assertTrue(any(text in e for e in errors), errors)

    def test_misspelt_field_is_an_error_not_dropped(self):
        self.assert_error([draft(caveats="Vendor figures.")], "did you mean 'caveat'")

    def test_wrong_type_reported_without_crashing(self):
        self.assert_error([draft(headline=["a", "list"])], "headline must be text")
        self.assert_error([draft(url=12)], "url must be text")
        self.assert_error(["not an object"], "must be an object")

    def test_markup_and_addresses_rejected_in_reader_text(self):
        self.assert_error([draft(why="Use **this** now.")], "why contains Markdown")
        self.assert_error([draft(takeaway="Read https://example.org/x first.")], "takeaway contains a web address")
        self.assert_error([draft(summary="A <b>bold</b> claim.")], "summary contains HTML")

    def test_rules_still_enforced(self):
        self.assert_error([draft(date="2026-11-01")], "outside the range")
        self.assert_error([draft(url="https://tracker.example/x")], "pointer only")
        self.assert_error([draft(basis="reported")], "caveat must tell the reader")
        self.assert_error([draft(takeaway=None)], "action must be 'know' or 'watch'")
        self.assert_error([draft(url="https://new.example/a")], "needs a source_note")
        self.assert_error([draft(1), draft(1)], "same page")
        self.assert_error([draft(n, priority=1) for n in range(4)], "priority 1; the limit")
        self.assert_error([draft(n, priority=2) for n in range(11)], "digest holds at most")
        self.assert_error([draft(checked=0)], "missing checked")
        self.assert_error([draft(related=[{"url": "https://known.example/post-1", "opened": True}])], "repeats the item's own url")
        self.assert_error([draft(related=["https://example.org/x"])], "opened in this run")

    def test_text_is_tidied(self):
        register, errors, _, _ = build([draft(why="  Two\nlines.  ")])
        self.assertEqual(errors, [])
        self.assertEqual(register["items"][0]["why"], "Two lines.")

    def test_items_pointing_at_each_other_warn(self):
        items = [draft(1), draft(2, related=[{"url": "https://known.example/post-1", "opened": True}])]
        _, errors, warnings, _ = build(items)
        self.assertEqual(errors, [])
        self.assertEqual(len(warnings), 1)

    def test_command_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            searches = os.path.join(tmp, "searches.json")
            dump({"version": "t", "known_sites": ["known.example"], "blocks": [
                {"id": "b", "cadence": "weekly", "listings": [{"id": "list-a", "url": "https://known.example/", "status": "proven"}]}]}, searches)
            src, out = os.path.join(tmp, "draft.json"), os.path.join(tmp, "out", "register-run-2026-12-08.json")
            dump([draft()], src)
            args = [src, "--start", "2026-11-30", "--end", "2026-12-08", "--mode", "weekly", "--searches", searches]
            with contextlib.redirect_stdout(io.StringIO()) as printed:
                finalize.main(args + ["--check-only"])
                self.assertFalse(os.path.exists(out))
                finalize.main(args + ["--out", out])
            self.assertIn("OK: wrote 1 item(s)", printed.getvalue())
            self.assertEqual(rf.validate_run_file(json.loads(read(out))), [])
            dump([draft(date="2020-01-01")], src)
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as stop:
                finalize.main(args + ["--out", out])
            self.assertEqual(stop.exception.code, 1)


class Merge(unittest.TestCase):
    def setUp(self):
        self.master = mr.empty_master()
        self.first = run_file([draft(1), draft(2, related=[{"url": "https://other.example/original", "opened": False}])])
        mr.merge(self.master, self.first)

    def item(self, n):
        return next(i for i in self.master["items"] if i["url"].endswith(f"post-{n}"))

    def test_first_merge_adds_everything(self):
        self.assertEqual(len(self.master["items"]), 2)
        self.assertEqual(mr.validate_master(self.master), [])
        self.assertEqual(self.item(1)["first_run"], "2026-12-08")
        self.assertEqual(len(self.master["runs"]), 1)

    def test_same_run_twice_changes_nothing(self):
        before = json.dumps(self.master, sort_keys=True)
        report = mr.merge(self.master, self.first)
        self.assertFalse(report["changed"])
        self.assertEqual(json.dumps(self.master, sort_keys=True), before)

    def test_first_version_stands_and_owner_edits_survive(self):
        self.item(1)["why"] = "The owner's own wording."
        self.item(1)["owner_note"] = "Mention at the meeting."
        later = run_file([draft(1, why="A reworded reason.", priority=2)], end="2026-12-15", generated="2026-12-15T00:00:00Z")
        report = mr.merge(self.master, later)
        self.assertEqual(self.item(1)["why"], "The owner's own wording.")
        self.assertEqual(self.item(1)["priority"], 3)
        self.assertEqual(self.item(1)["owner_note"], "Mention at the meeting.")
        self.assertEqual((self.item(1)["first_run"], self.item(1)["last_run"]), ("2026-12-08", "2026-12-15"))
        self.assertEqual(report["conflicts"], [])
        self.assertEqual(len(self.master["runs"]), 2)

    def test_disagreement_on_facts_is_reported(self):
        later = run_file([draft(1, date="2026-12-02")], end="2026-12-15")
        report = mr.merge(self.master, later)
        self.assertEqual(self.item(1)["date"], "2026-12-01")
        self.assertEqual([(c[1], c[2], c[3]) for c in report["conflicts"]], [("date", "2026-12-01", "2026-12-02")])

    def test_related_links_only_grow(self):
        later = run_file([draft(2, related=[{"url": "https://other.example/original", "opened": True},
                                            {"url": "https://third.example/x", "opened": False}])], end="2026-12-15")
        mr.merge(self.master, later)
        self.assertEqual(self.item(2)["related"], [{"url": "https://other.example/original", "opened": True},
                                                   {"url": "https://third.example/x", "opened": False}])
        again = run_file([draft(2, related=[{"url": "https://other.example/original", "opened": False}])], end="2026-12-15")
        mr.merge(self.master, again)
        self.assertTrue(self.item(2)["related"][0]["opened"])

    def test_replace_takes_the_new_version(self):
        later = run_file([draft(1, why="A corrected reason.")], end="2026-12-15")
        report = mr.merge(self.master, later, replace=[self.item(1)["id"]])
        self.assertEqual(self.item(1)["why"], "A corrected reason.")
        self.assertEqual(self.item(1)["first_run"], "2026-12-08")
        self.assertEqual(len(report["replaced"]), 1)

    def duplicate_run(self):
        return run_file([draft(9, url="https://other.example/original", source_note="The originator.")], end="2026-12-15")

    def test_possible_duplicate_is_held(self):
        report = mr.merge(self.master, self.duplicate_run())
        self.assertEqual(len(self.master["items"]), 2)
        self.assertEqual(len(report["held"]), 1)
        self.assertFalse(report["changed"])
        reverse = run_file([draft(8, url="https://fourth.example/report", source_note="A reporter.",
                                  related=[{"url": "https://known.example/post-1", "opened": True}])], end="2026-12-15")
        self.assertEqual(len(mr.merge(self.master, reverse)["held"]), 1)

    def test_same_records_an_alias_and_stops_asking(self):
        dup = self.duplicate_run()
        new_id = dup["items"][0]["id"]
        mr.merge(self.master, dup, same={new_id: self.item(2)["id"]})
        self.assertEqual(len(self.master["items"]), 2)
        self.assertEqual(self.item(2)["aliases"], [new_id])
        self.assertTrue(self.item(2)["related"][0]["opened"])
        self.assertEqual(mr.validate_master(self.master), [])
        report = mr.merge(self.master, dup)
        self.assertEqual((report["held"], report["added"]), ([], []))

    def test_distinct_adds_the_item(self):
        dup = self.duplicate_run()
        mr.merge(self.master, dup, distinct=[dup["items"][0]["id"]])
        self.assertEqual(len(self.master["items"]), 3)
        self.assertEqual(mr.merge(self.master, dup)["held"], [])

    def test_order_is_newest_run_first_then_rank(self):
        later = run_file([draft(5, date="2026-12-12")], end="2026-12-15")
        later["run"]["range_start"] = "2026-12-08"
        mr.merge(self.master, later)
        self.assertEqual([i["first_run"] for i in self.master["items"]], ["2026-12-15", "2026-12-08", "2026-12-08"])

    def test_command_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            master, run = os.path.join(tmp, "data", "register.json"), os.path.join(tmp, "run.json")
            dump(self.first, run)
            with contextlib.redirect_stdout(io.StringIO()):
                mr.main([master, run, "--dry-run"])
                self.assertFalse(os.path.exists(master))
                mr.main([master, run])
                written = read(master)
                mr.main([master, run])
            self.assertEqual(read(master), written)
            self.assertEqual(os.listdir(os.path.dirname(master)), ["register.json"])
            bad = copy.deepcopy(self.first)
            del bad["items"][0]["why"]
            dump(bad, run)
            with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as stop:
                mr.main([master, run])
            self.assertEqual(stop.exception.code, 1)
            self.assertEqual(read(master), written)


if __name__ == "__main__":
    unittest.main()
