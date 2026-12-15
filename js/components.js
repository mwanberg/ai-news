// Shared components, used by the two tabs, the edition picker and the footer.
//
// Several take a `ctx` object supplied by app.js:
//   ctx.past(item)        true when the story's edition is no longer current
//   ctx.storyHref(ref)    address of a story's permanent link
//   ctx.viewHref(view)    address of a tab ('picks' or 'all'), keeping the edition, search and filters in use
//   ctx.editionLabel(id)  an edition's date, for display
//   ctx.editionNumber(id) an edition's number as the dateline shows it ("No. 01"), as children for el()
//   ctx.full(item)        loads a story's full record when only the short one is in memory

import { ACTIONS, actionLabel, topicLabel } from './config.js';
import { el, icon, uid, safeUrl, formatDate, announce, plural } from './util.js';

function tag(action, { past = false } = {}) {
  return el('span', { class: 'tag', 'data-action': action }, actionLabel(action, past));
}

// A story's date shows its year only when it differs from its edition's.
const sameYear = (item) => String(item.date).slice(0, 4) === String(item.edition).slice(0, 4);

function meta(parts) {
  return el('ul', { class: 'meta' }, parts.filter(Boolean).map((part) => el('li', null, part)));
}

// A story's topics by name, the main one first, as one meta item, so a meta
// line's dividers only fall between kinds of fact. Each comma is an element
// of its own, so site.css can drop the commas where it stacks the topics.
function topics(item) {
  if (!item.topics.length) return null;
  return el('span', { class: 'meta-topics' }, item.topics.map((topic, index) => el('span', null,
    topicLabel(topic), index < item.topics.length - 1 && el('span', { class: 'meta-comma' }, ', '))));
}

function dateNode(item, style) {
  const shown = formatDate(item.date, style);
  return shown ? el('time', { datetime: item.date }, shown) : null;
}

function point(label, body, quiet = false) {
  return el('p', { class: quiet ? 'point point--quiet' : 'point' }, label ? el('b', null, label + ' ') : null, body);
}

// ---------- Opening and closing ----------

// Each region whose content is not built yet, with the function that builds
// it. Printing shows every region open (site.css), so the regions on the page
// are built just before it prints. Keyed weakly, so regions a redraw removed
// are let go.
const unbuilt = new WeakMap();
window.addEventListener('beforeprint', () => {
  for (const node of document.querySelectorAll('.collapse')) unbuilt.get(node)?.();
});

// A region that opens and closes with a smooth height change. Its content is
// only built the first time it opens, or when the page prints. While closed
// it is hidden from keyboard and screen reader users as well as from view.
function collapse(content, { open = false } = {}) {
  const inner = el('div', { class: 'collapse-inner' });
  const node = el('div', { class: 'collapse', id: uid('region') }, inner);
  const build = () => {
    unbuilt.delete(node);
    inner.append(content());
  };
  unbuilt.set(node, build);
  const set = (next) => {
    if (next && unbuilt.has(node)) build();
    node.toggleAttribute('data-open', next);
  };
  set(open);
  return { node, id: node.id, set, isOpen: () => node.hasAttribute('data-open') };
}

// The "More details" toggle for a collapse region: its label, then a plus in
// a circle that turns into a minus. The label stays the same open or closed,
// so a screen reader announces the state once, from aria-expanded, and the
// sign shows it on screen. `titleId` names the story's headline, which describes
// the button, since every story has one with the same label.
function moreButton(region, titleId) {
  const button = el('button', {
    class: 'more-button', type: 'button', 'aria-expanded': 'false', 'aria-controls': region.id, 'aria-describedby': titleId,
  }, 'More details', el('span', { class: 'toggle-icon', 'aria-hidden': 'true' }));
  button.addEventListener('click', () => {
    const next = !region.isOpen();
    region.set(next);
    button.setAttribute('aria-expanded', String(next));
  });
  return button;
}

/**
 * A modal dialog: a sheet that slides up on phones, a centered panel on wide
 * screens. Its close button and a click outside it close it. It is returned
 * unattached; the caller adds it to the page and opens it with showModal().
 *
 * @param {string} title - The dialog's heading and accessible name.
 * @param {*} body - Content for the dialog's body, in any form el() takes as
 *   children.
 * @param {*} [footer] - Content for a footer below the body; none when falsy.
 * @returns {HTMLDialogElement}
 */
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

