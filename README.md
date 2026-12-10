# AI News You Can Use

A small static site for GitHub Pages. No framework, no dependencies, and nothing to
install. The only build step is one Python script that GitHub runs for you.

## Publishing a new edition

1. Name the digest file for the last day it covers, for example `2027-01-15.json`.
2. Upload it to the `digests/` folder on GitHub (Add file, then Upload files).
3. That is all. GitHub rebuilds the edition list, the register and the RSS feed, then
   publishes the site. It takes a minute or two.

If the file is broken, or uses a digest format this site does not know yet, the publish
stops and the live site keeps showing the last good version. The failed run under the
repository's Actions tab says which file and why.

## One-time setup on GitHub

1. Create a repository and upload everything in this folder, including the hidden
   `.github` folder.
2. In the repository, open Settings, then Pages. Under "Build and deployment", set
   Source to "GitHub Actions".
3. Push to `main` (or run "Publish site" from the Actions tab). The site address appears
   on the Pages settings screen.

## What is here

| Path | What it is |
| --- | --- |
| `index.html` | The page. Two tabs: Top picks and Everything. |
| `styleguide.html` | Every design token and component, drawn with the site's own styles and code. |
| `css/tokens.css` | Design tokens: colours, type scale, spacing scale, shapes, motion. **Edit this to change the look.** |
| `css/site.css` | Components. Uses only the tokens, never raw colours or sizes. |
| `js/config.js` | Settings and all wording (action labels, topic names, sort names). |
| `js/util.js` | Small helpers: building elements, icons, dates, safe links, cross-fades. |
| `js/data.js` | Loading editions and the register, plus the filter and sort rules. |
| `js/components.js` | Shared parts: tag, story, row, choice, sheet, anything that opens and closes. |
| `js/picks.js` | The Top picks tab. |
| `js/everything.js` | The Everything tab: search, filters, sorting, the list. |
| `js/editions.js` | The edition bar and the list of editions by year. |
| `js/app.js` | Page state, the address bar, and what to draw. |
| `HANDOFF.md` | Why things are the way they are, and the quirks to know before changing anything. |
| `digests/` | One JSON file per edition. These are the permanent record; never edit them after publishing. |
| `tools/build_site_data.py` | Builds `editions.json`, `register.json` and `feed.xml` from `digests/`. |
| `.github/workflows/publish.yml` | Runs that script and publishes the site on every push. |
| `editions.json`, `register.json`, `feed.xml` | Generated. Included so the folder works as it is; GitHub rebuilds them on every publish. |

## How it behaves

- **Editions, not weeks.** Each digest is an edition, named for the last day it covers
  ("Edition of 10 December 2026"). Gaps between editions need no special handling, and
  editions may overlap: run it on Tuesday and again on Thursday and you get two editions.
- **New since last time.** When an edition overlaps an earlier one, stories making their
  first appearance are marked "New" and can be filtered with "New in this edition". This
  is worked out from the story ids, so nothing extra goes in the digest files.
- **Same-day re-runs.** Uploading a file with the same name replaces that edition. GitHub
  keeps the earlier version in its history.
- **Past editions.** The edition button lists every edition by year. On wider screens,
  arrows step to the older and newer edition.
- **Old advice is labelled.** In a past edition, or when the latest is more than 21 days
  old, "Act now" reads "Action advised", "What to do" reads "Advice at the time", and a
  notice says when the edition was prepared.
- **Everything.** Search, filter by topic and action, show top picks only, and sort.
  "Look in" switches between this edition and all editions.
- **Permanent links.** Every story has a "Copy link" control. The link opens the right
  edition with that story open.
- **Follow-ups.** When a later story lists an earlier one under `related`, the earlier
  story shows an "Update" line linking to it.
- **Repeats.** A story that appears in several editions is listed once when searching all
  editions, from the newest.
- **RSS.** `feed.xml` has one entry per edition.

## Changing the look

1. Open `styleguide.html` to see the current tokens and components.
2. Change a value in `css/tokens.css`. Both pages follow.
3. If a component needs a new rule, add it to `css/site.css` using token names only.

Rules of thumb that keep the page calm:

- Spacing: inside a story use `--space-1` to `--space-4`; between stories and sections
  use `--space-7` and `--space-8`.
- Motion: every animation uses `--motion-fast` or `--motion-base`. People who ask their
  device for reduced motion get instant changes.
- Nothing opens in the flow of the page except a story's own details, so controls and
  lists do not jump. Filters sit beside the list on wide screens and in a sheet on phones.

## Changing the wording or the rules

- Labels, topic names, sort names: `js/config.js`.
- How many stories lead Top picks, when an edition counts as old, how many stories show
  at a time across all editions: `SETTINGS` in `js/config.js`.
- A new digest format version: add it to `knownFormats` in `js/config.js` and to
  `KNOWN_FORMATS` in `tools/build_site_data.py`, after updating the page to read it.

## Previewing on your computer

```
python3 tools/build_site_data.py
python3 -m http.server 8000
```

Then visit http://localhost:8000/.

## Addresses

Everything on show is in the address bar, so any view can be bookmarked or shared.

- `?edition=2026-12-08` a past edition (the latest needs no parameter)
- `?view=all` the Everything tab
- `?view=all&editions=all` search all editions
- `?view=all&topic=drupal,security` filter by topic
- `?view=all&action=act,try` filter by action
- `?view=all&picks=1` top picks only
- `?view=all&new=1` stories new in this edition
- `?view=all&q=docker` search
- `?view=all&sort=newest` newest first (the default is by importance)
- `?edition=2026-12-08&view=all#s-7533c27b713d` one story, opened
