#!/usr/bin/env python3
"""Tests for the site build. Run: python3 tools/test_tools.py"""
import json
import tempfile
import unittest
from pathlib import Path

import build_site


def item(n, url, related=()):
    return {"id": f"id-{n}", "url": url, "headline": f"Story {n}", "topics": ["security"], "priority": 2,
            "related": [{"url": u, "opened": True} for u in related]}


def edition(end, *items):
    return {"id": end, "data": {"run": {"range_end": end}, "items": list(items)}}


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
