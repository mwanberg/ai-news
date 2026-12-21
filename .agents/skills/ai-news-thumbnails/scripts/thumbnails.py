#!/usr/bin/env python3
"""Fetch a preview thumbnail for each item of an "AI news you can use" register file.

For each item it reads the item's own page, takes the preview image the page
declares (og:image and its relatives), downloads it, checks it is a real raster
image of a useful size, crops it to one shape and saves it as a small WebP named
after the item's id. Images that two or more items share are treated as a
site's logo and dropped. It writes thumbnails.json, a contact sheet for a quick
look, and a zip of everything the site-building agent needs, which works offline.

Usage:
  python3 thumbnails.py REGISTER.json [--out DIR] [--priorities 1,2,3]
                        [--image ID=URL ...] [--drop ID ...] [--width 400]

--image ID=URL  supplies a preview-image address for an item whose page this
                script could not read, found with another tool. The image is
                still downloaded and checked here. Marked found_by "webfetch".
--drop ID       leaves an item without a thumbnail (status "dropped"), after
                a look at the contact sheet showed a logo, blank or unrelated image.

Needs Pillow. Network access goes through the environment's proxy settings.
"""
import argparse
import datetime as dt
import hashlib
import io
import json
import os
import shutil
import sys
import urllib.error
import urllib.request
import zipfile
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

from PIL import Image, ImageDraw, ImageOps

FORMAT_VERSION = "1"
USER_AGENT = "Mozilla/5.0 (compatible; ai-news-thumbnails/1; link preview for a newsletter)"
PAGE_MAX = 3 * 1024 * 1024
IMAGE_MAX = 10 * 1024 * 1024
TIMEOUT = 20
MIN_SOURCE_WIDTH = 300
ASPECT = 1200 / 630  # the usual shape of a link-preview image
Image.MAX_IMAGE_PIXELS = 50_000_000
# Meta tags that name a preview image, best first.
IMAGE_KEYS = ["og:image:secure_url", "og:image:url", "og:image", "twitter:image", "twitter:image:src"]
REASONS = {
    "page-unreachable": "The item's page could not be read from here.",
    "no-preview-image": "The page declares no preview image.",
    "not-https": "The preview image address is not https.",
    "download-failed": "The preview image could not be downloaded.",
    "not-an-image": "The address did not return a raster image.",
    "too-large": "The image file is over the size limit.",
    "too-small": "The image is too small to be a preview (usually an icon).",
    "shared-image": "Two or more items use the same image, so it is a site logo or default.",
    "dropped": "Removed after a look at the contact sheet.",
    "not-selected": "The item's priority was not selected for this run.",
}


class MetaImages(HTMLParser):
    """Collects preview-image declarations from a page's meta and link tags."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.found = {}

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").strip().lower()
            if key in IMAGE_KEYS and a.get("content", "").strip():
                self.found.setdefault(key, a["content"].strip())
        elif tag == "link" and "image_src" in a.get("rel", "").lower().split() and a.get("href"):
            self.found.setdefault("image_src", a["href"].strip())


def fetch(url, limit, accept):
    """GET url. Returns (final_url, content_type, body). Raises on failure or when over limit."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": accept})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
        body = resp.read(limit + 1)
        if len(body) > limit:
            raise ValueError("over size limit")
        return resp.geturl(), resp.headers.get("Content-Type", ""), body


def preview_address(page_url, html):
    """The best preview-image address a page declares, made absolute; None if it declares none."""
    parser = MetaImages()
    try:
        parser.feed(html)
    except Exception:  # broken markup: keep whatever was found before it
        pass
    for key in IMAGE_KEYS + ["image_src"]:
        if key in parser.found:
            return urljoin(page_url, parser.found[key])
    return None


def make_thumb(data, width):
    """Decode, check and crop image bytes. Returns a PIL image, or a reason code."""
    try:
        img = Image.open(io.BytesIO(data))
        if img.format not in {"PNG", "JPEG", "WEBP", "GIF", "AVIF"}:
            return "not-an-image"
        img.load()
    except Exception:
        return "not-an-image"
    if img.width < MIN_SOURCE_WIDTH:
        return "too-small"
    img = ImageOps.exif_transpose(img)
    img = img.convert("RGBA" if img.mode in ("RGBA", "LA", "P") else "RGB")
    return ImageOps.fit(img, (width, round(width / ASPECT)), Image.LANCZOS, centering=(0.5, 0.5))


