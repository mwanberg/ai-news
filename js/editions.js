// The edition bar: which edition is showing, stepping to older and newer
// ones, and the full list grouped by year.
//
// An edition is named by its date, the last day it covers ("Edition of
// December 10, 2026"). Editions can overlap, so the days covered are shown as
// supporting detail, not as the name.

import { el, icon, formatDate, formatRange, plural } from './util.js';
import { sheet } from './components.js';

const name = (entry, style = 'long') => formatDate(entry.range_end || entry.id, style) || entry.id;

// A short description to recognize an edition by: the days covered, the story counts, and the top story.
function summary(entry) {
  const covers = formatRange(entry.range_start, entry.range_end, 'short');
  const fresh = Number.isInteger(entry.new_count) ? `, ${entry.new_count} new` : '';
  const count = entry.item_count ? `${entry.item_count} ${plural(entry.item_count, 'story', 'stories')}${fresh}. ` : '';
  return (covers ? `Covers ${covers}. ` : '') + count + (entry.lead_headline ? `Top story: ${entry.lead_headline}` : '');
}

/**
 * Draws the edition bar into container, replacing what was there. With a single
 * edition it is one line naming that edition.
 *
 * @param {HTMLElement} container
 * @param {Object} options
 * @param {Object[]} options.editions - Edition entries from loadIndex(), newest
 *   first.
 * @param {Object} options.current - The entry on show, matched to editions by
 *   its id.
 * @param {function(string): string} options.hrefFor - The address of an
 *   edition, given its id.
 */
export function renderEditionBar(container, { editions, current, hrefFor }) {
  if (editions.length < 2) {
    container.replaceChildren(el('p', { class: 'edition-line' }, `Edition of ${name(current)}`));
    return;
  }

  const latest = editions[0];
  const index = editions.findIndex((entry) => entry.id === current.id);
  const newer = index > 0 ? editions[index - 1] : undefined;
  const older = index >= 0 ? editions[index + 1] : undefined;

  // Older and newer editions, as an arrow with the edition's date beside it on
  // wider screens. With no older edition a dim arrow keeps the bar's shape, out
  // of the accessibility tree since it only holds the layout; with no newer one
  // the end of the bar is simply empty.
  const step = (entry, label, iconName, after) => {
    if (!entry) {
      return after ? null : el('span', { class: 'step step--none', 'aria-hidden': 'true' }, icon(iconName));
    }
    const words = el('span', { class: 'step-label' }, formatDate(entry.range_end || entry.id, 'longNoYear') || entry.id);
    return el('a', {
      class: 'step', href: hrefFor(entry.id), 'data-edition': entry.id, 'aria-label': `${label} edition, ${name(entry)}`,
    }, after ? [words, icon(iconName)] : [icon(iconName), words]);
  };

  // The full list, grouped by year. The year on show starts open.
  const years = new Map();
  for (const entry of editions) {
    const year = String(entry.id).slice(0, 4);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(entry);
  }
  const currentYear = String(current.id).slice(0, 4);
  const yearList = [...years].map(([year, entries]) => el('details', { class: 'year', open: year === currentYear },
    el('summary', null,
      el('span', { class: 'toggle-icon', 'aria-hidden': 'true' }),
      year,
      el('span', { class: 'year-count' }, `${entries.length} ${plural(entries.length, 'edition', 'editions')}`)),
    el('ul', null, entries.map((entry) => el('li', null,
      el('a', {
        class: 'edition-link', href: hrefFor(entry.id), 'data-edition': entry.id,
        'aria-current': entry.id === current.id ? 'true' : null,
      },
      el('span', { class: 'edition-name' }, name(entry), entry === latest && el('span', { class: 'flag' }, 'Latest')),
      el('span', { class: 'edition-lead' }, summary(entry))))))));

  const dialog = sheet('Editions', yearList);
  const open = el('button', { class: 'edition-button', type: 'button', 'aria-haspopup': 'dialog' },
    el('span', { class: 'edition-name' }, el('span', { class: 'edition-prefix' }, 'Edition of '), name(current)),
    current.id === latest.id && el('span', { class: 'flag' }, 'Latest'),
    icon('chevron-down'),
    el('span', { class: 'visually-hidden' }, ' (choose another edition)'));
  open.addEventListener('click', () => {
    dialog.showModal();
    const selected = dialog.querySelector('[aria-current="true"]');
    if (selected) selected.scrollIntoView({ block: 'center' });
  });

  container.replaceChildren(
    el('div', { class: 'edition-bar' },
      step(older, 'Older', 'arrow-left', false),
      open,
      step(newer, 'Newer', 'arrow-right', true)),
    dialog);
}
