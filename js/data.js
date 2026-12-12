// Loading the edition list, editions, and the search index, plus the filter and sort rules.
// The build works out new stories, repeats, follow-ups, and top picks; this module only reads them.

import { SETTINGS, ACTIONS, topicLabel } from './config.js';
import { text } from './util.js';

const editionCache = new Map(); // edition id -> promise of the prepared edition
let searchLoad = null;          // promise of every story in every edition, once asked for

async function getJson(path) {
  // Revalidate each time: a new edition replaces editions.json at the same address.
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

// The list of editions, newest first, and the years the search index covers.
export async function loadIndex() {
  const list = await getJson(SETTINGS.editionsUrl);
  const editions = Array.isArray(list && list.editions) ? list.editions.filter((entry) => entry && entry.id && entry.file) : [];
  if (!editions.length) throw new Error('No editions are listed in ' + SETTINGS.editionsUrl);
  return { editions, searchYears: Array.isArray(list.search_years) ? list.search_years : [] };
}

export function loadEdition(entry) {
  if (!editionCache.has(entry.id)) {
    const loading = getJson(entry.file).then((data) => ({
      id: entry.id,
      run: data.run || {},
      newCount: Number.isInteger(entry.new_count) ? entry.new_count : null, // null when the build gives no new count; the "New" filter is then left out
      items: (data.items || []).map((raw, index) => normalize(raw, index, entry.id, false)),
    }));
    loading.catch(() => editionCache.delete(entry.id));
    editionCache.set(entry.id, loading);
  }
  return editionCache.get(entry.id);
}

// Every story once, at its newest appearance. Loaded only when a reader searches all editions.
export function loadSearch(years) {
  if (!searchLoad) {
    searchLoad = Promise.all(years.map((year) => getJson(`${SETTINGS.searchUrl}/${year}.json`)))
      .then((files) => files.flatMap((file) => file.items || []).map((raw, index) => normalize(raw, index, raw.edition, true)));
    searchLoad.catch(() => { searchLoad = null; });
  }
  return searchLoad;
}

function normalize(raw, index, edition, slim) {
  const id = text(raw.id) || `item-${index}`;
  const item = {
    id,
    edition,
    key: `${edition}:${id}`,
    slim, // true when only the search index's short record is loaded
    headline: text(raw.headline) || text(raw.title) || 'Untitled story',
    date: text(raw.date),
    url: raw.url,
    source: text(raw.source) || text(raw.source_domain) || 'the source',
    why: text(raw.why),
    summary: text(raw.summary),
    takeaway: text(raw.takeaway),
    caveat: text(raw.caveat),
    topics: Array.isArray(raw.topics) ? raw.topics.filter((topic) => typeof topic === 'string') : [],
    action: ACTIONS[raw.action] ? raw.action : 'know',
    priority: Number(raw.priority) || 3,
    rank: Number(raw.rank) || 9999,
    pick: raw.pick === true,
    isNew: raw.new === true,
    alsoIn: Array.isArray(raw.also_in) ? raw.also_in : [],
    followUps: Array.isArray(raw.follow_ups) ? raw.follow_ups : [],
  };
  item.haystack = [
    item.headline, item.why, item.summary, item.takeaway, item.source,
    ACTIONS[item.action].label, ...item.topics.map(topicLabel),
  ].join(' ').toLowerCase();
  return item;
}

// Within a filter group any choice may match; across groups all must match.
// `skip` leaves one group out, which is how each choice gets its live count.
export function filterItems(items, state, skip) {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) =>
    words.every((word) => item.haystack.includes(word)) &&
    (skip === 'topic' || !state.topics.length || item.topics.some((topic) => state.topics.includes(topic))) &&
    (skip === 'action' || !state.actions.length || state.actions.includes(item.action)) &&
    (skip === 'picks' || !state.picks || item.pick) &&
    (skip === 'new' || !state.newOnly || item.isNew));
}

const newestEdition = (a, b) => b.edition.localeCompare(a.edition);
const SORTERS = {
  rank: (a, b) => newestEdition(a, b) || a.rank - b.rank,
  newest: (a, b) => b.date.localeCompare(a.date) || newestEdition(a, b) || a.rank - b.rank,
};

export function sortItems(items, sort) {
  return [...items].sort(SORTERS[sort] || SORTERS.rank);
}
