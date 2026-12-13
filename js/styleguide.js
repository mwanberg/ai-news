// Draws the style guide with the site's own tokens and components. The token
// lists below are kept by hand.

import { ACTION_ORDER } from './config.js';
import { el, icon } from './util.js';
import { tag, story, row, choice, sheet, point, themeSwitch, sourceLink } from './components.js';
import { renderEditionBar } from './editions.js';

const COLORS = ['bg', 'surface', 'heading', 'text', 'muted', 'rule', 'border', 'control', 'brand', 'selection', 'act', 'on-act'];
// Each size in the faces and weights it is used with.
const TEXT_SIZES = [
  ['display', 'sans', 'heavy'], ['2xl', 'sans', 'bold'], ['xl', 'sans', 'bold'], ['lg', 'sans', 'bold'],
  ['base', 'serif', 'regular'], ['base', 'sans', 'semibold'], ['sm', 'sans', 'semibold'], ['sm', 'sans', 'regular'],
  ['xs', 'sans', 'bold'], ['xs', 'mono', 'regular'],
];
const SPACES = [1, 2, 3, 4, 5, 6];
const GAPS = [
  ['tight', '8 to 10px'], ['related', '16 to 20px'], ['part', '24 to 30px'],
  ['group', '32 to 40px'], ['block', '48 to 60px'], ['section', '64 to 80px'],
];

const SAMPLE = {
  id: 'sample', edition: 'sample', key: 'sample', slim: false, pick: true, action: 'try',
  headline: 'A sample headline shows how a story title sits on the page',
  date: '2026-12-01', url: 'https://example.com/', source: 'Example Source', topics: ['drupal'],
  why: 'This paragraph shows body text at its normal size, color, and line length.',
  summary: 'This is where the longer summary of a story appears once it is opened.',
  takeaway: 'This line shows a real action in full-strength text.', caveat: 'This line shows a caveat.',
  priority: 2, rank: 1, followUps: [], alsoIn: [],
};

// The style guide stands alone, so it supplies stand-ins for the ctx that app.js builds.
const ctx = {
  past: () => false,
  storyHref: () => '#',
  editionLabel: () => 'December 1, 2026',
  editionNumber: () => 'No. 01',
  full: async (item) => item,
};

// Two stand-in editions for the edition bar, the newer one on show.
const EDITIONS = [
  { id: '2026-12-08', range_start: '2026-12-01', range_end: '2026-12-08', item_count: 29, new_count: 16, lead_headline: 'A sample lead story' },
  { id: '2026-12-01', range_start: '2026-11-24', range_end: '2026-12-01', item_count: 30, lead_headline: 'An earlier lead story' },
];
// The bar as the page draws it: the edition bar, then the tabs.
const editionHost = el('div', { class: 'edition-host' });
renderEditionBar(editionHost, { editions: EDITIONS, current: EDITIONS[0], hrefFor: () => '#', notice: null });
const editionBar = el('div', { class: 'bar' }, editionHost,
  el('nav', { class: 'tabs', 'aria-label': 'Views (sample)' },
    el('a', { href: '#', 'aria-current': 'page' }, 'Top picks'),
    el('a', { href: '#' }, 'Everything ', el('span', { class: 'count' }, '29'))));

const styles = getComputedStyle(document.documentElement);
const value = (name) => styles.getPropertyValue(name).trim();

function block(title, ...content) {
  return el('section', { class: 'sg-block' }, el('h2', null, title), content);
}

function item(name, sample) {
  return el('div', { class: 'sg-item' }, el('code', { class: 'sg-name' }, name), sample);
}

const ticked = choice('Security', { checked: true });
ticked.count.textContent = '10';
const plain = choice('Drupal');
plain.count.textContent = '6';
const radioOn = choice('This edition', { type: 'radio', name: 'sg-scope', checked: true, count: false });
const radioOff = choice('All 6 editions', { type: 'radio', name: 'sg-scope', count: false });

const dialog = sheet('A sheet', point(null, 'Sheets hold the edition list and, on phones, the filters.'),
  el('button', { class: 'button button--primary button--wide', type: 'button' }, 'Show 12 stories'));
const openDialog = el('button', { class: 'button button--quiet', type: 'button' }, 'Open a sheet');
openDialog.addEventListener('click', () => dialog.showModal());

