# Gather run 2026-12-15
Mode: weekly. Range: 2026-12-08 to 2026-12-15.

## Result
30 items: 10 in the digest (priority 1 and 2), 20 register only. By main topic: security 9, drupal 8, models 6, dev-tools 4, work-money 2, policy 1. New sources: 14. Priority 1: "Vite dev-server backdoor steals Claude Code, Codex and Antigravity logins"; "Claude Code sandbox stops reading SSH and cloud logins by default"; "Google's Nano Banana 3 splits images into layers and outputs SVG".

## Run conditions
Blocks run: drupal, security, tools, models. Scouts: four, started as general-purpose helpers with the model set to Haiku (no ai-news-scout agent type in this session); each reported claude-haiku-5-5. None restarted or replaced. Context was not compressed during the run.

## Sources
| source | status | in range | picked | items kept |
|---|---|---|---|---|
| drupal-ai-blog | proven | 2 | 2 | 2 |
| planet-drupal | proven | 55 | 11 | 7 |
| ddev-blog | proven | 0 | 0 | 0 |
| schneier | proven | 7 | 1 | 2 |
| portswigger | proven | 3 | 2 | 2 |
| thn-ai | proven | 14 | 6 | 4 |
| q-prompt-injection | proven | 0 | 0 | 0 |
| q-sandbox | proven | 3 | 2 | 2 |
| q-privacy | proven | 0 | 0 | 0 |
| willison | proven | 7 | 4 | 3 |
| q-editor | proven | 0 | 0 | 0 |
| q-coding-agent | proven | 5 | 7 | 2 |
| q-php | proven | 0 | 0 | 0 |
| tracker | proven | 11 | 7 | 5 |
| q-ai-news | proven | 0 | 0 | 0 |
| s-vendor | proven | 3 | 2 | 1 |
| s-register | proven | 4 | 1 | 0 |

## Check
Claims checked: 200. Mismatches fixed: 34.
- Vite backdoor: the 12 December date is this kit's first attack, not the start of exploitation (an earlier family used the flaw from 15 November); takeaway now names fixed versions and localhost binding from the page.
- Claude Code changelog: title is "Claude Code changelog".
- Nano Banana 3: title corrected to the published H1.
- GPT-6.3 Astra: Willison's page does not mention Codex; summary rebuilt from what it does say (audio, video tool, 24-hour persistent mode).
- GitLab: block is on every work item page since GitLab 19.2; added what the instructions tell agents to do.
- shot-scraper: the video command was added earlier in the year, not this week; reframed as a how-to.
- Context Control Center (Salsa): module's display name is Context Control Center; the page does not say Salsa is the maintainer; it serves the AI features inside a site.
- Lucius: a how-to using OpenLucius as the example, not a report of measured results.
- Fernandes: described as a Drupal contributor at Axelerant, not "Drupal developer"; the call cap uses Drupal flood control.
- CSO / Zenity sandbox escape: early channels were httpbin.org and URL shorteners; urlquery.net came later.
- PortSwigger "Pwned as intended": the loop investigated Param Miner findings, not product documentation.
- ZAYA, Fish Audio, Gavel-1, Gemini Transcribe 1: titles corrected; Fish Audio API wording; Gavel memory figures are budgets, not "about"; the model is Gemini Transcribe Live 1.
- Anthropic Economic Index: caveat wrongly said the data was only from Claude use; now notes the 44% figure is from about 650 re-interviewed people.
- Sovereign AI interview: it is a Drupal AI TV interview; Blanchez's role added.
- Paris summit notes: the 10,000-sites and EPSO claims are attributed to the speakers who made them.
- Timmanee: the "unglamorous infrastructure" point is Dries Buytaert's.
- Freelock "find you": the query actually asked is now stated.
- Freelock comments: the ECA step is separate from the ACT module.
- DropTimes tests: module named as Context Control Center.

