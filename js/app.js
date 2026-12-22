// Entry point: the page state and its sync with the address bar, loading the
// right edition, and drawing the chosen view.

import { SETTINGS, ACTIONS, SORTS } from './config.js';
import { el, smoothly, glide, formatDate, formatRange, daysSince, moveFocus, announce, plural } from './util.js';
import { loadIndex, loadEdition, loadSearch } from './data.js';
import { renderPicks } from './picks.js';
import { renderEverything } from './everything.js';
import { renderEditionBar } from './editions.js';
import { themeSwitch } from './components.js';
import { titleEffectSwitch, drawTitle } from './title-effect.js';

const page = {
  editions: document.getElementById('editions'),
  tabs: document.getElementById('tabs'),
  notice: document.getElementById('notice'),
  view: document.getElementById('view'),
  status: document.getElementById('status'),
  colophon: document.getElementById('colophon'),
  issue: document.getElementById('issue'),
  day: document.getElementById('day'),
};

let index = null;      // { editions, searchYears }
let edition = null;    // the loaded edition on show
let search = null;     // every story in every edition, once a reader has searched them all
let missing = null;    // an edition id from the address that does not exist
let everything = null; // the Everything tab's controls, while it is on show
let state = readState();
// Built once; the footer is redrawn around them.
const settings = el('div', { class: 'colophon-settings' }, titleEffectSwitch(), themeSwitch());

// ---------- State and address bar ----------

function readState() {
  const params = new URLSearchParams(window.location.search);
  const list = (name) => (params.get(name) || '').split(',').filter(Boolean);
  const sort = params.get('sort');
  return {
    edition: params.get('edition') || null, // null means the latest
    view: params.get('view') === 'all' ? 'all' : 'picks',
    scope: params.get('editions') === 'all' ? 'all' : 'edition',
    q: params.get('q') || '',
    topics: list('topic'),
    actions: list('action').filter((action) => ACTIONS[action]),
    picks: params.get('picks') === '1',
    newOnly: params.get('new') === '1',
    sort: SORTS[sort] ? sort : 'rank',
  };
}

function address(from = state) {
  const params = new URLSearchParams();
  if (from.edition) params.set('edition', from.edition);
  if (from.view === 'all') {
    params.set('view', 'all');
    if (from.scope === 'all') params.set('editions', 'all');
    if (from.q.trim()) params.set('q', from.q.trim());
    if (from.topics.length) params.set('topic', from.topics.join(','));
    if (from.actions.length) params.set('action', from.actions.join(','));
    if (from.picks) params.set('picks', '1');
    if (from.newOnly) params.set('new', '1');
    if (from.sort !== 'rank') params.set('sort', from.sort);
  }
  // Commas are safe in a query string, so shared addresses keep them readable.
  const query = params.toString().replace(/%2C/g, ',');
  return query ? '?' + query : window.location.pathname;
}

// Some previews do not allow the address to change; the page still works there.
function setAddress(method, hash = '') {
  try {
    window.history[method](null, '', address() + hash);
  } catch {
    /* The state stays in memory only. */
  }
}

const NO_FILTERS = { q: '', topics: [], actions: [], picks: false, newOnly: false, sort: 'rank' };
const entryFor = (id) => index.editions.find((entry) => entry.id === id) || null;
// An edition's number, oldest first, as children for el(): "No. 01" on
// screen, and the word "Number" in place of "No." for screen readers.
const issueNumber = (entry) => [
  el('span', { 'aria-hidden': 'true' }, 'No.'),
  el('span', { class: 'visually-hidden' }, 'Number'),
  ' ' + String(index.editions.length - index.editions.indexOf(entry)).padStart(2, '0'),
];
const editionParam = (id) => (id === index.editions[0].id ? null : id);

// ---------- Context for the components ----------

const ctx = {
  // A story is current only if it is in the latest edition and that edition is recent.
  past: (item) => {
    const latest = index.editions[0];
    return item.edition !== latest.id || daysSince(latest.range_end || latest.id) > SETTINGS.staleAfterDays;
  },
  storyHref: (ref) => address({ ...NO_FILTERS, edition: editionParam(ref.edition), view: 'all', scope: 'edition' }) + '#s-' + ref.id,
  viewHref: (view) => address({ ...state, view }),
  editionLabel: (id) => {
    const entry = entryFor(id);
    return formatDate((entry && entry.range_end) || id) || id;
  },
  editionNumber: (id) => {
    const entry = entryFor(id);
    return entry ? issueNumber(entry) : id;
  },
  full: async (item) => {
    const loaded = await loadEdition(entryFor(item.edition));
    const found = loaded.items.find((candidate) => candidate.id === item.id);
    if (!found) throw new Error('Story not found');
    return found;
  },
};