def load_register(path):
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not isinstance(data.get("run"), dict):
        sys.exit("error: not a register file (needs run and items)")
    for n, item in enumerate(data["items"], 1):
        if not isinstance(item, dict) or not item.get("id") or not item.get("url"):
            sys.exit(f"error: item {n} has no id or url")
    return data


def parse_pairs(values):
    pairs = {}
    for v in values or []:
        if "=" not in v:
            sys.exit(f"error: --image needs ID=URL, got {v!r}")
        k, u = v.split("=", 1)
        pairs[k.strip()] = u.strip()
    return pairs


def process(register, out_dir, priorities, overrides, drops, width, fetcher=fetch):
    """Fetch and save thumbnails. Returns the manifest's items mapping."""
    results, images = {}, {}
    for item in register["items"]:
        iid, page = item["id"], item["url"]
        entry = {"page_url": page, "priority": item.get("priority")}
        if item.get("priority") not in priorities:
            results[iid] = {**entry, "status": "none", "reason": "not-selected"}
            continue
        if iid in drops:
            results[iid] = {**entry, "status": "none", "reason": "dropped"}
            continue
        found_by, address = "page-html", None
        if iid in overrides:
            found_by, address = "webfetch", overrides[iid]
        else:
            try:
                final, _, body = fetcher(page, PAGE_MAX, "text/html,application/xhtml+xml")
                address = preview_address(final, body.decode("utf-8", errors="replace"))
            except Exception as exc:
                results[iid] = {**entry, "status": "none", "reason": "page-unreachable", "detail": str(exc)[:120]}
                continue
            if not address:
                results[iid] = {**entry, "status": "none", "reason": "no-preview-image"}
                continue
        if urlsplit(address).scheme != "https":
            results[iid] = {**entry, "status": "none", "reason": "not-https", "image_url": address}
            continue
        try:
            _, ctype, data = fetcher(address, IMAGE_MAX, "image/avif,image/webp,image/png,image/jpeg,image/*")
        except ValueError:
            results[iid] = {**entry, "status": "none", "reason": "too-large", "image_url": address}
            continue
        except Exception as exc:
            results[iid] = {**entry, "status": "none", "reason": "download-failed", "image_url": address,
                            "detail": str(exc)[:120]}
            continue
        thumb = make_thumb(data, width)
        if isinstance(thumb, str):
            results[iid] = {**entry, "status": "none", "reason": thumb, "image_url": address}
            continue
        digest = hashlib.sha256(data).hexdigest()
        images[iid] = thumb
        results[iid] = {**entry, "status": "ok", "image_url": address, "found_by": found_by, "sha256": digest}

    # An image used by two or more items is a site default or logo.
    seen = {}
    for iid, r in results.items():
        if r["status"] == "ok":
            for key in (r["sha256"], r["image_url"]):
                seen.setdefault(key, set()).add(iid)
    shared = set().union(*[ids for ids in seen.values() if len(ids) > 1]) if seen else set()
    for iid in shared:
        r = results[iid]
        results[iid] = {"page_url": r["page_url"], "priority": r["priority"], "status": "none",
                        "reason": "shared-image", "image_url": r["image_url"]}
        images.pop(iid, None)

    for iid, img in images.items():
        name = f"{iid}.webp"
        img.save(os.path.join(out_dir, name), "WEBP", quality=78, method=5)
        r = results[iid]
        r.pop("sha256", None)
        r.update({"file": name, "width": img.width, "height": img.height})
    return results