// A link out to the original story, in a new tab. The headline is hidden text
// in the link's name, so two stories from one source never share a link name;
// the visible words stay first.
function outLink(item, url, kind, words) {
  return el('a', { class: kind, href: url, target: '_blank', rel: 'noopener noreferrer' },
    words,
    icon('external'),
    el('span', { class: 'visually-hidden' }, `: ${item.headline} (opens in a new tab)`));
}

// The link out as the last thing in a story, so it reads as the next step
// after the details. With no usable address it names the source as plain
// text. Either way it is phrasing content, for a caller's paragraph to hold.
function sourceLink(item) {
  const url = safeUrl(item.url);
  if (!url) return el('span', { class: 'source-plain' }, el('b', null, 'Source. '), item.source);
  return outLink(item, url, 'source-link', 'Read it at ' + item.source);
}

// The source as a meta item: a link out, or its name alone with no usable address.
function metaSource(item) {
  const url = safeUrl(item.url);
  return url ? outLink(item, url, 'meta-source', item.source) : item.source;
}

function followUp(ref, ctx) {
  return el('p', { class: 'point' }, el('b', null, 'Update. '), 'A later story follows this up: ',
    el('a', { href: ctx.storyHref(ref), 'data-edition': ref.edition, 'data-story': ref.id }, ref.headline),
    ` (edition of ${ctx.editionLabel(ref.edition)}).`);
}

// Which earlier editions also carried the story, if any did.
function alsoIn(item, ctx) {
  if (item.alsoIn.length === 1) return ['Also in ', ctx.editionNumber(item.alsoIn[0])];
  if (item.alsoIn.length > 1) return `Also in ${item.alsoIn.length} earlier editions`;
  return null;
}

// "What to do", or the advice as it stood for a past edition. With no real
// step to take it is set quietly, so it never looks like an instruction.
function todo(item, past) {
  return el('p', { class: item.takeaway ? 'todo' : 'todo todo--quiet' },
    el('b', null, (past ? 'Advice at the time.' : 'What to do.') + ' '),
    item.takeaway || ACTIONS[item.action].fallback);
}

// The story's longer summary and any caveat.
function details(item) {
  return [
    item.summary && point('The details.', item.summary),
    item.caveat && point('Keep in mind.', item.caveat),
  ].filter(Boolean);
}

// A story in full, as an opened row on the Everything tab shows it, in the
// same parts and order as a Top picks story with its details open: why it
// matters, the details, any follow-up, what to do, and the source link.
function facts(item, ctx) {
  return el('div', { class: 'facts' },
    el('div', { class: 'facts-main' },
      item.why ? el('p', { class: 'point' }, item.why) : null,
      details(item),
      item.followUps.map((ref) => followUp(ref, ctx))),
    todo(item, ctx.past(item)),
    el('p', { class: 'facts-source' }, sourceLink(item)));
}

// Why it matters, ending with the "More details" toggle. From 46rem the
// paragraph's last word travels with the toggle, so the toggle never sits on a
// line alone; on phones site.css gives the toggle a line of its own.
function whyWithToggle(why, button) {
  if (!why) return el('p', { class: 'story-why' }, button);
  if (!button) return el('p', { class: 'story-why' }, why);
  const head = why.replace(/\S+\s*$/, '');
  const tail = why.slice(head.length).trim();
  return el('p', { class: 'story-why' }, head, el('span', { class: 'nowrap' }, tail, ' ', button));
}

/**
 * A full story, as shown on the Top picks tab. The headline comes first in the
 * source, so a reader moving by heading reaches it before the rail's label and
 * meta; site.css places each part by grid area.
 *
 * @param {Object} item - A story from loadEdition().
 * @param {Object} ctx - The page context described at the top of this file.
 * @param {Object} [options]
 * @param {?number} [options.number=null] - Its place in the list; no number
 *   shows when null.
 * @param {boolean} [options.lead=false] - Marks the first, larger story.
 * @returns {HTMLElement} An article element.
 */
export function story(item, ctx, { number = null, lead = false } = {}) {
  const past = ctx.past(item);
  const hidden = details(item);
  const titleId = uid('title');
  const region = hidden.length ? collapse(() => el('div', { class: 'details' }, hidden)) : null;
  const button = region && moreButton(region, titleId);

  return el('article', { class: 'story rule-bottom rule-light', 'data-action': item.action, 'data-lead': lead, 'data-past': past },
    el('h3', { class: 'story-title', id: titleId }, item.headline),
    el('div', { class: 'story-rail' },
      number && el('span', { class: 'story-number', 'aria-hidden': 'true' }, String(number)),
      el('div', { class: 'story-label' },
        tag(item.action, { past }),
        meta([
          topics(item),
          dateNode(item, sameYear(item) ? 'shortNoYear' : 'short'),
        ]))),
    el('div', { class: 'story-main' },
      (item.why || button) && whyWithToggle(item.why, button),
      region && region.node,
      item.followUps.map((ref) => followUp(ref, ctx))),
    todo(item, past),
    el('p', { class: 'story-source' }, sourceLink(item)));
}

