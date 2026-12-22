# Interests

This file is the one place the owner's preferences live. Scouts apply it when picking entries. The editor applies it again when deciding what becomes an item. It is tuned after each run, so follow it as written and record what it made you skip.

Every item must be tied to AI in some way.

**The reader** is a Drupal developer who works in a code editor, a terminal, a local development environment, a coding agent and browser-testing tools, such as VS Code, DDEV, iTerm, Claude Code and Playwright. Those names are examples of the kind of tool, not a list. Other people in the group use other tools, and a tool nobody has heard of yet may be the most useful find of the week.

**Two tests decide most cases:**

1. *Would the reader find out anyway?* If using the tool, or following the usual Drupal and PHP channels, would tell them, the digest adds nothing.
2. *Does it give them something new to use or to think with?* Alarm without novelty is out. A new kind of attack, a new way to defend, a new tool or a technique shown working is in.

## Leave out

Each reason has a code. Use the code when you skip something.

- `not-ai`: nothing to do with AI.
- `rename-or-price`: renames, rebrands and price changes. A limited-time offer on a tool the reader uses is not one of these; see "Include".
- `routine-advisory`: Drupal and PHP security advisories and updates, including serious ones. They reach this reader through the security lists.
- `routine-release`: updates that are not significant, for any tool: point releases, weekly releases, changelogs and lists of small improvements. Only a significant update stays in: one whose main news is a new AI capability, or a change to what an agent may do or reach by default. For a major release that comes monthly or less often, such as VS Code's, open the release notes before deciding. Skip more frequent releases unless the listing itself shows something significant.
- `uncommon-target`: security stories about attacks on, or flaws in, uncommon tools and lesser-known organizations. This code is for security stories only. A new tool is never skipped for being little known.
- `restated-threat`: pieces whose message is that AI makes attacks faster, cheaper or more common. That covers threat reports, attack statistics, warnings from agencies, capability measurements and accounts of one more AI-assisted break-in.
- `not-news`: promotional pieces, webinars, listicles, comparisons written to sell something, weekly recaps and roundups, and academic surveys with no new technique. A checklist, technique or how-to that the reader can apply is not `not-news`; it belongs under "Include".
- `minor-model`: model releases that are not notable (see below).
- `find-out-anyway`: anything else that gives the reader nothing new to use or to think with. That includes opinion pieces and essays that restate an idea the reader already knows, such as "AI-built code still needs testing and upkeep". An opinion piece stays in only when it brings a new idea or first-hand evidence.

## Include

- A new kind or category of attack, or a new way of delivering a known one, especially against coding agents and developer tools.
- New tools, features, settings and techniques for protecting security or privacy.
- New tools, and new capabilities or integrations that change how the work is done, in any category of developer tooling: editors, terminals, local development environments, coding agents, testing and browser automation, code review and CI. A small or niche new tool or Drupal module counts, at priority 3. A tool or module that most of these readers could use is not niche; rank it on its merits.
- Ways to run a coding agent inside the environment the reader already works in: a DDEV container, a sandbox, or a remote machine or container reached over SSH. That covers an agent feature that opens this up and an add-on or setup that uses it.
- Agent skills and MCP servers made for Drupal modules, PHP tools or DDEV, which a reader can install in their coding agent. A small one counts, at priority 3.
- A serious security issue in a tool widely used by web developers, other than Drupal and PHP themselves.
- Techniques and how-to pieces from people describing what they built.
- Drupal AI developments. Posts on the Drupal AI Initiative blog count, recaps and interviews included; rank those that give a developer nothing to use or try, such as an event recap, priority 3.
- Notable models (see below).
- Design, accessibility, work, policy and neighboring-platform pieces that pass the two tests. The monthly blocks search for these; a weekly scout that meets one may pick it.
- A limited-time offer on an AI tool these readers use, such as extra usage on a coding agent's paid plan over the holidays, when the maker's own page gives the terms and the end date. Leave out an offer that will be over before the reader can use it.
- A new kind of event with consequences for web work, even when there is nothing to do yet. AI models finding weaknesses in widely used cryptography is one; the owner has ruled it in.

## Notable models

A model release is notable when it is one of these:

- a new main model or generation from a major lab
- an open-weights model a developer could run locally or self-host, for coding or for site features
- a model that adds a capability useful in web work, such as layered or SVG image output, browser control or local speech-to-text

Minor variants, regional-language models and benchmark-only announcements are `minor-model`. Narrow-domain models (medical, biology) are too, with one exception: an open-weights narrow-domain model that a developer could run locally or self-host, made for a sector many Drupal sites serve, such as health, government or higher education. Keep that one, at priority 3.

A notable model stays in even when it was widely announced. The first test above does not apply to it, because the item's value is the summary: what the model can do that its predecessor could not, how to get it (app, API, open weights and license), what it works with, and its limits. A launch price is a fact about access, not price news.

## When unsure

Include the entry and mark it unsure, with the reason. The editor keeps at most five unsure items in a run, at priority 3, and lists them in the report so the owner can rule on them.

A category with nothing that passes stays empty. Never keep a weak item to fill one.
