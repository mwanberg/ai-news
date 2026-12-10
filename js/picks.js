// The Top picks tab.

import { ACTIONS, ACTION_ORDER } from './config.js';
import { el, countWord } from './util.js';
import { story } from './components.js';

function tally(items) {
  const counts = {};
  for (const item of items) counts[item.action] = (counts[item.action] || 0) + 1;
  const parts = ACTION_ORDER.filter((action) => counts[action])
    .map((action) => el('span', { class: 'nowrap' }, `${counts[action]} ${ACTIONS[action].tally}`));
  return el('p', { class: 'section-note' }, parts.flatMap((part, i) => (i ? [', ', part] : [part])));
}

function section(id, title, items, ctx, note) {
  return el('section', { class: 'section', 'aria-labelledby': id },
    el('div', { class: 'section-head' }, el('h2', { id }, title), note),
    items.map((item) => story(item, ctx)));
}

export function renderPicks(container, edition, ctx) {
  // In a past edition the "to act on now" summary would mislead, so it is left out.
  const note = ctx.past(edition.items[0]) ? null : tally(edition.top);
  const sections = [section('top-picks', 'The top ' + countWord(edition.top.length), edition.top, ctx, note)];
  if (edition.drupal.length) sections.push(section('drupal-picks', 'Also for Drupal sites', edition.drupal, ctx));
  container.replaceChildren(...sections);
}
