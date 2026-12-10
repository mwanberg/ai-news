# Handoff: AI News You Can Use

Written 10 December 2026. For file-by-file detail and publishing steps, see `README.md`.
This note covers what the README does not: why things are the way they are, and what
will trip you up.

## What this is

A static site for GitHub Pages that presents a curated AI news digest to busy Drupal
professionals. The owner produces a digest JSON file with a separate gathering skill,
irregularly, sometimes twice in a week (for example Tuesday, then again Thursday before
a presentation). Each file becomes an "edition". The site has two tabs: **Top picks**
(curated, readable) and **Everything** (search, filter, sort, past editions).

Nothing has been published yet. There is one real edition, `digests/2026-12-08.json`.

## How data flows

1. `digests/YYYY-MM-DD.json` are the permanent record, one per edition, named for the
   last day covered (`run.range_end`). Digest format version 2; the file describes its
   own fields under `format`.
2. `tools/build_site_data.py` (standard library only) derives `editions.json`,
   `register.json` (a short record of every story in every edition, plus follow-up
   links) and `feed.xml`.
3. `.github/workflows/publish.yml` copies the site into `_site`, runs that script there
   and deploys. It does not commit anything back.
4. The page loads `editions.json` and `register.json`, then the one edition file it needs.
   Other editions load on demand.

## Decisions and why

- **No framework, no front-end build.** Plain ES modules. The project is touched a few
  times a year, so nothing should go stale between visits.
- **Everything is derived from the digest files.** Never hand-edit the generated files,
  and do not add fields to the digests for the site's sake.
- **Editions are named by date, not range** ("Edition of 8 December 2026"). Ranges
  overlap when the owner runs it twice in a week. Each run is a complete snapshot.
- **Same-day re-run replaces the edition** (same file name). A suffix scheme was
  considered and rejected as unlikely to be needed.
- **Top picks rule:** top 5 by `rank`, plus Drupal-topic stories with priority 1 or 2
  outside those five. It lives in `choosePicks` in `js/data.js` only.
- **Action labels are plain words:** Act now, Worth an hour, Good to know, Keep watching.
  In a past edition, or a latest edition over 21 days old, "Act now" becomes "Action
  advised" and a notice appears. Staleness uses the visitor's clock.
- **"New" is computed, not stored.** A story is new in the first edition carrying its
  `id`. Shown only when an edition has a mix of new and repeated stories.
- **Filter layout:** a checkbox list beside the results at 60rem and wider, in a sheet
  (native `<dialog>`) below that. A filter panel above the list was tried and dropped: it
  pushed the list down and made the page jump.
- **No jump menu, no paging within an edition, no "Urgency" sort.** All three were the
  owner's calls. Sorts are Importance (digest rank) and Newest first. Searching all
  editions shows 50 at a time.
- **Design system:** `css/tokens.css` is the only place values live. `css/site.css` uses
  tokens only. `styleguide.html` is drawn by the real components, so check it after any
  styling change.
- **Calm interactions are a requirement.** Nothing opens in the page flow except a
  story's own details. Controls that appear and disappear keep their space. Discrete
  changes cross-fade (View Transitions); typing in search does not. Reduced-motion users
  get instant changes via the motion tokens.
- **Digest text is untrusted data.** All text goes in through `el()` as text nodes, and
  links pass `safeUrl()`. Keep it that way; at least one story quotes a prompt injection.
- **No external requests.** System font stacks, no CDN. British spelling, en-GB dates.

## Quirks

- **Duplicated constants.** The 46rem and 60rem breakpoints are repeated in `site.css`
  and in `SIDE_BY_SIDE` in `js/everything.js`. The known format versions are in both
  `js/config.js` and `tools/build_site_data.py`.
- **Generated files are committed but can go stale.** The workflow rebuilds them, so the
  live site is fine, but a local preview needs `python3 tools/build_site_data.py` first.
- **Local preview needs a web server** (modules and `fetch`). Opening `index.html` from
  disk shows nothing.
- **`register.json` is optional.** Without it the page still works, minus all-editions
  search, the New marker and follow-ups.
- **All-editions search is shallow.** Register records hold headline, source, topics and
  action only. Full text search works inside one edition. Opening a row fetches the full
  record from its edition file.
- **The register keeps every appearance of a story** (about 7 KB per 30-story edition).
  Repeats are collapsed in `js/data.js`, newest kept. Fine for a couple of years.
- **Stable ids matter.** Ids derive from the story's address. If a later run picks a
  different page for the same story, it shows as new and appears twice across editions.
- **Follow-ups** come from matching a story's `related` addresses against earlier
  editions' story addresses (`canonical()` in the build script strips scheme, `www.` and
  a trailing slash).
- **Links are real links, intercepted.** Tabs, edition links and story links carry
  `data-view`, `data-edition` and `data-story`; one click handler in `js/app.js` routes
  them. Permanent links are `?edition=…&view=all#s-<id>`.
- **Filters persist across editions.** Topics missing from the new edition are dropped;
  so is the New filter where it does not apply.
- **`embedded-data` in `js/data.js`** supports single-file previews with data inlined.
  The published site never uses it. The bundler that made those previews is not in the
  repository.
- **`js/styleguide.js` has its own sample story and `ctx` stand-in.** Update both if the
  story shape or the `ctx` contract (documented atop `js/components.js`) changes.
- **The committed `feed.xml` has relative links.** The workflow sets `SITE_URL` so the
  published feed has full ones.
- **A free GitHub plan means a public repository**, so the digests' working fields
  (`process_note`, `found_via`) are public too. The owner knows.

## Not verified, not built

- **The workflow has never run on GitHub.** It follows GitHub's Pages documentation as of
  this date (`checkout@v6`, `configure-pages@v5`, `upload-pages-artifact@v4`,
  `deploy-pages@v4`) and assumes the branch is `main` and Pages source is "GitHub Actions".
- **Motion has not been judged by eye.** End states were tested in a headless browser;
  the feel on a real phone has not.
- **There are no automated tests in the repository.** Tabs, filters, search, sorting,
  editions, permanent links, follow-ups, notices and layout stability were checked with a
  Playwright script against sample editions; neither is included.
- **Discussed but not built:** a monthly link check, a topic trends chart, an "Updated"
  marker when a story's action level changes between editions, and month grouping in the
  edition list.
