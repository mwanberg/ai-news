// The edition bar: which edition is showing, stepping to older and newer
// ones, and the full list grouped by year.
//
// An edition is named by its date, the last day it covers ("Edition of
// 10 December 2026"). Editions can overlap, so the days covered are shown as
// supporting detail, not as the name.

import { el, icon, formatDate, formatRange, plural } from './util.js';
import { newIn } from './data.js';
import { sheet } from './components.js';

const name = (entry, style = 'long') => formatDate(entry.range_end || entry.id, style) || entry.id;

// One or two lines that help people recognise an edition by what was in it.
function summary(entry) {
  const covers = formatRange(entry.range_start, entry.range_end, 'short');
  const fresh = newIn(entry.id);
  const count = entry.item_count
    ? `${entry.item_count} ${plural(entry.item_count, 'story', 'stories')}${fresh === null ? '' : `, ${fresh} new`}. `
    : '';
  const lead = Array.isArray(entry.lead_headlines) && entry.lead_headlines[0];
  return (covers ? `Covers ${covers}. ` : '') + count + (lead ? `Top story: ${lead}` : '');
}

// editions: newest first. current: the entry on show. hrefFor(id): its address.
// notice: an optional message to show under the bar.
export function renderEditionBar(container, { editions, current, hrefFor, notice }) {
  if (editions.length < 2) {
    container.replaceChildren(...[
      el('p', { class: 'edition-line' }, `Edition of ${name(current)}`),
      notice,
    ].filter(Boolean));
    return;
  }

  const latest = editions[0];
  const index = editions.indexOf(current);
  const newer = editions[index - 1];
  const older = editions[index + 1];

  const step = (entry, label, iconName) => (entry
    ? el('a', {
      class: 'icon-button', href: hrefFor(entry.id), 'data-edition': entry.id,
      'aria-label': `${label} edition, ${name(entry)}`, title: `${label} edition`,
    }, icon(iconName))
    : el('span', { class: 'icon-button', 'aria-disabled': 'true', role: 'img', 'aria-label': `No ${label.toLowerCase()} edition` }, icon(iconName)));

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
        'aria-current': entry === current ? 'true' : null,
      },
      el('span', { class: 'edition-name' }, name(entry), entry === latest && el('span', { class: 'flag' }, 'Latest')),
      el('span', { class: 'edition-lead' }, summary(entry))))))));

  const dialog = sheet('Editions', yearList);
  const open = el('button', { class: 'button button--quiet edition-button', type: 'button', 'aria-haspopup': 'dialog' },
    el('span', { class: 'edition-name' }, `Edition of ${name(current)}`),
    current === latest && el('span', { class: 'flag' }, 'Latest'),
    icon('chevron-down'),
    el('span', { class: 'visually-hidden' }, ' (choose another edition)'));
  open.addEventListener('click', () => {
    dialog.showModal();
    const selected = dialog.querySelector('[aria-current="true"]');
    if (selected) selected.scrollIntoView({ block: 'center' });
  });

  container.replaceChildren(...[
    el('div', { class: 'edition-bar' },
      step(older, 'Older', 'chevron-left'),
      open,
      step(newer, 'Newer', 'chevron-right')),
    notice,
    dialog,
  ].filter(Boolean));
}