document.getElementById('guide').append(
  block('Color', el('div', { class: 'sg-list' }, COLORS.map((name) => {
    const swatch = el('div', { class: 'sg-swatch' });
    swatch.style.background = `var(--color-${name})`;
    return item(`--color-${name} ${value(`--color-${name}`)}`, swatch);
  }))),

  block('Type scale', el('div', { class: 'sg-list' }, TEXT_SIZES.map(([name, family, weight]) => {
    const sample = el('p', null, 'AI News You Can Use');
    sample.style.font = `var(--weight-${weight}) var(--text-${name}) / var(--leading-tight) var(--font-${family})`;
    if (name !== 'display') return item(`--text-${name} (${family} ${weight})`, sample);
    // The display size is a share of its container's width, as in the masthead.
    sample.style.letterSpacing = 'var(--tracking-display)';
    sample.style.whiteSpace = 'nowrap';
    return item(`--text-${name} (${family} ${weight})`, el('div', { style: 'container-type: inline-size' }, sample));
  }))),

  block('Spacing: gaps between things',
    el('p', { class: 'dek' }, 'Fluid: each bar grows with the window, from its phone size to its wide-screen size.'),
    el('div', { class: 'sg-list' }, GAPS.map(([name, sizes]) => {
      const bar = el('div', { class: 'sg-bar' });
      bar.style.width = `var(--gap-${name})`;
      return item(`--gap-${name} ${sizes}`, bar);
    }))),

  block('Spacing: steps inside a component', el('div', { class: 'sg-list' }, SPACES.map((step) => {
    const bar = el('div', { class: 'sg-bar' });
    bar.style.width = `var(--space-${step})`;
    return item(`--space-${step} ${value(`--space-${step}`)}`, bar);
  }))),

  block('Theme switch', themeSwitch()),

  block('Action tags', el('div', { class: 'sg-row' },
    ACTION_ORDER.map((action) => tag(action)), tag('act', { past: true }))),

  block('Buttons and links',
    el('div', { class: 'sg-row' },
      sourceLink(SAMPLE),
      el('button', { class: 'button button--quiet', type: 'button' }, icon('filter'), 'Filters'),
      el('button', { class: 'button button--primary', type: 'button' }, 'Show 12 stories'),
      el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Close' }, icon('close')),
      el('button', { class: 'button button--quiet button--small', type: 'button' }, 'Clear filters'),
      el('button', { class: 'chip', type: 'button' }, 'Security', icon('close')),
      el('span', { class: 'flag' }, 'Latest'),
      openDialog),
    dialog),

  block('Form controls',
    el('div', { class: 'search' }, icon('search'),
      el('input', { class: 'input', type: 'search', placeholder: 'Search this edition', 'aria-label': 'Search this edition' })),
    el('div', { class: 'sg-row', style: 'margin-top: var(--gap-tight)' },
      el('label', { class: 'field' }, 'Sort by', el('span', { class: 'select' },
        el('select', null, el('option', null, 'Importance'), el('option', null, 'Newest first')))),
      ticked.node, plain.node, radioOn.node, radioOff.node)),

  block('Notice', el('p', { class: 'notice-bar' }, 'You are reading a past edition. ', el('a', { href: '#' }, 'Go to the latest edition'))),

  block('Story', story({ ...SAMPLE, action: 'act' }, ctx, { number: 1, lead: true }), story(SAMPLE, ctx, { number: 2 })),

  block('Row', el('ul', { class: 'rows' }, row(SAMPLE, ctx).node)),

  block('Edition bar and tabs', editionBar),

  block('End of a list',
    el('p', { class: 'list-end list-end--rule' },
      el('a', { href: '#' }, 'Want to read everything in this ', el('span', { class: 'nowrap' }, 'edition?', icon('arrow-right')))),
    el('p', { class: 'list-end list-end--rule list-end--action' },
      el('span', { class: 'list-end-text' }, 'Looking for something older?'),
      el('button', { class: 'button button--quiet button--small', type: 'button' }, 'Search all 6 editions'))),

  block('No results', el('div', { class: 'empty' },
    el('p', null, 'No stories match.'),
    el('button', { class: 'button button--quiet button--small', type: 'button' }, 'Clear search and filters'))),
);
