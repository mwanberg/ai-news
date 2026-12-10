"""The register format: its fields, allowed values and shared helpers.

One place defines the format, so the script that writes run files
(finalize.py), the script that merges them (merge_register.py) and the
description embedded in every file cannot drift apart. Standard library only.
"""
import datetime as dt
import hashlib
import json
import os
import re
import tempfile
import unicodedata
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

FORMAT_VERSION = "2"

# Allowed values and what each means. Order matters where noted.
ACTIONS = {  # in ranking order
    "act": "Do something this week.",
    "try": "Worth an hour's experiment.",
    "know": "Changes how you think or what you tell a client; nothing to do now.",
    "watch": "Unresolved; likely to need action later.",
}
PRIORITIES = {
    1: "Leads the quick-read digest. At most three per run.",
    2: "In the digest. Priorities 1 and 2 together are at most ten per run.",
    3: "Register only: kept on file, not in the quick read.",
}
BASES = {
    "primary": "The publisher originated the information.",
    "reported": "A report on someone else's news; the caveat says so.",
    "supplied": "Text the owner provided.",
}
KINDS = {"news": "", "release": "", "advisory": "", "research": "", "opinion": "", "how-to": ""}
DATE_BASES = {
    "page": "The date is shown on the page.",
    "feed": "The date comes from a dated listing entry for the page.",
    "url": "The date is read from the address.",
}
PUBLISHER_KINDS = {"project": "", "vendor": "", "government": "", "standards-body": "", "research": "",
                   "news-outlet": "", "practitioner": ""}
LANES = {
    "listing": "Found on a page that was read directly.",
    "pointer": "Found through a page used only for leads.",
    "open": "Found by an open search.",
    "scoped": "Found by a search restricted to named sites.",
    "supplied": "Text the owner provided.",
}
TOPICS = ["security", "privacy", "models", "dev-tools", "drupal", "design-ux", "accessibility",
          "hardware-networking", "work-money", "policy", "hype-check", "life"]

# Every field of an item, in file order: (name, kind, description).
# kind: "text" (never null), "text?" (text or null), "enum:<name>", "int", "bool", "date", "url", "topics", "related".
FIELDS = [
    ("id", "text", "Stable identifier: 12 hex characters derived from the canonical form of url."),
    ("headline", "text", "What the news is, in plain words. At most 14 words."),
    ("date", "date", "Publication date of the page at url, YYYY-MM-DD."),
    ("url", "url", "The page the item was checked against."),
    ("source", "text", "Publisher name. Its wording can vary between runs; group by source_domain."),
    ("source_domain", "text", "Host of url without a leading www."),
    ("why", "text", "Why it matters to the reader. At most 50 words."),
    ("summary", "text", "The details. At most 60 words."),
    ("takeaway", "text?", "One concrete step the reader could take. Null when there is none."),
    ("caveat", "text?", "Something to keep in mind about the news. Never null when basis is reported."),
    ("title", "text", "The page's own heading, as published."),
    ("publisher_kind", "enum:publisher_kind", "What kind of publisher the source is."),
    ("source_note", "text?", "Who the publisher is. Filled in when source_known is false."),
    ("author", "text?", "The author the page names."),
    ("date_basis", "enum:date_basis", "Where the date was read."),
    ("kind", "enum:kind", "What kind of piece the page is."),
    ("topics", "topics", "One to three topics, the main one first."),
    ("ai_angle", "text", "One line on how AI is part of the story."),
    ("action", "enum:action", "What the reader can do with the item."),
    ("priority", "int", "1, 2 or 3: where the item belongs."),
    ("rank", "int", "Position within its run, 1 first: by priority, then action (act, try, know, watch), then newest date."),
    ("found_via", "text", "The id of the source that led to the story, or supplied."),
    ("lane", "enum:lane", "How that source works."),
    ("basis", "enum:basis", "Whose information the page carries."),
    ("source_known", "bool", "False when the site is not in the gathering skill's fixed list."),
    ("related", "related", "Other addresses for the story. Each has url and opened; opened is true only if the page was read during the run."),
    ("process_note", "text?", "How the item was established, such as where a date came from."),
]
ORDER = [name for name, _, _ in FIELDS]
KIND_OF = {name: kind for name, kind, _ in FIELDS}
ENUMS = {"action": ACTIONS, "basis": BASES, "kind": KINDS, "date_basis": DATE_BASES,
         "publisher_kind": PUBLISHER_KINDS, "lane": LANES}
READER_TEXT = ["headline", "why", "summary", "takeaway", "caveat"]
WORD_LIMITS = {"headline": 14, "summary": 60, "why": 50, "ai_angle": 30, "takeaway": 25, "source_note": 30}

TRACKING = re.compile(r"^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|source$)")
ARXIV = re.compile(r"^/(?:abs|pdf)/([^/]+?)(?:v\d+)?(?:\.pdf)?$")
MARKUP = [(re.compile(r"<[a-zA-Z/!]"), "HTML"), (re.compile(r"`|\*\*|\]\("), "Markdown"),
          (re.compile(r"https?://"), "a web address")]


