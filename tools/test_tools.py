#!/usr/bin/env python3
"""Tests for the site build and the editions tool. Run: python3 tools/test_tools.py"""
import json
import tempfile
import unittest
from pathlib import Path

import build_site
import editions


def item(n, url, related=()):
    return {"id": f"id-{n}", "url": url, "headline": f"Story {n}", "why": f"Why story {n} matters.",
            "topics": ["security"], "priority": 2, "related": [{"url": u, "opened": True} for u in related]}


def edition(end, *items):
    return {"id": end, "data": {"run": {"range_end": end, "generated": f"{end}T09:00:00Z"}, "items": list(items)}}


class SameStory(unittest.TestCase):
    """Two runs can choose different pages for one story: the original in one,
    a report on it in the other. Each lists the other page under related."""

    def test_pages_linked_through_related_are_one_story(self):
        first = edition("2026-12-08", item(1, "https://research.example/write-up", ["https://news.example/report"]))
        second = edition("2026-12-11", item(2, "https://news.example/report"),
                         item(3, "https://other.example/new", ["https://research.example/write-up"]))
        build_site.mark([first, second])
        original, report, reverse = first["data"]["items"][0], *second["data"]["items"]
        self.assertEqual(report["story"], original["story"])
        self.assertEqual(reverse["story"], original["story"])
        self.assertEqual(report["also_in"], ["2026-12-08"])
        self.assertEqual([f["id"] for f in original["follow_ups"]], ["id-2", "id-3"])

    def test_items_in_one_edition_stay_separate(self):
        only = edition("2026-12-08", item(1, "https://a.example/x"), item(2, "https://b.example/y", ["https://a.example/x"]))
        build_site.mark([only])
        first, second = only["data"]["items"]
        self.assertNotEqual(first["story"], second["story"])


class ReservedPlace(unittest.TestCase):
    """The owner chose an edition's picks by rank, and the reserved topic's
    story took the last place from one of them."""

    def picks(self, run):
        stories = [item(n, f"https://news.example/{n}") for n in range(1, build_site.TOP_PICKS + 2)]
        for story in stories:
            story["topics"] = ["another-topic"]
        stories[-1]["topics"] = [build_site.RESERVED_TOPIC]
        only = edition("2026-12-15", *stories)
        only["data"]["run"].update(run)
        build_site.mark([only])
        return [i["id"] for i in stories if i["pick"]]

    def test_the_reserved_topic_takes_the_last_place(self):
        self.assertEqual(self.picks({})[-1], f"id-{build_site.TOP_PICKS + 1}")

    def test_an_edition_can_turn_the_reserved_place_off(self):
        self.assertEqual(self.picks({"reserved_place": False})[-1], f"id-{build_site.TOP_PICKS}")


class TakeFromAnotherRun(unittest.TestCase):
    """Two runs covered the same week, and the owner wanted a few stories from
    the second without losing the order already set in the first."""

    def test_a_shared_story_keeps_its_place_and_a_new_one_follows_its_priority(self):
        items = [item(1, "https://a.example/1"), item(2, "https://a.example/2"), item(3, "https://a.example/3")]
        items[0]["priority"], items[2]["priority"] = 1, 3
        rewritten = {**item(1, "https://a.example/1"), "headline": "Clearer", "priority": 3}
        self.assertTrue(editions.place(items, rewritten))
        self.assertFalse(editions.place(items, item(4, "https://a.example/4")))
        self.assertEqual([i["id"] for i in items], ["id-1", "id-2", "id-4", "id-3"])
        self.assertEqual((items[0]["headline"], items[0]["priority"]), ("Clearer", 1))


class Feed(unittest.TestCase):
    """The second real edition repeated a top story from the first, so the feed
    sent subscribers that story twice."""

    def rss(self, first, second):
        build_site.mark([first, second])
        return build_site.feed([second, first], "")

    def test_a_story_seen_in_an_earlier_edition_is_left_out(self):
        rss = self.rss(edition("2026-12-08", item(1, "https://news.example/a"), item(2, "https://news.example/b")),
                       edition("2026-12-11", item(3, "https://news.example/a"), item(4, "https://news.example/c")))
        self.assertNotIn("Story 3", rss)
        self.assertIn("Story 4", rss)

    def test_an_edition_with_nothing_new_has_no_item(self):
        rss = self.rss(edition("2026-12-08", item(1, "https://news.example/a")),
                       edition("2026-12-11", item(2, "https://news.example/a")))
        self.assertEqual(rss.count("<item>"), 1)


class Versions(unittest.TestCase):
    """A browser holding an old tokens.css beside a new site.css drops every
    rule that uses a token the old file lacks, so each asset address carries a
    fingerprint of its content."""

    def site(self, root, util="export const x = 1;\n"):
        for folder in ("css", "js", "fonts"):
            (root / folder).mkdir(exist_ok=True)
        (root / "fonts" / "face.woff2").write_bytes(b"font")
        (root / "css" / "tokens.css").write_text('@font-face { src: url("../fonts/face.woff2"); }\n')
        (root / "js" / "app.js").write_text("import { x } from './util.js';\n")
        (root / "js" / "util.js").write_text(util)
        (root / "index.html").write_text('<link rel="stylesheet" href="css/tokens.css">\n'
                                         '<link rel="preload" href="editions.json" as="fetch">\n'
                                         '<script type="module" src="js/app.js"></script>\n')
        return build_site.version_assets(root)

    def test_every_asset_address_is_stamped_and_data_is_not(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stamps = self.site(root)
            page = (root / "index.html").read_text()
            self.assertIn(f'css/tokens.css?v={stamps["css/tokens.css"]}', page)
            self.assertIn(f'js/app.js?v={stamps["js/app.js"]}', page)
            self.assertIn('href="editions.json"', page)
            self.assertIn(f"'./util.js?v={stamps['js/util.js']}'", (root / "js" / "app.js").read_text())
            self.assertIn(f'face.woff2?v={stamps["fonts/face.woff2"]}', (root / "css" / "tokens.css").read_text())

    def test_a_changed_import_changes_its_importers_stamp(self):
        with tempfile.TemporaryDirectory() as one, tempfile.TemporaryDirectory() as two:
            first = self.site(Path(one))
            second = self.site(Path(two), util="export const x = 2;\n")
            self.assertNotEqual(first["js/app.js"], second["js/app.js"])

    def test_an_address_the_stamping_cannot_match_stops_the_build(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ("css", "js", "fonts"):
                (root / folder).mkdir()
            (root / "fonts" / "face.woff2").write_bytes(b"font")
            (root / "css" / "tokens.css").write_text("@font-face { src: url('../fonts/face.woff2'); }\n")
            (root / "js" / "app.js").write_text("import { x } from '../lib/x.js';\n"
                                                "const note = 'Prepared from ' + `${x} stories`;\n")
            with self.assertRaises(ValueError) as caught:
                build_site.version_assets(root)
            message = str(caught.exception)
            self.assertIn("css/tokens.css: ../fonts/face.woff2", message)
            self.assertIn("js/app.js: ../lib/x.js", message)
            self.assertNotIn("stories", message)


class FirstView(unittest.TestCase):
    """The news page's preloads and inline head script, built in the order the
    build runs them."""

    def build_index(self, root):
        for folder in ("css", "js", "fonts"):
            (root / folder).mkdir()
        (root / "js" / "app.js").write_text("import { x } from './util.js';\n")
        (root / "js" / "util.js").write_text("export const x = 1;\n")
        (root / "js" / "head.js").write_text("// the head script\n")
        page = root / "index.html"
        page.write_text(f"{build_site.HEAD_SCRIPT}\n{build_site.PRELOAD_MARKER} -->\n"
                        '<script type="module" src="js/app.js"></script>\n')
        saved = build_site.ROOT
        build_site.ROOT = root
        try:
            build_site.add_preloads(page)
            build_site.inline_head(page, {"file": "digests/2026/2026-12-10.json"})
            stamps = build_site.version_assets(root)
        finally:
            build_site.ROOT = saved
        return page.read_text(), stamps

    def test_each_module_preload_matches_the_stamped_import(self):
        with tempfile.TemporaryDirectory() as tmp:
            page, stamps = self.build_index(Path(tmp))
            self.assertIn(f'<link rel="modulepreload" href="js/util.js?v={stamps["js/util.js"]}">', page)

    def test_the_head_script_is_inline_and_names_the_latest_edition(self):
        with tempfile.TemporaryDirectory() as tmp:
            page, _ = self.build_index(Path(tmp))
            self.assertNotIn('src="js/head.js', page)
            self.assertIn('<script data-latest="digests/2026/2026-12-10.json">\n// the head script\n</script>', page)
            self.assertNotIn("digests/2026/2026-12-10.json\" as=\"fetch\"", page)


class BrokenEdition(unittest.TestCase):
    def test_a_broken_edition_stops_the_build_and_keeps_the_last_site(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "digests" / "2026").mkdir(parents=True)
            (root / "digests" / "2026" / "2026-12-08.json").write_text(json.dumps({"items": []}))
            (root / "_site").mkdir()
            (root / "_site" / "index.html").write_text("last good site")
            saved = build_site.ROOT, build_site.SITE
            build_site.ROOT, build_site.SITE = root, root / "_site"
            try:
                editions, problems = build_site.build()
            finally:
                build_site.ROOT, build_site.SITE = saved
            self.assertEqual(editions, [])
            self.assertTrue(problems)
            self.assertEqual((root / "_site" / "index.html").read_text(), "last good site")


if __name__ == "__main__":
    unittest.main()