const LOADING = 'Loading the details.';
const LOAD_FAILED = 'The details could not be loaded. Check your connection and try again.';

/**
 * A compact story that opens in place, as shown on the Everything tab. The
 * headline is the toggle button and the whole row head is its click target, so
 * a closed row has one action besides the source's link out. Above the headline
 * is the action label; below it, a meta line of topics, date and source. "Top
 * pick" and earlier editions are a second meta line that opens with the row.
 * Listing all editions, the first line also names the story's edition.
 *
 * A slim story's details load when it first opens. The loading and failure
 * notes are announced too, while the row is open; printing also builds closed
 * rows, and those stay silent.
 *
 * @param {Object} item - A story from loadEdition() or loadSearch().
 * @param {Object} ctx - The page context described at the top of this file.
 * @param {Object} [options]
 * @param {boolean} [options.open=false] - Whether the row starts open.
 * @param {boolean} [options.allEditions=false] - Whether the list spans all
 *   editions, so the row names its edition.
 * @returns {{node: HTMLLIElement, setOpen: function(boolean): void}} The row,
 *   and a way to open or close it.
 */
export function row(item, ctx, { open = false, allEditions = false } = {}) {
  const past = ctx.past(item);
  let loading = false;
  const region = collapse(() => {
    const body = el('div', { class: 'row-body' });
    if (!item.slim) {
      body.append(facts(item, ctx));
    } else {
      loading = true;
      body.append(point(null, LOADING, true));
      ctx.full(item).then(
        (full) => body.replaceChildren(facts(full, ctx)),
        () => {
          body.replaceChildren(point(null, LOAD_FAILED, true));
          if (region.isOpen()) announce(LOAD_FAILED);
        }).finally(() => { loading = false; });
    }
    return body;
  }, { open });

  const extra = [item.pick && 'Top pick', alsoIn(item, ctx)].filter(Boolean);
  const more = extra.length ? collapse(() => meta(extra), { open }) : null;
  const controls = more ? `${more.id} ${region.id}` : region.id;

  const toggle = el('button', { class: 'row-toggle', type: 'button', 'aria-expanded': String(open), 'aria-controls': controls }, item.headline);
  const node = el('li', { class: 'row rule-top rule-light', id: `s-${item.id}`, 'data-action': item.action, 'data-past': past, 'data-open': open },
    el('div', { class: 'row-head' },
      el('h3', { class: 'row-title' }, toggle),
      el('span', { class: 'toggle-icon', 'aria-hidden': 'true' }),
      // The action, drawn above the headline by site.css.
      el('p', { class: 'row-kicker' }, tag(item.action, { past })),
      meta([
        topics(item),
        dateNode(item, sameYear(item) ? 'shortNoYear' : 'short'),
        metaSource(item),
        allEditions && ['In ', ctx.editionNumber(item.edition)],
      ]),
      more && more.node),
    region.node);

  const setOpen = (next) => {
    region.set(next);
    more?.set(next);
    node.toggleAttribute('data-open', next);
    toggle.setAttribute('aria-expanded', String(next));
    // A load from memory settles before this timer fires, so only a real wait is announced.
    if (next && loading) window.setTimeout(() => { if (loading && region.isOpen()) announce(LOADING); });
  };
  toggle.addEventListener('click', () => setOpen(!region.isOpen()));
  return { node, setOpen };
}

/**
 * A real checkbox or radio button drawn as a full-width row, with an optional
 * live count.
 *
 * @param {string} label
 * @param {Object} [options]
 * @param {string} [options.type=checkbox] - 'checkbox' or 'radio'.
 * @param {?string} [options.name=null] - The input's name, shared by the radio
 *   buttons of one set.
 * @param {?string} [options.value=null] - The input's value.
 * @param {boolean} [options.checked=false]
 * @param {boolean} [options.count=true] - Whether a live count shows.
 * @returns {{node: HTMLLabelElement, input: HTMLInputElement, setCount: (null|function(number): void)}}
 *   `setCount(n)` writes the count, with its unit as hidden text so the choice
 *   is named "Security 10 stories"; it is null without a count.
 */
