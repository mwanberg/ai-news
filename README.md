# AI News You Can Use

This repo gathers recent AI news for one audience and checks every story against its source. It publishes the results as a small website on GitHub Pages. Each run becomes an edition: a few top picks, then a longer list of more stories. Every story describes what happened, why it matters, and whether you need to do anything.

I made this for the [Drupal AI Learners Club](https://www.drupal.org/about/ai/initiatives/drupal-ai-learners-club). Our live streams sometimes have an "AI News You Can Use" segment. The organizers are busy people, so automating the gathering makes it more likely to happen. I'm sharing it so other organizers can contribute, and so other people can run their own digest for a different audience.

## How to use it

### Requirements

- A GitHub account. GitHub Pages hosts the site for free from a public repository.
- A Claude account that can run skills with web search, such as claude.ai or Claude Code.
- Python 3 on the computer where you publish. Nothing else to install.

### Setup

1. Fork this repository.
2. In your fork, open Settings, then Pages, and under "Build and deployment" set Source to "GitHub Actions".

That's it if you want the same Drupal-focused digest. To change what topics it covers, see [Make it yours](#make-it-yours).

### Each time you want new news

In Claude Code, with this repository open, ask:

> Run the AI news gather and publish it.

The agent gathers and checks the news, publishes it as an edition, and gives you a local preview to look at. When it looks right, push to `main` (or let the agent push), and the site updates.

## Advanced usage

### Make it yours

- **What your readers care about:** `.claude/skills/ai-news-gather/interests.md` lists what to include and what to leave out. The current file is for Drupal developers; rewrite it for your audience.
- **Where to look:** `.claude/skills/ai-news-gather/searches.json` lists the sites and searches the gather starts from. Every entry has a note on why it earned its place. Ask your agent to help you test new ones.
- **Top picks:** the first view shows the top five stories, with one place kept for your audience's main topic. Both are set at the top of `tools/build_site.py` and you can ask your agent to adjust it. You can also ask for that place to be turned off for a single edition.
- **Start your own archive:** a fork starts with this site's editions in `digests/` and the corresponding run records in `runs/`. Delete both folders before your first run to start fresh.
- **Wording and look:** the site's title and description are in `index.html` and at the top of `tools/build_site.py`; labels and settings are in `js/config.js`; colors (light and dark), type, and spacing are in `css/tokens.css`.
- **Title effect:** readers can turn on a circuit-board effect for the title in the footer. It is off by default and loads nothing until someone turns it on. The component is `js/circuit-title.js` with the four `js/circuit-*.js` modules it imports, and its artwork is `img/circuit-tile.svg`; `js/title-effect.js` connects them to the page.

### One agent, or two

- **One agent:** Claude Code with web access, working in this repository, gathers and publishes in one session. This is the usage above.
- **Two agents:** if you'd rather keep your web-enabled agents separate from your coding agents, you can do the gather process on claude.ai, package the gather skill with `python3 tools/publish_run.py package` and upload `ai-news-gather.skill` to your claude.ai account's skills. Ask it to run the gather, and download the three files it produces. Then give them to the agent working in this repository and say "Publish this run."

Either way, the same script, `tools/publish_run.py`, turns the run into an edition, so the site comes out the same.

## What makes it different

- **Every story gets double-checked by the gathering agent.** The gathering agent opens each story's own page and checks claims against it before the story goes in. Stories it can't verify are left out or listed for you to check.
- **Written for busy readers.** Each story says what happened in plain words, why it matters, and the one thing to do about it, if there is one.
- **Careful with tokens.** Small, inexpensive helper agents do the heavy reading, and the main agent works through a fixed set of steps. When publishing, a script reads the data and the agent reads only its short summary. The files an agent reads on each run stay the same size, so each run costs about the same as the last.
- **Little upkeep.** No frameworks and no dependencies: the page is plain HTML, CSS, and JavaScript, and the tools use only Python's standard library. The publish tool keeps the source list current: it counts what each source produced and drops one that stops producing. One small GitHub workflow publishes the site, and only when the site changes.
- **Editions add up.** Stories that are new since the last edition are marked, a story that appeared before says so, and you can search every past edition. The RSS feed sends each story only once, in the edition where it was new.

## How it was built

It started from an idea I posed to Fable, then I iterated on it with a few different agents.

## License

MIT. See [LICENSE](LICENSE).

The typefaces in `fonts/` (Schibsted Grotesk, Source Serif 4 and IBM Plex Mono) are separate works under the SIL Open Font License 1.1. Each has its license file beside it.
