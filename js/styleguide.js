// Draws the style guide from the same tokens and components as the site,
// so it cannot drift out of date.

import { ACTION_ORDER } from './config.js';
import { el, icon } from './util.js';
import { tag, story, row, choice, disclosure, sheet, point } from './components.js';

const COLOURS = ['bg', 'surface', 'heading', 'text', 'muted', 'border', 'control', 'focus', 'act', 'try', 'know', 'watch'];
const TEXT_SIZES = ['display', 'xl', 'md', 'base', 'sm', 'xs', '2xs'];
const SERIF_SIZES = ['display', 'xl', 'md', 'base'];
const SPACES = [1, 2, 3, 4, 5, 6, 7, 8];

const SAMPLE = {
  id: 'sample', edition: 'sample', key: 'sample', slim: false, pick: true, action: 'try',
  headline: 'A sample headline shows how a story title sits on the page',
  date: '2026-12-01', url: 'https://example.com/', source: 'Example Source', topics: ['drupal'],
  why: 'This paragraph shows body text at its normal size, colour and line length.',
  summary: 'This is where the longer summary of a story appears once it is opened.',
  takeaway: 'This line shows a real action in full-strength text.', caveat: 'This line shows a caveat.',
  priority: 2, rank: 1, followUps: [], alsoIn: [],
};

// The style guide stands alone, so it supplies simple stand-ins for app.js.
const ctx = {
  past: () => false,
  storyHref: () => '#',
  editionLabel: () => '1 December 2026',
  full: async (item) => item,
};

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
  block('Colour', el('div', { class: 'sg-list' }, COLOURS.map((name) => {
    const swatch = el('div', { class: 'sg-swatch' });
    swatch.style.background = `var(--color-${name})`;
    return item(`--color-${name} ${value(`--color-${name}`)}`, swatch);
  }))),

  block('Type scale', el('div', { class: 'sg-list' }, TEXT_SIZES.map((name) => {
    const sample = el('p', null, 'AI News You Can Use');
    const family = SERIF_SIZES.includes(name) ? 'serif' : 'sans';
    sample.style.font = `var(--weight-bold) var(--text-${name}) / var(--leading-tight) var(--font-${family})`;
    return item(`--text-${name}`, sample);
  }))),

  block('Spacing scale', el('div', { class: 'sg-list' }, SPACES.map((step) => {
    const bar = el('div', { class: 'sg-bar' });
    bar.style.width = `var(--space-${step})`;
    return item(`--space-${step} ${value(`--space-${step}`)}`, bar);
  }))),

  block('Action tags', el('div', { class: 'sg-row' },
    ACTION_ORDER.map((action) => tag(action)), tag('act', { past: true }))),

  block('Buttons and links',
    el('div', { class: 'sg-row' },
      el('a', { class: 'button', href: '#' }, 'Read the full story at Example Source', icon('external')),
      el('button', { class: 'button button--quiet', type: 'button' }, icon('filter'), 'Filters'),
      el('button', { class: 'button button--primary', type: 'button' }, 'Show 12 stories'),
      el('button', { class: 'icon-button', type: 'button', 'aria-label': 'Older edition' }, icon('chevron-left')),
      el('button', { class: 'link-button', type: 'button' }, 'Clear filters'),
      el('button', { class: 'chip', type: 'button' }, 'Security', icon('close')),
      el('span', { class: 'flag' }, 'Latest'),
      openDialog),
    disclosure('More details', 'Hide details', () => el('div', { class: 'panel' }, point(null, 'Panel content opens and closes smoothly.'))),
    dialog),

  block('Form controls',
    el('div', { class: 'search' }, icon('search'),
      el('input', { class: 'input', type: 'search', placeholder: 'Search this edition', 'aria-label': 'Search this edition' })),
    el('div', { class: 'sg-row', style: 'margin-top: var(--space-3)' },
      el('label', { class: 'field' }, 'Sort by', el('span', { class: 'select' },
        el('select', null, el('option', null, 'Importance'), el('option', null, 'Newest first')))),
      ticked.node, plain.node, radioOn.node, radioOff.node)),

  block('Notice', el('p', { class: 'notice-bar' }, 'You are reading a past edition. ', el('a', { href: '#' }, 'Go to the latest edition'))),

  block('Story', story(SAMPLE, ctx)),

  block('Row', el('ul', { class: 'rows' }, row(SAMPLE, ctx).node)),
);