export function choice(label, { type = 'checkbox', name = null, value = null, checked = false, count = true } = {}) {
  const input = el('input', { type, name, value, checked });
  const counter = count ? el('span', { class: 'choice-count' }) : null;
  const node = el('label', { class: 'choice' }, input,
    el('span', { class: 'choice-face' },
      el('span', { class: 'choice-box', 'aria-hidden': 'true' }),
      el('span', { class: 'choice-text' }, el('span', { class: 'choice-label' }, label), counter)));
  const setCount = counter && ((n) => counter.replaceChildren(String(n),
    el('span', { class: 'visually-hidden' }, ' ' + plural(n, 'story', 'stories'))));
  return { node, input, setCount };
}

/**
 * A named group of choices: its label, then the list the choices go in.
 *
 * @param {string} label - Names the group.
 * @returns {{node: HTMLElement, list: HTMLElement}} The group, and the list to
 *   append each choice's node to.
 */
export function choiceGroup(label) {
  const labelId = uid('label');
  const list = el('div', { class: 'choices' });
  const node = el('div', { class: 'filter-group', role: 'group', 'aria-labelledby': labelId },
    el('span', { class: 'filter-label', id: labelId }, label), list);
  return { node, list };
}

// ---------- Footer settings ----------

/**
 * One setting with a few choices: a named group of radio buttons drawn as one
 * segmented control, with a pill under the current choice that flows to the
 * next one. The pill's edges are set here, from the chosen label's box, and the
 * transitions in site.css move them, leading edge first.
 *
 * @param {string} legend - Names the group.
 * @param {Array.<Array.<string>>} choices - [value, label] pairs; at least one.
 * @param {string} chosen - The value checked at first. A value that is not one
 *   of the choices checks the first, so one choice is always checked.
 * @param {function(string): void} onChange - Gets the value the reader chose.
 * @returns {HTMLFieldSetElement}
 */
export function segmented(legend, choices, chosen, onChange) {
  const name = uid('setting');
  let current = Math.max(0, choices.findIndex(([value]) => value === chosen));
  const thumb = el('span', { class: 'segmented-thumb', 'aria-hidden': 'true' });
  const track = el('div', { class: 'segmented-options' }, thumb);

  const place = () => {
    const label = track.querySelector('input:checked').parentElement;
    track.style.setProperty('--thumb-left', `${label.offsetLeft}px`);
    track.style.setProperty('--thumb-right', `${track.clientWidth - label.offsetLeft - label.offsetWidth}px`);
  };

  choices.forEach(([value, label], index) => {
    const input = el('input', { type: 'radio', name, value, checked: index === current });
    input.addEventListener('change', () => {
      if (!input.checked) return;
      track.dataset.direction = index > current ? 'right' : 'left';
      current = index;
      place();
      onChange(value);
    });
    track.append(el('label', { class: 'segmented-option' }, input, el('span', null, label)));
  });

  // Placed without motion whenever the control is laid out (first shown, or
  // its text reflows), and moves smoothly from then on.
  new ResizeObserver(() => {
    track.removeAttribute('data-ready');
    place();
    requestAnimationFrame(() => track.setAttribute('data-ready', ''));
  }).observe(track);

  return el('fieldset', { class: 'segmented' }, el('legend', null, legend), track);
}

const THEMES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']];

// A duration token ("420ms", "0s") in milliseconds.
function tokenMs(name) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000) || 0;
}

// Light, dark, or the device's own setting. A chosen theme is saved and put
// on the root as data-theme, and tokens.css sets color-scheme from it;
// "Auto" clears both. While it changes, data-theme-changing lets every color
// on the page morph (site.css) for as long as the switch's pill travels. The
// storage key and values are also written in head.js, which reads them
// before the page paints.
let changing = 0;
function setTheme(theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme-changing', '');
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  window.clearTimeout(changing);
  changing = window.setTimeout(() => root.removeAttribute('data-theme-changing'),
    tokenMs('--motion-liquid') + tokenMs('--motion-liquid-lag'));
  try {
    if (theme === 'auto') localStorage.removeItem('theme');
    else localStorage.setItem('theme', theme);
  } catch {
    /* Storage is blocked here: the choice lasts until the page closes. */
  }
}

/**
 * The footer's theme setting: Auto, Light or Dark, starting from the theme on
 * the root.
 *
 * @returns {HTMLFieldSetElement}
 */
export function themeSwitch() {
  return segmented('Theme', THEMES, document.documentElement.dataset.theme || 'auto', setTheme);
}
