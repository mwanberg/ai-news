# Maintaining this skill

This note is for whoever revises the skill between runs. It is not needed during a run.

## The standard for the fixed list

The owner's rule: unverified information is worse than none, and that applies to the skill's own source list.

- An entry in `searches.json` is `proven` when a real run kept dated, in-range items from it.
- It is `trial` when a test showed it current and useful, but no run has kept anything from it yet.
- It is `untested` when it has never been run.
- Nothing is added from memory. Before adding a site, open it and confirm it is current, dated, links to originals where it reports others' work, and is run by someone identifiable. Record what you saw in its `evidence`.
- After each run, update each entry's `evidence` from the run-details file. A `trial` or `proven` entry with nothing kept in two runs in a row is flagged to the owner; after a third it is removed. Count only runs of different weeks: every run up to 8 December 2026 covered the same week, which shows how versions of the skill compare but not which sources last.
- A new site becomes a candidate only after it has produced kept items in more than one run. The run report lists new sources; it does not recommend them.

## What testing has shown (December 2026)

- The search tool has no date filter and ignores `after:` and `before:`. Month and year in a query are only a hint.
- In standard mode, month-keyed news searches returned almost nothing from the right week (1 of 64 results). In extended mode, 13 of 36 were in range. Rewording did not help.
- Generic category searches find roundups and listicles, not original announcements. Searches for terminal tools, local development environments and testing tools returned nothing else, so they were removed.
- Pages read directly were the best source: most kept items came from listings.
- A page opens only if a search in the session returned its address, or it is a same-site link. A search restricted to the page's site usually unlocks it; some new posts on small sites cannot be reached at all.
- A Haiku scout sorted dates, applied the interests and took notes accurately. Its own paraphrases were the weak point, which is why scouts quote and the editor checks every item.
- A helper costs roughly 55,000 tokens of setup before it does anything, so one scout per block beats many small helpers.

## When you change something

- Change one thing at a time where you can, so a run's result can be attributed.
- Test a change before it goes in: a new search by running it and counting in-range results, a new listing by opening it, a change to the scout brief by running one scout on one block.
- Bump `version` in `searches.json` whenever that file changes.
- Tell the owner what is tested and what is a guess.

## What the first scout run showed (8 December 2026)

- The editor's session is most of the cost, and it is driven by the number of steps: each step re-reads the standing instructions and everything gathered so far. Scouts on a small model did not make the run cheaper; the same spend bought more items, each checked.
- Removed after that run: the model-release search, which kept nothing while the tracker produced five model items.
- A scout stopped at the first page of a listing and missed a story on the second. Scouts also called tools outside their set three times across tests and runs.
- The owner's rulings since: only significant updates count, so weekly releases are out; opinion that restates a known idea is out; small or niche new tools and modules are in; AI finding weaknesses in cryptography is in.
- The owner wants a quick read of five to ten items. Priorities 1 and 2 are the digest (the script caps them at three and ten); priority 3 is register only. Scouts do not cut for the digest: ranking is the editor's job.
- That run took 24 editor steps. Avoidable ones: reading the scout brief and the script, reading notes in two steps, four steps of searching for originals the scouts had not opened, a separate word-count check, and small edits to the draft. The step plan in SKILL.md comes from that list. The run was first reported as compressed once; the agent later corrected that to no compression confirmed, with a context that grew from about 120,000 tokens of standing instructions to about 235,000.
- Second scout run: 20 editor steps, 4.16M tokens re-read (down from 5.34M), but 84,927 written (up from about 67,000) because the step plan told the editor to write the whole draft twice. Written tokens cost far more than re-read ones, so the two roughly cancelled. Fixes: corrections by targeted edits, wait for scouts in one step, aim under the word limits. Every related link must now be marked opened or not opened.
- The owner could not tell why a lead item titled "Docker Sandboxes release notes" had been chosen. Three causes: the published title said nothing, the editor had picked release notes over the researchers' write-up, and the summary led with jargon. Hence the `headline` field, the "page that explains the story" rule and plain language first.
- The owner found the fields confusing as a reader. What a reader wants: what the news is, when, a link, why it matters. Fields are now split into those readers see (plain language, no process words) and those kept for the record. `takeaway` is null unless there is a real step to take; `process_note` holds provenance remarks that used to sit in `caveat`.

## What the editor test showed (9 December 2026)

- Four Haiku scouts and an Opus editor were run as helpers on the same week. The editor started from the notes: 9 steps, 30 items, 10 in the digest, 242 claims checked, 14 fixed. A real run adds the steps that start and wait for scouts. The script failed once (two long summaries, a related link repeating the item's own address).
- The headlines, the "try it" takeaways and the reader's caveats came out as intended.
- The editor's list of unclear points led to these additions: unlocking refused pages takes two steps; picks a scout did not get to may be opened, five at most; no second search for a page a scout already searched for twice; fields may wait for stage E; facts read on the item's own page in stage D may be added; separate findings are separate items; commentary on an old original is not news; `title` is the page's heading; a tracker's date never dates an item; small-module and thin-post ranking wording.
- Scouts called a repository-listing tool three times and a research tool three times; all were refused. The brief no longer mentions repositories and names those tools as off limits. Untested. The surer fix is on the owner's side: run the gather in a chat with unneeded connectors switched off.

## Register format 2 and the merge tool (9 December 2026)

- A review of the register as input for other agents found: no stated order, unused fields sometimes null and sometimes absent, nothing in the file describing the format, source names that vary between runs, topic counts that overlap, and one story getting two ids when runs chose different pages.
- `scripts/register_format.py` now defines the format once. `finalize.py` writes every field for every item, adds `source_domain` and `rank`, sorts by rank, embeds a `format` block, rejects unknown fields and markup in reader text, and treats an arXiv abstract page and its PDF as one page. Changing the format means changing `register_format.py`, bumping `FORMAT_VERSION`, and running `scripts/test_scripts.py`.
- `scripts/merge_register.py` implements the merge rules in `references/merge-note.md`. Tried on three real runs of one week; not yet on consecutive weeks.
- Not done: related links still carry no label saying what each one is. That needs the editor to write one, which costs editor effort on every run.
