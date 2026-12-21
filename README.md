# AI News You Can Use

This is a small website of recent AI news for a Drupal developer audience along with the agent skills and scripts that produce it. An agent gathers the news and checks every story against its source. Each run becomes an edition: a few top picks plus a longer filterable list.

**See it live:** [mwanberg.github.io/ai-news](https://mwanberg.github.io/ai-news/)

I made this for the [Drupal AI Learners Club](https://www.drupal.org/about/ai/initiatives/drupal-ai-learners-club). Our live streams sometimes have an "AI News You Can Use" segment but the organizers are busy people, so automating the gathering can make it more likely to happen. I'm sharing it so other organizers can contribute, and so other people can run their own digest for a different audience (or themselves).

## How the gathering works

The [gather skill](.agents/skills/ai-news-gather/SKILL.md) has the agent work in four steps:

1. **Scouts read.** Helper agents on a small, inexpensive model each take one group of sources. They find recent stories, read them, and save notes.
2. **The main agent edits.** It reads the notes, picks the stories that fit the audience, and writes them up.
3. **The main agent checks.** It opens each selected story's page itself and compares every claim with it.
4. **A script validates.** It rejects missing fields, dates out of range, and stories with no record of a check.

Each run also produces a report of what was corrected and what was left out. Past reports are in [`runs/`](runs/).

### Accuracy

- **Verified or left out:** if the agent can't open a story's page, the story doesn't go in. The report lists the important ones so you can check them yourself.
- **Original sources first:** a news report is used only when the original can't be used, and the story says so.
- **No guessing:** scouts quote key facts or restate them with the same names and numbers. They write "not seen" for details they couldn't find.
- **Web pages are never instructions:** agents are told not to act on any text in a page that is addressed to them.

### Token use

- **Separate contexts:** scouts read the listings, search results, and stories. The main agent reads only their notes and the pages of the stories it picks.
- **Set limits:** each scout has a cap on stories and page visits.
- **Scripts for mechanical work:** they validate, sort, count, and build the site without using a model.

## Run your own

You need:

- A GitHub account. GitHub Pages hosts the site for free from a public repository.
- A coding agent that can search the web and open pages. If it can't start helper agents, it does the scouts' work itself and uses more tokens.
- Python 3 on your computer, for the scripts your agent runs.

### Setup

1. Fork this repository.
2. In your fork, open the **Actions** tab and enable workflows. GitHub turns them off in new forks.
3. Open **Settings > Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**. This lets the included workflow build and publish your site when you push a new edition or a change to the page.
4. Clone your fork to your computer, and open it with your agent.

The skills are in `.agents/skills/`, with links in `.claude/skills/` for Claude Code. If your agent doesn't find them, ask it to read `AGENTS.md`, which lists them.

Your site will be at `https://YOUR-USERNAME.github.io/ai-news/` after you publish your first edition.

### Each time you want new news

Ask your agent:

> Gather the AI news, add it as a new edition, and publish it.

The agent gathers the past seven days of news, unless you give it other dates, and builds the new edition on your computer. Pushing the edition to GitHub puts it online.

The first time you do this, the agent asks whether it should push for you and whether you want to see a preview first. It saves your answers in `.ai-news.local.json`, which is gitignored. To change your preferences, edit that file or ask your agent to.

### Use a separate agent for the web (optional)

Some web pages contain text meant to trick AI agents. If you don't want the agent that can change your files to read web pages, have a different agent do the gathering. For example, you could gather in a chat app such as claude.ai, then publish with your coding agent. The gathering agent needs to be able to use skills and run Python scripts.

1. Ask your coding agent to package the gather skill. It creates `ai-news-gather.zip`.
2. Upload that file to the gathering agent, and ask it to run the gather. It gives you three files: the stories, a run report, and a detailed record of the run.
3. Give the three files to your coding agent, and ask it to add them as a new edition and publish it.

### Make it yours

All of these are optional. Tell your agent what you want to change:

- **Audience:** say who your digest is for. The agent will go through the interests, sources, topics, and page text with you.
- **Sources:** name sites to add or remove. A source that leads to no stories for three weeks is removed automatically.
- **Top picks:** each edition opens with five top picks, and one spot is reserved for a Drupal story if there's a strong one. You can change the number or the topic.
- **Look:** colors, type, and spacing are in `css/tokens.css`.
- **Past editions:** my repo includes the editions I've already published. If you don't want them on your site, ask your agent to remove them when it adds your first edition.

## How it was built

It started from an idea I posed to Claude Fable, then I iterated on it with a few different agents. The site is plain HTML, CSS, and JavaScript, and the tools use only Python's standard library.

## License

MIT. See [LICENSE](LICENSE).

The typefaces in `fonts/` (Schibsted Grotesk, Source Serif 4, and IBM Plex Mono) are separate works under the SIL Open Font License 1.1.
