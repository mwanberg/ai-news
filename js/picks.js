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

export function renderPicks(container, edition, ctx) {
  const picks = edition.items.filter((item) => item.pick);
  // In a past edition the "to act on now" summary would mislead, so it is left out.
  const note = ctx.past(edition.items[0]) ? null : tally(picks);
  container.replaceChildren(el('section', { class: 'section', 'aria-labelledby': 'top-picks' },
    el('div', { class: 'section-head' }, el('h2', { id: 'top-picks' }, 'The top ' + countWord(picks.length)), note),
    picks.map((item) => story(item, ctx))));
}