def contact_sheet(out_dir, register, results, path):
    """One image showing every thumbnail with its id and headline start, for a single look."""
    ok = [i for i in register["items"] if results[i["id"]]["status"] == "ok"]
    if not ok:
        return False
    cols, cw, ch, label = 3, 400, 210, 34
    rows = (len(ok) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cw, rows * (ch + label)), "white")
    draw = ImageDraw.Draw(sheet)
    for n, item in enumerate(ok):
        x, y = (n % cols) * cw, (n // cols) * (ch + label)
        with Image.open(os.path.join(out_dir, results[item["id"]]["file"])) as t:
            t = t.convert("RGB")
            t.thumbnail((cw, ch))
            sheet.paste(t, (x, y))
        draw.text((x + 4, y + ch + 3), item["id"], fill="black")
        draw.text((x + 4, y + ch + 17), str(item.get("headline", ""))[:58], fill="dimgray")
    sheet.save(path, "JPEG", quality=70)
    return True


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("register")
    ap.add_argument("--out", help="output folder; default thumbnails-<range end>")
    ap.add_argument("--priorities", default="1,2,3")
    ap.add_argument("--image", action="append", help="ID=URL found with another tool, for an unreachable page")
    ap.add_argument("--drop", action="append", default=[], help="item id to leave without a thumbnail")
    ap.add_argument("--width", type=int, default=400)
    args = ap.parse_args(argv)

    register = load_register(args.register)
    end = register["run"].get("range_end", "undated")
    out_dir = args.out or f"thumbnails-{end}"
    if os.path.isdir(out_dir):
        names = os.listdir(out_dir)
        if names and "thumbnails.json" not in names:
            sys.exit(f"error: {out_dir} exists and was not made by this script; choose another --out")
        shutil.rmtree(out_dir)
    os.makedirs(out_dir)
    priorities = {int(p) for p in args.priorities.split(",") if p.strip()}
    ids = {i["id"] for i in register["items"]}
    overrides = parse_pairs(args.image)
    for bad in (set(overrides) | set(args.drop)) - ids:
        sys.exit(f"error: {bad} is not an item id in this register")

    results = process(register, out_dir, priorities, overrides, set(args.drop), args.width)
    ok = sum(1 for r in results.values() if r["status"] == "ok")
    manifest = {
        "format": {
            "name": "ai-news-thumbnails",
            "version": FORMAT_VERSION,
            "notes": [
                "Keys of items are register item ids. Each ok item has a WebP file in this folder.",
                "All thumbnails have the same size, given by width and height.",
                "status none means no thumbnail: show the topic icon or nothing, never a broken image.",
                "Show thumbnails with empty alt text (the headline beside them says what they are), "
                "explicit width and height, and lazy loading below the first screen.",
                "Serve the files from the site itself; do not link to image_url.",
                "image_url and page_url are a record of where each image came from.",
            ],
            "reasons": REASONS,
        },
        "register": {
            "file": os.path.basename(args.register),
            "range_start": register["run"].get("range_start"),
            "range_end": end,
            "generated": register["run"].get("generated"),
            "item_count": len(register["items"]),
        },
        "generated": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "width": args.width,
        "height": round(args.width / ASPECT),
        "thumbnail_count": ok,
        "items": results,
    }
    with open(os.path.join(out_dir, "thumbnails.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, ensure_ascii=False, indent=2)

    sheet = f"contact-sheet-{end}.jpg"
    has_sheet = contact_sheet(out_dir, register, results, sheet)
    zip_path = f"{out_dir}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for name in sorted(os.listdir(out_dir)):
            z.write(os.path.join(out_dir, name), f"{os.path.basename(out_dir)}/{name}")

    print(f"thumbnails: {ok} of {len(results)} items -> {zip_path}")
    if has_sheet:
        print(f"contact sheet: {sheet}")
    counts = {}
    for r in results.values():
        if r["status"] != "ok":
            counts[r["reason"]] = counts.get(r["reason"], 0) + 1
    for reason, n in sorted(counts.items()):
        print(f"  none, {reason}: {n}")
    unreachable = [(i, r["page_url"]) for i, r in results.items() if r.get("reason") == "page-unreachable"]
    if unreachable:
        print("unreachable pages (try a web page tool such as WebFetch):")
        for iid, url in unreachable:
            print(f"  {iid} {url}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