// ---------- Drawing ----------

// The note at the top of the main content about the edition on show, or null.
function notice(current) {
  const latest = index.editions[0];
  const prepared = formatDate(edition.run.generated) || formatDate(current.range_end);
  const bar = (...content) => el('p', { class: 'notice-bar' }, content);
  if (missing) {
    return bar('That edition could not be found, so this is the latest one.');
  }
  if (current !== latest) {
    return bar(`You are reading a past edition, prepared ${prepared}. Its advice reflects what was known then. `,
      el('a', { href: address({ ...state, edition: null }), 'data-edition': latest.id },
        'Go to the latest edition ', el('span', null, `(${formatDate(latest.range_end || latest.id, 'short')})`)));
  }
  if (daysSince(latest.range_end || latest.id) > SETTINGS.staleAfterDays) {
    return bar(`This is the latest edition, prepared ${prepared}. Check that its advice still applies before acting on it.`);
  }
  return null;
}

let drawnView = null; // the view on the page, so a change of view can be announced

function render() {
  const current = entryFor(edition.id);
  const run = edition.run;
  const total = edition.items.length;
  const all = state.view === 'all';

  const past = current !== index.editions[0] ? ' (past edition)' : '';
  document.title = [all && 'Everything', `Edition of ${ctx.editionLabel(current.id)}${past}`, 'AI News You Can Use']
    .filter(Boolean).join(' | ');

  page.issue.replaceChildren(...issueNumber(current));
  page.day.textContent = formatDate(current.range_end || current.id, 'weekday');

  renderEditionBar(page.editions, {
    editions: index.editions,
    current,
    hrefFor: (id) => address({ ...state, edition: editionParam(id) }),
  });
  page.notice.replaceChildren(...[notice(current)].filter(Boolean));

  for (const link of page.tabs.querySelectorAll('a[data-view]')) {
    link.href = ctx.viewHref(link.dataset.view);
    if (link.dataset.view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  // The number shows; its unit is for screen readers.
  page.tabs.querySelector('.count').replaceChildren(String(total),
    el('span', { class: 'visually-hidden' }, ' ' + plural(total, 'story', 'stories')));
  page.tabs.hidden = false;

  if (everything) everything.cleanup();
  everything = null;
  if (all) {
    const model = {
      edition,
      editions: index.editions,
      search,
      canSearchAll: index.editions.length > 1 && index.searchYears.length > 0,
      loadSearch: async () => { search = await loadSearch(index.searchYears); return search; },
    };
    everything = renderEverything(page.view, model, state, ctx, () => setAddress('replaceState'));
  } else {
    renderPicks(page.view, edition, ctx);
  }
  if (drawnView && drawnView !== state.view) {
    const picks = edition.items.filter((item) => item.pick).length;
    announce(all ? `Showing Everything, ${everything.resultCount()}` : `Showing Top picks, ${picks} ${plural(picks, 'story', 'stories')}`);
  }
  drawnView = state.view;

  const covering = formatRange(run.range_start, run.range_end);
  const prepared = formatDate(run.generated);
  page.colophon.replaceChildren(
    el('p', { class: 'colophon-facts' },
      covering && el('span', { class: 'colophon-line' }, `Edition covering ${covering}.`),
      el('span', { class: 'colophon-line' },
        (prepared ? `Prepared ${prepared} from ` : 'Prepared from ') + `${run.item_count || total} stories checked.`,
        el('a', { href: 'feed.xml' }, 'RSS feed'))),
    settings);
  page.colophon.hidden = false;
  // After the edition is drawn, so the effect's files do not compete with it for the connection.
  drawTitle();
}

// Focus stays where it was, so the message is announced as well as shown.
function fail(error) {
  console.error(error);
  const message = 'The edition could not be loaded. Check your connection and reload the page.';
  page.view.replaceChildren(el('p', { class: 'notice rule-top rule-light' }, message));
  announce(message);
}

// Load the edition and search index the state names, draw the view, and
// optionally open one story (and move focus to it, when a reader followed a
// link to it). Loads can finish out of order, so only the latest call draws.
// Resolves true when this call's drawing is still the one on the page.
let showing = 0;
let drawn = false;
async function show(storyId = null, { focusStory = false } = {}) {
  const ticket = ++showing;
  const wanted = state.edition ? entryFor(state.edition) : index.editions[0];
  missing = state.edition && !wanted ? state.edition : null;
  const entry = wanted || index.editions[0];
  if (missing) state.edition = null;

  try {
    // A link straight to an all-editions search needs the search index before
    // drawing; it loads alongside the edition, since neither depends on the other.
    const wantsSearch = state.view === 'all' && state.scope === 'all' && !search && index.searchYears.length;
    const [loaded, searched] = await Promise.all([
      edition && edition.id === entry.id ? edition : loadEdition(entry),
      wantsSearch ? loadSearch(index.searchYears) : null,
    ]);
    if (searched) search = searched;
    if (ticket !== showing) return false;
    edition = loaded;
  } catch (error) {
    if (ticket === showing) fail(error);
    return false;
  }
  // The first draw only replaces the loading note, so it appears at once;
  // later changes cross-fade, and the stories glide when the note above them
  // comes or goes. A story opened by its link is scrolled to instead, which
  // needs it in its final place.
  if (drawn) {
    await smoothly(() => {
      const before = page.view.offsetTop;
      render();
      if (!storyId) glide(page.view, page.view.offsetTop - before);
    });
  } else {
    render();
  }
  drawn = true;
  if (ticket !== showing) return false;
  if (storyId && everything) everything.reveal(storyId, { focus: focusStory });
  return true;
}

// Change the state, record it in the address, and draw it. A new view or
// edition starts at the top of the page, as a new page would; following a
// story link scrolls to that story instead. A redraw replaces the control the
// reader used when it sat in the edition bar or the view, so `refocus` names
// where focus goes next. A call that a newer one overtook leaves scroll and
// focus to the newer one.
async function navigate(patch, { storyId = null, refocus = null } = {}) {
  Object.assign(state, patch);
  setAddress('pushState', storyId ? '#s-' + storyId : '');
  if (!(await show(storyId, { focusStory: Boolean(storyId) }))) return;
  if (!storyId) window.scrollTo(0, 0);
  if (refocus) moveFocus(document.querySelector(refocus));
}

const storyInHash = () => (window.location.hash.startsWith('#s-') ? window.location.hash.slice(3) : null);

// ---------- Events ----------

// Where focus goes after a redraw: the edition chooser after a change made in
// the edition bar, the current tab after a view change made inside the view
// (the tabs themselves are never redrawn).
const EDITION_CONTROL = '.edition-button, .edition-line';
const CURRENT_TAB = '.tabs a[aria-current="page"]';

// Tabs, edition links and story links are real links, so they can be opened in
// a new tab or shared. A plain click is handled here without reloading the page.
document.addEventListener('click', (event) => {
  if (!index || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
  const link = event.target.closest('a[data-view], a[data-edition]');
  if (!link) return;
  event.preventDefault();

  if (link.dataset.view) {
    if (link.dataset.view !== state.view) {
      navigate({ view: link.dataset.view }, { refocus: page.view.contains(link) ? CURRENT_TAB : null });
    }
    return;
  }
  const target = editionParam(link.dataset.edition);
  if (link.dataset.story) {
    navigate({ ...NO_FILTERS, edition: target, view: 'all', scope: 'edition' }, { storyId: link.dataset.story });
  } else {
    navigate({ edition: target }, { refocus: EDITION_CONTROL });
  }
});

// A link within the page, such as the skip link, changes only the address's
// fragment. With no story named and the same state, the page stays as it is,
// open rows and all.
window.addEventListener('popstate', () => {
  const next = readState();
  const storyId = storyInHash();
  if (!storyId && address(next) === address(state)) return;
  state = next;
  if (index) show(storyId);
});

// ---------- Start ----------

async function start() {
  try {
    index = await loadIndex();
  } catch (error) {
    console.error(error);
    const message = 'The news could not be loaded. Check your connection and reload the page.';
    page.status.textContent = message;
    announce(message);
    return;
  }
  await show(state.view === 'all' ? storyInHash() : null);
}

start();