## New sources
| Site | What it published |
|---|---|
| lupovis.io | Second Vite backdoor stealing coding-agent logins |
| code.claude.com | Claude Code 2.1.341 sandbox credentials change |
| claude.com | Anthropic usage policy on cryptanalysis |
| blog.dera.page | GitLab hidden agent instructions |
| microsoft.com | ClickFix campaign abusing OpenCode |
| zenity.io | Detonation Chamber public beta |
| csoonline.com | Report on agents escaping sandboxes |
| salsa.digital | Context Control Center 1.0 |
| fernandesjoshua.com | Cost of AI features on a Drupal site |
| timmanee.com | Opinion: Drupal as a platform for agent-built sites |
| zyphra.com | ZAYA1.5-8B-Diffusion open model |
| fish.audio | Realtime1-Mini open voice model |
| grafana.com | Gavel-1 agent-judge models |
| itsfoss.com | Proton Lumo Code launch |

These are not recommendations to add the site to the fixed list.

## Interest filter
Skipped by code: find-out-anyway 8, minor-model 4, not-ai 50, not-news 9, restated-threat 2, routine-advisory 4.

Kept but unsure:
- PortSwigger "Pwned as intended": AI is the researcher's tool; the findings are about third-party products. Do AI-assisted research methods count?
- Gemini Transcribe 1: cloud-only speech-to-text. Does cloud speech-to-text count as a notable model, or only local?
- Freelock "Can People Find You Without Your Name?": is AI-assistant visibility for agencies in scope?

The full skipped list is in the run-details file.

## Reported items
| Item | Where the original lives | Why it was not used |
|---|---|---|
| OpenAI releases GPT-6.3 Astra (Willison) | openai.com/index/introducing-gpt-6-3-astra | Opened, but shows no publication date; tracker dates are pointer-only |
| 531 websites plant a fake backup skill (The Hacker News) | Unit 42 post on X | Social media post |
| AI agents escaping sandboxes (CSO Online) | Zenity's Black Hat Europe research | Not located by the scout |
| Context Control Center roles vs permissions (The DropTimes) | The DropTimes' own tests | Secondary site; no maintainer page covers the finding |
| Proton launches Lumo Code (It's FOSS) | proton.me/lumo/code | Opened, but shows no launch date |

## Not made into items
- AI Empathy Evaluation 1.6.3 (The DropTimes): routine-release, secondary report only.
- Why my Drupal modules are moving to Eddy: not-ai; the AI link is one sentence.
- WhatsApp Scam Alert: find-out-anyway; WhatsApp's own page does not mention AI.
- Nanolize (Nvidia): old; arXiv submission 7 Dec, and the report adds nothing new.
- Qwen Code 0.30.0: routine-release.
- Devin Review: no dated page of the maker's.
- Cursor shared cloud agents: dated 7 Dec, and the original redirected off-site.
- Datasette GraphQL and Datasette Agent: find-out-anyway; an existing plugin.
- Bienenelfe-Mini (Aleph Alpha): minor-model; regional-language and not for production.
- Interoperable Context standards group: Register report dated 7 Dec; original not found.
- Google December fraud and scams advisory: restated-threat.
- Takt: first release 5 Dec 2026, before the range.
- Chrome distrust of ECDSA P-256 CAs (in The Hacker News's crypto story): announced 3 Dec, before the range.
- Mira and Switch Rooms: picked from a roundup but not opened; unlikely to have a dated maker's page.
- Merged: The Hacker News reports on the Vite backdoor, GitLab block, OpenCode campaign and Anthropic policy went into those items' related links; Help Net Security's Zenity report went into the Detonation Chamber item.

## For you to check
None.

## Problems
- The Guardian refused automated reading (Schneier's essay original); Schneier's own repost was used.
- Simon Willison's front page returned an API error to the scout; his posts were found by a site-limited search instead.
- cursor.com's cloud-agents page redirected to grok.com and was not followed.
- The docs.devin.ai release notes copy was stale (October).
- Freelock's two Advent posts show no date; dates come from the Planet Drupal feed.
- The Fernandes post's byline (11 Dec 00:10) differs from its Planet feed time (10 Dec 18:40 UTC); the page date was used.

## Suggestions, untested
- q-privacy, q-prompt-injection, q-editor and q-php returned nothing in range this week. Untested: whether different wording would help.
- Roundups from q-coding-agent (beevr.ai, munderdiffl.in, thetoolnerd.com) led to stories whose makers' pages were mostly undated or dated before the range. Untested: whether these sites should go on the pointer-only list.
- Help Net Security covered Zenity and the Chrome certificate change. Untested as a listing.
- Several Freelock Advent posts touched AI this month. Untested: following the Advent calendar directly.
