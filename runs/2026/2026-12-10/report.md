# Gather run 2026-12-10
Mode: weekly. Range: 2026-12-03 to 2026-12-10.

## Result
29 items: 10 in the digest (priority 1 and 2), 19 register only. By main topic: models 9, drupal 7, security 7, dev-tools 3, design-ux 1, policy 1, work-money 1. New sources: 12. Priority 1: "AI labs found weaknesses in widely used internet cryptography"; "531 websites plant instructions telling coding agents to push your repo elsewhere"; "Qwen 4 35B-A3B: open-weights model built for local setups".

## Run conditions
Blocks run: drupal, security, tools, models. Scouts: 4, all on Haiku (each reported claude-haiku-5-5); none restarted or replaced. Two scouts each made one call to a tool outside their allowed list (drupal: send_later; models: read_artifact). Both calls failed and nothing came of them. My context was not compressed during the run.

## Sources
| source | status | in range | picked | items kept |
|---|---|---|---|---|
| drupal-ai-blog | proven | 4 | 4 | 4 |
| planet-drupal | proven | ? (about 52) | 9 | 5 |
| ddev-blog | proven | 2 | 0 | 0 |
| schneier | proven | 9 | 3 | 0 |
| portswigger | proven | 1 | 0 | 0 |
| thn-ai | proven | 23 | 6 | 4 |
| q-prompt-injection | proven | 1 | 1 | 0 |
| q-sandbox | proven | 2 | 2 | 2 |
| q-privacy | proven | 0 | 0 | 0 |
| willison | proven | 29 | 7 | 3 |
| q-editor | proven | 1 | 0 | 0 |
| q-coding-agent | proven | 2 | 1 | 1 |
| q-php | proven | 1 | 1 | 0 |
| tracker | proven | 16 | 10 | 7 |
| q-ai-news | proven | 3 | 0 | 0 |
| s-vendor | proven | 3 | 3 | 2 |
| s-register | proven | 7 | 1 | 1 |

## Check
Claims checked: 212. Mismatches fixed: 6.
- Context Control Center 1.0: the takeaway named Drupal 10.5 and 11.2. The blog page says only "recent versions" of Drupal 10 and 11, so the version numbers came out.
- ClickFix / OpenCode (Microsoft): the campaign downloads OpenCode only if it is not already installed, and the lure uses a PowerShell command. The summary now says both.
- Cohere Transcribe 2: the page does not say the Arabic results are weaker, so that claim was removed.
- Drupal AI Summit Paris: "start with zero tokens" is Vijay Mani's advice, not Marcus Johansson's. The summary was corrected.
- Sovereign AI interview: the page does not say "recorded", so the wording was softened.
- Coding-agent RCT: the rise from 20% to 40% applies to untreated participants, not to everyone surveyed. The summary was corrected.

## New sources
| Site | What it published |
|---|---|
| huggingface.co | Qwen 4 35B-A3B launch post, as a partner of the Qwen team |
| microsoft.com | Microsoft Threat Intelligence: ClickFix campaign that abuses the OpenCode coding agent |
| robert.wittams.com | Earshot, a speech-to-text model running in the browser |
| samrose.me | Five ways to teach coding agents a design system |
| cohere.com | Transcribe 2 open-weight speech models |
| fernandesjoshua.com | Scoring Drupal AI output against a brand voice |
| redhat.com | Red Hat AI 3.6 press release |
| zenity.io | Detonation Chamber public beta |
| allenai.org | Molmo 3 |
| dev.meta.ai | Muse Ember 1.1 |
| krummholz.ai | Atlantic 27B / Lite 4B release notes |
| techcommunity.microsoft.com | MAI-Transcribe-2.5 |

These are not recommendations to add the site to the fixed list.

## Interest filter
The script's counts were affected by the models notes, whose skipped lines list their fields in a different order (see Problems). Corrected counts: not-ai 55, find-out-anyway 19, not-news 18, restated-threat 8, minor-model 6, routine-release 5, routine-advisory 3, uncommon-target 2. Editor drops (find-out-anyway 3, minor-model 1, routine-release 1, not-news 1) are listed under "Not made into items".

