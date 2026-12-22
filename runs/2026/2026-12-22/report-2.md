# Gather run 2026-12-22
Mode: weekly. Range: 2026-12-15 to 2026-12-22.

## Result
33 items: 10 in the digest (priority 1 and 2), 23 register only. By main topic: design-ux 1, dev-tools 5, drupal 9, models 13, privacy 2, security 3. New sources: 19. Priority 1: Claude paid plans get double usage until January 3, plus one reset; Drupal AI 1.6.0 adds decision answers and a rebuilt API Explorer; Drupal guide: manage a site from Claude Code or Codex through MCP.

## Run conditions
Blocks run: drupal, security, tools, models. Scouts: 4, each reported Claude Haiku 5.5; none restarted or replaced. The editor's context was not compressed. The editor ran as Claude Opus 5.6, which is also the subject of one item, so that item was kept out of priority 1.

## Sources
| source | status | in range | picked | items kept |
|---|---|---|---|---|
| drupal-ai-blog | proven | 2 | 2 | 2 |
| planet-drupal | proven | 65 | 11 | 9 |
| schneier | proven | 6 | 3 | 2 |
| portswigger | proven | 0 | 0 | 0 |
| thn-ai | proven | 13 | 2 | 2 |
| q-sandbox | proven | 1 | 1 | 0 |
| willison | proven | 29 | 6 | 2 |
| q-coding-agent | proven | 3 | 2 | 1 |
| tracker | proven | 19 | 15 | 12 |
| s-vendor | proven | 2 | 1 | 0 |
| s-register | proven | 0 | 0 | 0 |
| supplied (community topics) | - | - | - | 3 |

## Check
Claims checked: 250. Mismatches fixed: 34. Both are the editor's own counts.
- Claude Opus 5.6 and Sonnet 5.6: title differed from the visible heading; the page does not say the models are in Claude Code.
- MCP Server guide: the description of WebWash was not on the page.
- Drupal AI 1.6.0: missing that Decision needs a supporting provider.
- Structured operations: wording made the agent access certain, and tied his two apps to the approach; the page does neither.
- Muse Interests: described as an assistant; added where to turn it off and the ad start date.
- Muse Glimmer 1.5: the page does not say the INT4 version works with llama.cpp.
- Acquia: what was built was vague; the agent's part in the plan was overstated.
- This is not me: module description incomplete; both modules are pre-release.
- AI Empathy 1.7: the page does not call the author the maintainer.
- Dries Buytaert interview: the review-workload point was raised by the interviewer.
- EPSO: the page reports a vendor's talk, and gives no period for the figures.
- University of Edinburgh: the test with seven staff used no AI; headline, summary and ai_angle rewritten.
- Workspaces: title was the browser tab's; two claims were stronger than the article's.
- Freelock: added dissatisfaction with the local model and the hosted test.
- Mistral 5: open weights are linked for Flash only; license limits large companies.
- Gemini Helium: "cheaper to run" was not on the page.
- GPT-Ada: a claim about needing no modeling skills was not on the page.
- Sprites 2.0: feature list was missing.
- Cryptography preprint: presented as established; it is an unreviewed claim.
- Shredded documents: added that the technique is not new.
- Opensky: the 0.6.0 page does not say all audio stays on the computer.

## New sources
- acquia.com | Drupal company blog
- dev.meta.ai, research.meta.ai, muse.ai | Meta's announcements of its models and agent
- developer.nvidia.com, research.nvidia.com | NVIDIA model announcements
- dri.es | Dries Buytaert's blog
- fernandesjoshua.com | AI Empathy module release
- fly.io | Sprites 2.0
- github.com | LiteLLM advisory; Opensky release
- lostcarpark.com | Drupal advent calendar
- mistral.ai, primeintellect.ai, sakana.ai, thinkingmachines.ai | their own models and tools
- openai.com | model announcements and incident report
- support.claude.com | holiday usage offer
- webwash.net | Drupal tutorial
- workflows-of-ai.com | Drupal AI 1.6.0; AI disclosure

These are not recommendations to add the sites to the fixed list.

## Interest filter
find-out-anyway 8, minor-model 4, not-ai 66, not-news 6, restated-threat 4, routine-advisory 5, routine-release 6.

Kept but unsure:
- Labeling AI-made media in Drupal. Marcus Johansson, who blogs about AI and Drupal, argues that AI media hurts honest publishers and names two Drupal modules that record or show how media was made. It is partly an opinion piece and both modules are pre-release. Should it stay on file? Recommended: keep.
- Freelock's phone receptionist. A Drupal agency lists the open source parts behind its AI receptionist, but the post ends with a booking offer and says the local model is not good enough yet. Should it stay on file? Recommended: keep, as a self-hosting example.
- OpenAI's GPT-Ada, which builds editable 3D worlds. Only selected companies can use it. Should limited-access previews like this stay on file? Recommended: keep, because the community is interested in new capabilities.

The full skipped list is in the run-details file.

## Reported items
Item | where the original lives | why it was not used
- EU recruitment office handled 1,700 queries with Drupal AI search | EPSO or the speaker, Dropsolid AI's founder | no write-up linked on the page
- AI model pieces cross-cut shredded documents back together from a scan | a post on X by the user who ran the test | social media post
- University of Edinburgh finds editors lose trust in faulty style checks fast | Emma Horrell's own blog series on AI and UX | not linked in the scout's notes; not read
- Drupal Workspaces can stage AI agents' changes but is not a sandbox | drupal.org documentation for the Workspaces module | the page failed to open
- AI-designed attack on Bitcoin's cryptography published, but it is not practical | preprint on hexagonmath.org | server errors on every try

## Not made into items
- Gemini Titanium: approved partners only.
- Muse Realtime Voice: another voice model with no new capability shown for web work.
- llm-openai-via-codex 0.1a1: routine alpha release.
- Sharing our current approach to aligning Claude: nothing for the reader to use.
- AIBeat, a test kit for AI agents: no dated page of the maker's could be read.
- Takt and Switch Rooms: no dated page.
- Skydive's launch: 14 December, one day before the range; Opensky used instead.
- Codex usage reset of 19 December: already over, and traced only to a social media post.
- Hidden commands in AI tools: every search result was months old.
- Merged: Sakana Code (two blocks); Simon Willison's Datasette Agent post into Fly.io's Sprites 2.0.

## For you to check
- T3 Code 0.1.17 | https://github.com/pingdotgg/t3code/releases/tag/v0.1.17 | Dated 19 December in Flavio Copes's guide (https://flaviocopes.com/t3-code/). The guide says it adds voice notes, a beta mode that hides sensitive details while screen sharing, and moving more kinds of threads between machines. The official release page would not open.

## Problems
- PortSwigger: the copy was from 27 October, so this source gave nothing this week.
- hexagonmath.org: server errors on the cryptography preprints. Reports disagree on which AI model was used, so none is named.
- github.com: the T3 Code release page failed, its release list was an October copy, and AIBeat's commits page was rate-limited.
- Claude holiday offer: the page shows no absolute publication date. The item uses 21 December, the offer's stated start.
- Opensky 0.6.0: the page's date has no year or time zone. The repository's first release was 14 December.
- LiteLLM: only the 9.9-rated advisory was read; four related advisories were not opened.
- The security scout's tool record listed a scheduling tool outside its instructions. The account's scheduled-task list was empty afterwards, and why it was used is unknown.

## Suggestions, untested
- Untested: a standing search for holiday or limited-time usage offers in December.
- Untested: OpenAI's misalignment reports page as a source on how agents fail.
- Weak this run: the agent sandbox search and The Register search gave no items.
