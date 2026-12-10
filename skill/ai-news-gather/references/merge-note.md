# Merging a register run into the repo

This note is for whoever works in the digest's Git repository. The gathering agent never sees the repo; it hands over three files per run.

## What arrives

- `register-run-YYYY-MM-DD.json`: the items. The file describes itself: its `format` block lists every field, what each allowed value means, and the format version.
- `run-report-YYYY-MM-DD.md` and `run-details-YYYY-MM-DD.md`: records of the run. Not site content.

In the run file, text is plain text, no field is ever left out (an unused one is null, or `[]` for `related`), and items are in `rank` order.

## The merge rules

`scripts/merge_register.py` in the gathering skill implements these rules and has tests. Use it, or follow the same rules another way.

1. **Check before changing.** Validate the run file and the master first. If either has a problem, write nothing.
2. **Match on `id`.** A new id is added.
3. **The first version stands.** An item already in the master is not rewritten by a later run. A re-run words the same news differently, and published text should not churn. This also protects anything the owner edited by hand. Taking a newer version is a deliberate act (`--replace ID`).
4. **Related links only grow.** A later run's links are added; a link once marked opened stays opened.
5. **Report disagreement.** If a later run gives a different date, title, site or basis for the same id, keep the master's value and tell the owner.
6. **Possible duplicates go to the owner.** Different runs sometimes pick different pages for one story, which gives it two ids. A new item whose page an existing item lists as related, or which lists an existing item's page as related, is held and reported. The owner decides: the same story (`--same NEW=EXISTING`, recorded as an alias so it is never asked again) or two stories (`--distinct NEW`).
7. **The same input twice changes nothing.**
8. **Record where items came from.** `first_run` and `last_run` hold the end dates of the first and latest runs that carried the item. `rank` is the item's position within its first run.
9. **Replace the file in one step**, so a failure never leaves it half written.

Do not add items from any other source, and do not edit dates. The single `date` field is the verified publication date; the site works out ranges and recency from it.

## What the rules were tried on

Three real runs of the same week were merged in turn. Merging a run twice changed nothing. The three stories that had two ids were all held, and nothing else was. After the owner's decision was recorded for them, a later run carrying two of the same pages merged without asking again. All of this was one week's data; consecutive weeks have not been tried.

## Sources over time

`source_known` is false when an item came from a site not yet in the skill's fixed list. Counting items per `source_domain` and per `found_via` across the master shows which sources keep proving useful. The owner decides what is added to or removed from the fixed list.