Kept but unsure:
- LLM UI Smells (Willison link post, priority 3): the gist itself has no date. Is a dated link post about an undated gist enough to carry an item?
- The Price of Software Failure (The Drop Times, priority 3): a secondary newsletter on EU liability law, and the directive's own text could not be checked. Is EU product-liability policy in scope?
- Muse Ember 1.1 (Meta, priority 3): a point update, not a new generation. Do x.1 updates of coding models count as notable?

The full skipped list is in the run-details file.

## Reported items
| Item | Where the original lives | Why it was not used |
|---|---|---|
| 531 websites plant instructions telling coding agents to push your repo elsewhere (The Hacker News) | Unit 42; only an X post is cited | The scout ran one search of unit42.paloaltonetworks.com and I ran one more. Neither found a write-up, and a social post cannot be an item |
| Fake MCP servers on GitHub install crypto-stealing malware (The Hacker News) | apiiro.com/blog/malicious-mcp-servers-miou | The address returned only Apiiro's landing page, and two site searches did not find the post |
| A checklist an agent can run to catch tell-tale AI-generated UI (Willison) | gist.github.com/birep/… (Taylor Finley) | The gist has no publication date |
| EU product liability rules now cover software and AI (The Drop Times) | Directive (EU) 2024/2853 on eur-lex | The eur-lex copy was stale (retrieved 11 Oct) and did not contain the relevant text |
| OpenAI, Microsoft, Nvidia and Notion form a group for agent standards (The Register) | interoperable-context.org/letter | Opened, and it confirms the claims, but it shows only a "last updated" date |

## Not made into items
- Schneier essay on AI cryptography (9 Dec), OpenAI's copy of the joint statement, and Willison's quote: merged into the cryptography statement item.
- Willison's Earshot post: merged into Wittams' own post. Willison's Cohere link: merged into the Cohere item. Salsa Digital post and the ai_context project page: merged into the Context Control Center item.
- Anthropic usage-policy change on cryptanalysis (claude.com, 8 Dec): find-out-anyway for this reader.
- AI Empathy leaderboard (fernandesjoshua.com): minor-model (benchmark only, graded by one AI judge).
- AI Empathy Evaluation 1.6.3 (TDT report): routine-release.
- Multi-surface prompt injection study: the arXiv original is stamped 2 Dec, before the range, and the Help Net report adds no news of its own.
- Alibaba Cloud CLI prompt-injecting agents: the PortSwigger original is dated 30 Nov, before the range. Alibaba's response, reported by THN, was judged not enough for an item.
- WhatsApp Scam Alert: WhatsApp's own page does not mention AI, and the feature is not relevant to developers.
- Dragos canary-token study and Apple personal knowledge graph (both via Schneier): the originals are dated 19 Nov and 28 Oct.
- Datasette Agent (Advent video): not-news. It is a video demo, and only the link post could be read.

## For you to check
- MiniMax M4: https://www.minimax.io/blog/m4. A possibly notable large model (2.74T parameters, open weights promised "within weeks"), but the page has no date; the only date comes from the pointer-only tracker (4 Dec).

## Problems
- The models scout wrote its skipped lines with the fields in a different order, so the script's skip-code table listed titles as codes. The counts above were corrected by hand from the notes.
- The Guardian original of Schneier's essay was refused (site blocked).
- The Planet Drupal feed shifted between copies, so its in-range count is approximate.
- The Freelock pages show no date; their dates come from the Planet Drupal listing.
- The first finalize run failed once because the unsigned Freelock opinion post had no author. It now carries the organization's name, and the second run passed.
- Tracker front page truncated at 100k characters; December list was complete in the part read.

## Suggestions, untested
- q-privacy returned nothing in range again. It may need different wording or extended mode (untested).
- Help Net Security led to both sandbox items through q-sandbox and might be worth a trial as a listing (untested).
- Scout instructions could state the field order for skipped lines explicitly, since one scout varied it (untested).