def format_block():
    """The description of the format that every register file carries."""
    def meanings(table):
        return {str(k): v for k, v in table.items()} if any(table.values()) else sorted(table)
    return {
        "version": FORMAT_VERSION,
        "notes": [
            "Text fields are plain text: no Markdown and no HTML.",
            "No field is ever left out. A field that does not apply is null, or [] for related.",
            "Items are listed in rank order.",
        ],
        "fields": {name: desc for name, _, desc in FIELDS},
        "values": {
            "action": meanings(ACTIONS), "priority": meanings(PRIORITIES), "basis": meanings(BASES),
            "kind": meanings(KINDS), "date_basis": meanings(DATE_BASES),
            "publisher_kind": meanings(PUBLISHER_KINDS), "lane": meanings(LANES), "topics": list(TOPICS),
        },
    }


def clean_text(value):
    """Tidy a text value: one line, single spaces, no stray edges. Other values pass through."""
    if not isinstance(value, str):
        return value
    value = unicodedata.normalize("NFC", value).replace(" ", " ")
    return re.sub(r"\s+", " ", value).strip()


def host_of(url):
    host = urlsplit(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def normalise(url):
    """Canonical form of a URL, so the same page always gets the same id."""
    p = urlsplit(url.strip())
    host = host_of(url.strip())
    path = p.path.rstrip("/") or "/"
    if host == "arxiv.org":  # the abstract page and the PDF are one paper
        m = ARXIV.match(path)
        if m:
            return urlunsplit(("https", host, "/abs/" + m.group(1), "", ""))
    query = urlencode([(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True)
                       if not TRACKING.match(k.lower())])
    return urlunsplit(("https", host, path, query, ""))


def make_id(url):
    return hashlib.sha1(normalise(url).encode("utf-8")).hexdigest()[:12]


def words(text):
    return len(str(text).split())


def is_url(value):
    return isinstance(value, str) and bool(re.match(r"^https?://[^\s/]+\.[^\s/]+", value))


def is_date(value):
    try:
        return isinstance(value, str) and bool(dt.date.fromisoformat(value))
    except ValueError:
        return False


def rank_key(item):
    """Sort key for the order of items within a run."""
    action_order = list(ACTIONS).index(item["action"]) if item.get("action") in ACTIONS else len(ACTIONS)
    newest_first = -dt.date.fromisoformat(item["date"]).toordinal()
    return (item["priority"], action_order, newest_first, item["headline"].lower())


def validate_record(item, label="item"):
    """Problems with one finished register item. Extra fields are allowed
    (a merged register adds its own); every format field must be present and well formed."""
    if not isinstance(item, dict):
        return [f"{label}: must be an object"]
    errs = []
    for name, kind, _ in FIELDS:
        if name not in item:
            errs.append(f"{label}: field {name} is missing")
            continue
        v = item[name]
        if kind == "text" and not (isinstance(v, str) and v.strip()):
            errs.append(f"{label}: {name} must be text")
        elif kind == "text?" and not (v is None or (isinstance(v, str) and v.strip())):
            errs.append(f"{label}: {name} must be text or null")
        elif kind.startswith("enum:") and v not in ENUMS[kind[5:]]:
            errs.append(f"{label}: {name} must be one of {sorted(ENUMS[kind[5:]])}")
        elif kind == "int" and (not isinstance(v, int) or isinstance(v, bool) or v < 1):
            errs.append(f"{label}: {name} must be a whole number of 1 or more")
        elif kind == "bool" and not isinstance(v, bool):
            errs.append(f"{label}: {name} must be true or false")
        elif kind == "date" and not is_date(v):
            errs.append(f"{label}: {name} must be a date like 2026-12-08")
        elif kind == "url" and not is_url(v):
            errs.append(f"{label}: {name} must be a full http(s) address")
        elif kind == "topics" and not (isinstance(v, list) and 1 <= len(v) <= 3 and all(t in TOPICS for t in v)):
            errs.append(f"{label}: {name} must be one to three of {TOPICS}")
        elif kind == "related" and not (isinstance(v, list) and all(
                isinstance(r, dict) and is_url(r.get("url")) and isinstance(r.get("opened"), bool) for r in v)):
            errs.append(f'{label}: {name} must be a list of {{"url": ..., "opened": true or false}}')
    if not errs:
        if item["priority"] not in PRIORITIES:
            errs.append(f"{label}: priority must be 1, 2 or 3")
        if item["id"] != make_id(item["url"]):
            errs.append(f"{label}: id does not match url")
        if item["basis"] == "reported" and not item["caveat"]:
            errs.append(f"{label}: basis is reported, so caveat must not be null")
    return errs


def validate_run_file(data):
    """Problems with a whole run file, as written by finalize.py."""
    if not isinstance(data, dict) or not isinstance(data.get("items"), list) or not isinstance(data.get("run"), dict):
        return ['the file must be an object with "format", "run" and "items"']
    version = (data.get("format") or {}).get("version")
    if version != FORMAT_VERSION:
        return [f"format version is {version!r}; this script reads version {FORMAT_VERSION!r}"]
    errs = []
    for key in ("range_start", "range_end"):
        if not is_date(data["run"].get(key)):
            errs.append(f"run.{key} must be a date like 2026-12-08")
    seen = set()
    for n, item in enumerate(data["items"], 1):
        label = f"item {n} ({str(item.get('headline', '?'))[:40]})" if isinstance(item, dict) else f"item {n}"
        errs += validate_record(item, label)
        if isinstance(item, dict) and item.get("id") in seen:
            errs.append(f"{label}: id {item['id']} appears twice")
        if isinstance(item, dict):
            seen.add(item.get("id"))
    return errs


def write_json(path, data):
    """Write JSON so that a failure part-way never leaves a damaged file behind."""
    folder = os.path.dirname(os.path.abspath(path))
    os.makedirs(folder, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise
