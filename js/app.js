// Entry point: holds the page state, keeps it in step with the address bar,
// loads the right edition and decides what to draw.

import { SETTINGS, ACTIONS, SORTS } from './config.js';
import { el, smoothly, formatDate, formatRange, daysSince } from './util.js';
import { loadIndex, loadEdition, loadSearch } from './data.js';
import { renderPicks } from './picks.js';
import { renderEverything } from './everything.js';
import { renderEditionBar } from './editions.js';

const page = {
  editions: document.getElementById('editions'),
  tabs: document.getElementById('tabs'),
  view: document.getElementById('view'),
  status: document.getElementById('status'),
  colophon: document.getElementById('colophon'),
};

let index = null;      // { editions, searchYears }
let edition = null;    // the loaded edition on show
let search = null;     // every story in every edition, once a reader has searched them all
let missing = null;    // an edition id from the address that does not exist
let everything = null; // the Everything tab's controls, while it is on show
let state = readState();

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
  const query = params.toString().replace(/%2C/g, ',');
  return query ? '?' + query : window.location.pathname;
}

// Some previews do not allow the address to change; the page still works there.
function setAddress(method, hash = '') {
  try {
    window.history[method](null, '', address() + hash);
  } catch {
    /* state stays in memory */
  }
}

const NO_FILTERS = { q: '', topics: [], actions: [], picks: false, newOnly: false, sort: 'rank' };
const entryFor = (id) => index.editions.find((entry) => entry.id === id) || null;
const editionParam = (id) => (id === index.editions[0].id ? null : id);

// ---------- What the components need to know ----------

const ctx = {
  // A story is current only if it is in the latest edition and that edition is recent.
  past: (item) => {
    const latest = index.editions[0];
    return item.edition !== latest.id || daysSince(latest.range_end || latest.id) > SETTINGS.staleAfterDays;
  },
  storyHref: (ref) => address({ ...NO_FILTERS, edition: editionParam(ref.edition), view: 'all', scope: 'edition' }) + '#s-' + ref.id,
  editionLabel: (id) => {
    const entry = entryFor(id);
    return formatDate((entry && entry.range_end) || id) || id;
  },
  full: async (item) => {
    const loaded = await loadEdition(entryFor(item.edition));
    const found = loaded.items.find((candidate) => candidate.id === item.id);
    if (!found) throw new Error('Story not found');
    return found;
  },
};

// ---------- Drawing ----------

function notice(current) {
  const latest = index.editions[0];
  const prepared = formatDate(edition.run.generated) || formatDate(current.range_end);
  const bar = (...content) => el('p', { class: 'notice-bar' }, content);
  if (missing) {
    return bar('That edition could not be found, so this is the latest one.');
  }
  if (current !== latest) {
    return bar(`You are reading a past edition, prepared ${prepared}. Its advice reflects what was known then. `,
      el('a', { href: address({ ...state, edition: null }), 'data-edition': latest.id }, 'Go to the latest edition'));
  }
  if (daysSince(latest.range_end || latest.id) > SETTINGS.staleAfterDays) {
    return bar(`This is the latest edition, prepared ${prepared}. Check that its advice still applies before acting on it.`);
  }
  return null;
}

function render() {
  const current = entryFor(edition.id);
  const run = edition.run;
  const total = edition.items.length;
  const all = state.view === 'all';

  document.title = (all ? 'Everything | ' : '') + 'AI News You Can Use';

  renderEditionBar(page.editions, {
    editions: index.editions,
    current,
    hrefFor: (id) => address({ ...state, edition: editionParam(id) }),
    notice: notice(current),
  });

  for (const link of page.tabs.querySelectorAll('a[data-view]')) {
    link.href = address({ ...state, view: link.dataset.view });
    if (link.dataset.view === state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  page.tabs.querySelector('.count').textContent = total;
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

  const covering = formatRange(run.range_start, run.range_end);
  const prepared = formatDate(run.generated);
  page.colophon.replaceChildren(
    el('span', null, (covering ? `Edition covering ${covering}. ` : '') +
      (prepared ? `Prepared ${prepared} from ` : 'Prepared from ') + `${run.item_count || total} stories checked.`),
    el('a', { href: 'feed.xml' }, 'RSS feed'));
  page.colophon.hidden = false;
}

function fail(error) {
  console.error(error);
  page.view.replaceChildren(el('p', { class: 'notice' },
    'The edition could not be loaded. Check your connection and reload the page.'));
}

// Load whatever the state asks for, draw it, and optionally open one story.
async function show(storyId = null) {
  const wanted = state.edition ? entryFor(state.edition) : index.editions[0];
  missing = state.edition && !wanted ? state.edition : null;
  const entry = wanted || index.editions[0];
  if (missing) state.edition = null;

  try {
    if (!edition || edition.id !== entry.id) edition = await loadEdition(entry);
    // A link straight to an all-editions search needs the search index before drawing.
    if (state.view === 'all' && state.scope === 'all' && !search && index.searchYears.length) {
      search = await loadSearch(index.searchYears);
    }
  } catch (error) {
    fail(error);
    return;
  }
  await smoothly(render);
  if (storyId && everything) everything.reveal(storyId);
}

async function navigate(patch, { storyId = null } = {}) {
  Object.assign(state, patch);
  setAddress('pushState', storyId ? '#s-' + storyId : '');
  await show(storyId);
}

const storyInHash = () => (window.location.hash.startsWith('#s-') ? window.location.hash.slice(3) : null);

// ---------- Events ----------

// Tabs, edition links and story links are real links, so they can be opened in
// a new tab or shared. A plain click is handled here without reloading the page.
document.addEventListener('click', (event) => {
  if (!index || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
  const link = event.target.closest('a[data-view], a[data-edition]');
  if (!link) return;
  event.preventDefault();

  if (link.dataset.view) {
    if (link.dataset.view !== state.view) navigate({ view: link.dataset.view });
    return;
  }
  const target = editionParam(link.dataset.edition);
  if (link.dataset.story) {
    navigate({ ...NO_FILTERS, edition: target, view: 'all', scope: 'edition' }, { storyId: link.dataset.story });
  } else {
    navigate({ edition: target });
  }
});

window.addEventListener('popstate', () => {
  state = readState();
  if (index) show(storyInHash());
});

// ---------- Start ----------

async function start() {
  try {
    index = await loadIndex();
  } catch (error) {
    console.error(error);
    page.status.textContent = 'The news could not be loaded. Check your connection and reload the page.';
    return;
  }
  await show(state.view === 'all' ? storyInHash() : null);
}

start();
