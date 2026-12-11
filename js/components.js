// Shared components. Each one is built here once and reused by both tabs,
// the edition picker and the style guide.
//
// Several take a `ctx` object supplied by app.js:
//   ctx.past(item)        true when the story's edition is no longer current
//   ctx.storyHref(ref)    address of a story's permanent link
//   ctx.editionLabel(id)  an edition's date, for display
//   ctx.full(item)        loads a story's full record when only the short one is in memory

import { ACTIONS, actionLabel, topicLabel } from './config.js';
import { el, icon, uid, safeUrl, formatDate, plural } from './util.js';

export function tag(action, { past = false, tagName = 'span' } = {}) {
  return el(tagName, { class: 'tag', 'data-action': action }, actionLabel(action, past));
}

export function meta(parts) {
  return el('ul', { class: 'meta' }, parts.filter(Boolean).map((part) => el('li', null, part)));
}

function dateNode(item, style) {
  const shown = formatDate(item.date, style);
  return shown ? el('time', { datetime: item.date }, shown) : null;
}

export function point(label, body, quiet = false) {
  return el('p', { class: quiet ? 'point point--quiet' : 'point' }, label ? el('b', null, label + ' ') : null, body);
}

// ---------- Opening and closing ----------

// A region that opens and closes with a smooth height change. Its content is
// only built the first time it opens. While closed it is hidden from keyboard
// and screen reader users as well as from view.
export function collapse(content, { open = false } = {}) {
  const inner = el('div', { class: 'collapse-inner' });
  const node = el('div', { class: 'collapse', id: uid('region') }, inner);
  let filled = false;
  const set = (next) => {
    if (next && !filled) {
      inner.append(content());
      filled = true;
    }
    node.toggleAttribute('data-open', next);
  };
  set(open);
  return { node, id: node.id, set, isOpen: () => node.hasAttribute('data-open') };
}

export function disclosure(closedLabel, openLabel, content) {
  const region = collapse(content);
  const label = el('span', { class: 'disclosure-label' }, closedLabel);
  const button = el('button', { class: 'disclosure-button', type: 'button', 'aria-expanded': 'false', 'aria-controls': region.id },
    el('span', { class: 'toggle-icon', 'aria-hidden': 'true' }), label);
  button.addEventListener('click', () => {
    const next = !region.isOpen();
    region.set(next);
    button.setAttribute('aria-expanded', String(next));
    label.textContent = next ? openLabel : closedLabel;
  });
  return el('div', { class: 'disclosure' }, button, region.node);
}

// A modal dialog: a sheet that slides up on phones, a centered panel on wide screens.
export function sheet(title, body, footer) {
  const titleId = uid('sheet-title');
  const close = el('button', { class: 'icon-button icon-button--bare', type: 'button', 'aria-label': 'Close' }, icon('close'));
  const dialog = el('dialog', { class: 'sheet', 'aria-labelledby': titleId },
    el('div', { class: 'sheet-head' }, el('h2', { id: titleId }, title), close),
    el('div', { class: 'sheet-body' }, body),
    footer && el('div', { class: 'sheet-foot' }, footer));
  close.addEventListener('click', () => dialog.close());
  // A click on the dimmed area outside the sheet lands on the dialog itself.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

// ---------- Story parts ----------

function sourceLink(item) {
  const url = safeUrl(item.url);
  if (!url) return point('Source.', item.source, true);
  return el('a', { class: 'button', href: url, target: '_blank', rel: 'noopener noreferrer' },
    'Read the full story at ' + item.source,
    icon('external'),
    el('span', { class: 'visually-hidden' }, ' (opens in a new tab)'));
}

function copyLink(href) {
  const label = el('span', null, 'Copy link');
  const button = el('button', { class: 'link-button', type: 'button' }, icon('link'), label);
  let timer = 0;
  button.addEventListener('click', async () => {
    let address = href;
    try {
      address = new URL(href, window.location.href).href;
    } catch { /* keep the relative address */ }
    try {
      await navigator.clipboard.writeText(address);
      label.textContent = 'Link copied';
    } catch {
      // Copying is blocked here, so show the address for copying by hand.
      label.textContent = address;
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { label.textContent = 'Copy link'; }, 4000);
  });
  return button;
}

// Why it matters, what to do, the details, any follow-up and the source link.
// `expanded` shows the details in full instead of behind "More details".
export function facts(item, ctx, { expanded = false } = {}) {
  const past = ctx.past(item);
  const nodes = [];
  if (item.why) nodes.push(point('Why it matters.', item.why));
  nodes.push(point(past ? 'Advice at the time.' : 'What to do.', item.takeaway || ACTIONS[item.action].fallback, !item.takeaway));

  const details = [];
  if (item.summary) details.push(point(expanded ? 'The details.' : null, item.summary));
  if (item.caveat) details.push(point('Keep in mind.', item.caveat));
  if (details.length) {
    nodes.push(expanded ? details : disclosure('More details', 'Hide details', () => el('div', { class: 'panel' }, details)));
  }

  for (const ref of item.followUps) {
    nodes.push(el('p', { class: 'point' }, el('b', null, 'Update. '), 'A later story follows this up: ',
      el('a', { href: ctx.storyHref(ref), 'data-edition': ref.edition, 'data-story': ref.id }, ref.headline),
      ` (edition of ${ctx.editionLabel(ref.edition)}).`));
  }
  if (item.alsoIn.length) {
    nodes.push(point(null, `Also appeared in ${item.alsoIn.length} earlier ${plural(item.alsoIn.length, 'edition', 'editions')}.`, true));
  }

  nodes.push(el('div', { class: 'facts-actions' }, sourceLink(item), copyLink(ctx.storyHref(item))));
  return el('div', { class: 'facts' }, nodes);
}

// A full story, as shown on the Top picks tab.
export function story(item, ctx) {
  const published = dateNode(item, 'long');
  return el('article', { class: 'story', 'data-action': item.action },
    tag(item.action, { past: ctx.past(item), tagName: 'p' }),
    el('div', { class: 'story-body' },
      el('h3', { class: 'story-title' }, item.headline),
      meta([
        item.isNew && el('strong', null, 'New in this edition'),
        published && ['Published ', published],
        item.source,
        item.topics[0] && topicLabel(item.topics[0]),
      ]),
      facts(item, ctx)));
}

// A compact story that opens in place, as shown on the Everything tab.
// The headline is a button; the whole row head is its click target.
// `showNew` is off when listing all editions, where "new" has no single meaning.
export function row(item, ctx, { open = false, showEdition = false, showNew = true } = {}) {
  const region = collapse(() => {
    const body = el('div', { class: 'row-body' });
    if (!item.slim) {
      body.append(facts(item, ctx, { expanded: true }));
    } else {
      body.append(point(null, 'Loading the details.', true));
      ctx.full(item).then(
        (full) => body.replaceChildren(facts(full, ctx, { expanded: true })),
        () => body.replaceChildren(point(null, 'The details could not be loaded. Check your connection and try again.', true)));
    }
    return body;
  }, { open });

  const toggle = el('button', { class: 'row-toggle', type: 'button', 'aria-expanded': String(open), 'aria-controls': region.id }, item.headline);
  const node = el('li', { class: 'row', id: `s-${item.id}`, 'data-action': item.action, 'data-open': open },
    el('div', { class: 'row-head' },
      el('span', { class: 'row-rail' },
        tag(item.action, { past: ctx.past(item) }),
        showNew && item.isNew && el('span', { class: 'row-flag row-flag--new' }, 'New'),
        item.pick && el('span', { class: 'row-flag' }, 'Top pick')),
      el('span', { class: 'toggle-icon', 'aria-hidden': 'true' }),
      el('h3', { class: 'row-title' }, toggle),
      meta([
        item.topics[0] && topicLabel(item.topics[0]),
        item.source,
        dateNode(item, 'short'),
        showEdition && `Edition of ${ctx.editionLabel(item.edition)}`,
      ])),
    region.node);

  const setOpen = (next) => {
    region.set(next);
    node.toggleAttribute('data-open', next);
    toggle.setAttribute('aria-expanded', String(next));
  };
  toggle.addEventListener('click', () => setOpen(!region.isOpen()));
  return { node, setOpen };
}

// A checkbox or radio button drawn as a pill, with an optional live count.
export function choice(label, { type = 'checkbox', name = null, value = null, checked = false, count = true } = {}) {
  const input = el('input', { type, name, value, checked });
  const counter = count ? el('span', { class: 'choice-count' }) : null;
  const node = el('label', { class: 'choice' }, input,
    el('span', { class: 'choice-face' },
      el('span', { class: 'choice-box', 'aria-hidden': 'true' }),
      el('span', { class: 'choice-label' }, label),
      counter));
  return { node, input, count: counter };
}
