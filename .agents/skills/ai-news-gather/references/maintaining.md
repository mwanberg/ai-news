# Maintaining this skill

This note is for whoever revises the skill between runs. You don't need it during a run.

## The fixed list in `searches.json`

Unverified information is worse than none, and that applies to the skill's own source list.

- An entry is `proven` when a run added as an edition kept dated, in-range items from it.
- It is `trial` when a test showed it current and useful, but no run has kept anything from it yet.
- It is `untested` when it has never been run.
- Nothing is added from memory. Before adding a site, open it and confirm it is current, dated, links to originals where it reports others' work, and is run by someone identifiable. Record what you saw in its `evidence`.
- A new site becomes a candidate only after it has produced kept items in more than one run. The run report lists new sources; it does not recommend them. Adding one is the owner's decision.

## What the editions tool does after each run

`tools/editions.py add` keeps the list current:

- It counts the items each entry led to (`found_via`) in each recent edition that ran the entry's block, one count per week, and writes them to the entry's `kept` list, newest first, over a fixed number of recent weeks. Nobody edits `kept` by hand. `evidence` stays as people wrote it: what was seen when the entry was added or last judged.
- It sets an entry to `proven` once a run keeps something from it.
- A `trial` or `proven` entry that kept nothing in its last two counted weeks is listed in the tool's summary. After a third, the tool removes it and bumps `version`.

## Changing the audience

Go through all of these with the owner, since each one names the current audience:

- **Reader and interests:** rewrite `interests.md`. The skill and the scout brief take the reader from it.
- **Sources:** replace the entries in `searches.json` that serve only the old audience, following the rules above.
- **Topics:** a topic is in three lists that have to match: `TOPICS` in `scripts/register_format.py`, "Topics" in `SKILL.md`, and `TOPICS` in the repository's `js/config.js`, which has the names readers see. Remove a topic only when no edition in `digests/` uses it, because an edition with an unknown topic stops the site from building.
- **Top picks:** `RESERVED_TOPIC` in `tools/build_site.py` is the topic that gets a place in the top picks.
- **Page text:** search `index.html`, `js/` and `tools/build_site.py` for the old audience and, if the site gets a new name, for the old title. A new title also needs a new heading size: see `--text-display` in `css/tokens.css`.

## When you change something

- Change one thing at a time where you can, so a run's result can be attributed.
- Test a change before it goes in: a new search by running it and counting in-range results, a new listing by opening it, a change to the scout brief by running one scout on one block.
- Bump `version` in `searches.json` whenever you change that file by hand.
- Keep the files a run reads (`SKILL.md`, `interests.md`, `searches.json`, `references/scout.md`) to rules and current state, with no history, so every run reads about the same amount.
- After a change made because something slipped through a run, say in the change what it guards against, and treat it as untested until a later run shows the case handled.
- Run `scripts/test_scripts.py` after changing `scripts/`. Changing the format means changing `scripts/register_format.py` and bumping `FORMAT_VERSION`.
