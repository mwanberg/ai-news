#!/usr/bin/env python3
"""Offline tests for thumbnails.py. Run: python3 test_thumbnails.py"""
import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import thumbnails as t  # noqa: E402
from PIL import Image  # noqa: E402


def png(w, h, color):
    buf = io.BytesIO()
    Image.new("RGB", (w, h), color).save(buf, "PNG")
    return buf.getvalue()


def page(image_tag):
    return f"<html><head><title>x</title>{image_tag}</head><body>hi</body></html>".encode()


class FakeWeb:
    def __init__(self, routes):
        self.routes = routes

    def __call__(self, url, limit, accept):
        if url not in self.routes:
            raise OSError("refused")
        ctype, body = self.routes[url]
        if len(body) > limit:
            raise ValueError("over size limit")
        return url, ctype, body


def register(*items):
    return {"run": {"range_start": "2026-12-01", "range_end": "2026-12-08"},
            "items": [{"id": i, "url": u, "priority": p, "headline": i} for i, u, p in items]}


class Tests(unittest.TestCase):
    def run_it(self, reg, routes, **kw):
        out = tempfile.mkdtemp()
        res = t.process(reg, out, kw.get("pri", {1, 2, 3}), kw.get("over", {}), kw.get("drop", set()),
                        400, fetcher=FakeWeb(routes))
        return out, res

    def test_og_image_relative_and_saved(self):
        reg = register(("a1", "https://s.example/post", 1))
        routes = {"https://s.example/post": ("text/html", page('<meta property="og:image" content="/img/p.png">')),
                  "https://s.example/img/p.png": ("image/png", png(1200, 630, "red"))}
        out, res = self.run_it(reg, routes)
        self.assertEqual(res["a1"]["status"], "ok")
        self.assertEqual(res["a1"]["image_url"], "https://s.example/img/p.png")
        with Image.open(os.path.join(out, "a1.webp")) as im:
            self.assertEqual(im.size, (400, 210))

    def test_twitter_name_attribute(self):
        html = page('<meta name="twitter:image" content="https://cdn.example/t.png">')
        self.assertEqual(t.preview_address("https://s.example/p", html.decode()), "https://cdn.example/t.png")

    def test_no_image_unreachable_small_http(self):
        reg = register(("n", "https://s.example/none", 1), ("u", "https://gone.example/p", 1),
                       ("s", "https://s.example/small", 2), ("h", "https://s.example/http", 2))
        routes = {"https://s.example/none": ("text/html", page("")),
                  "https://s.example/small": ("text/html", page('<meta property="og:image" content="https://s.example/i.png">')),
                  "https://s.example/i.png": ("image/png", png(64, 64, "blue")),
                  "https://s.example/http": ("text/html", page('<meta property="og:image" content="http://s.example/x.png">'))}
        _, res = self.run_it(reg, routes)
        self.assertEqual(res["n"]["reason"], "no-preview-image")
        self.assertEqual(res["u"]["reason"], "page-unreachable")
        self.assertEqual(res["s"]["reason"], "too-small")
        self.assertEqual(res["h"]["reason"], "not-https")

    def test_shared_image_is_dropped(self):
        tag = page('<meta property="og:image" content="https://s.example/logo.png">')
        reg = register(("a", "https://s.example/1", 1), ("b", "https://s.example/2", 2))
        routes = {"https://s.example/1": ("text/html", tag), "https://s.example/2": ("text/html", tag),
                  "https://s.example/logo.png": ("image/png", png(1200, 630, "green"))}
        out, res = self.run_it(reg, routes)
        self.assertEqual({res["a"]["reason"], res["b"]["reason"]}, {"shared-image"})
        self.assertEqual([f for f in os.listdir(out) if f.endswith(".webp")], [])

    def test_override_drop_priority_and_svg(self):
        reg = register(("o", "https://blocked.example/p", 1), ("d", "https://s.example/d", 1),
                       ("r", "https://s.example/r", 3), ("v", "https://s.example/v", 1))
        routes = {"https://cdn.example/o.png": ("image/png", png(1200, 630, "white")),
                  "https://s.example/v": ("text/html", page('<meta property="og:image" content="https://s.example/v.svg">')),
                  "https://s.example/v.svg": ("image/svg+xml", b"<svg xmlns='http://www.w3.org/2000/svg'/>")}
        _, res = self.run_it(reg, routes, pri={1, 2}, over={"o": "https://cdn.example/o.png"}, drop={"d"})
        self.assertEqual((res["o"]["status"], res["o"]["found_by"]), ("ok", "webfetch"))
        self.assertEqual(res["d"]["reason"], "dropped")
        self.assertEqual(res["r"]["reason"], "not-selected")
        self.assertEqual(res["v"]["reason"], "not-an-image")


if __name__ == "__main__":
    unittest.main(verbosity=1)
