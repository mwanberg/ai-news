// The Top picks tab: the edition's top stories in rank order, numbered, the
// first set larger as the lead, then a way on to the whole edition. The
// heading is for screen readers; on screen the numbers and the tabs already
// say what the list is.

import { el, icon, countWord } from './util.js';
import { story } from './components.js';

/**
 * Draws the Top picks tab into container, replacing what was there.
 *
 * @param {HTMLElement} container
 * @param {Object} edition - An edition from loadEdition().
 * @param {Object} ctx - The page context; its members are listed at the top of
 *   components.js.
 */
export function renderPicks(container, edition, ctx) {
  const picks = edition.items.filter((item) => item.pick);
  container.replaceChildren(el('section', { 'aria-labelledby': 'top-picks' },
    el('h2', { id: 'top-picks', class: 'visually-hidden' }, 'The top ' + countWord(picks.length)),
    picks.map((item, i) => story(item, ctx, { number: i + 1, lead: i === 0 })),
    el('p', { class: 'list-end list-end--picks' },
      el('a', { href: ctx.viewHref('all'), 'data-view': 'all' },
        // The arrow travels with the last word, so it never wraps alone.
        'Want to read everything in this ', el('span', { class: 'nowrap' }, 'edition?', icon('arrow-right'))))));
}
