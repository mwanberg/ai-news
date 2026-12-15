// Loading the edition list, editions, and the search index, plus the filter and sort rules.
// The build works out new stories, repeats, follow-ups, and top picks; this module only reads them.

import { SETTINGS, ACTIONS, topicLabel } from './config.js';
import { text } from './util.js';

const editionCache = new Map(); // edition id -> promise of the prepared edition
let searchLoad = null;          // { key, stories }: the years asked for, and the promise of every story in them

async function getJson(path) {
  // Revalidate each time: a new edition replaces editions.json at the same address.
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

/**
 * Loads the list of editions, newest first, and the years the search index
 * covers. Entries without an id or a file are dropped.
 *
 * @returns {Promise<{editions: Object[], searchYears: string[]}>} Rejects when
 *   the list cannot be fetched or read, or lists no editions.
 */
export async function loadIndex() {
  const list = await getJson(SETTINGS.editionsUrl);
  const editions = Array.isArray(list && list.editions) ? list.editions.filter((entry) => entry && entry.id && entry.file) : [];
  if (!editions.length) throw new Error('No editions are listed in ' + SETTINGS.editionsUrl);
  return { editions, searchYears: Array.isArray(list.search_years) ? list.search_years : [] };
}

/**
 * Loads one edition and prepares its stories. Each edition loads once per page;
 * a failed load is dropped, so a later call loads it again.
 *
 * @param {Object} entry - An edition entry from loadIndex().
 * @returns {Promise<{id: string, run: Object, newCount: ?number, items: Object[]}>}
 *   The edition, with its run details and stories. Rejects when the edition
 *   cannot be fetched or read.
 * @throws {TypeError} When entry is null or undefined.
 */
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

/**
 * Loads every story once, at its newest appearance, for a reader who searches
 * all editions. The stories are slim: they carry only the search index's short
 * record. Calls for the same years share one load until it fails.
 *
 * @param {string[]} years - The years the search index covers, from
 *   loadIndex().
 * @returns {Promise<Object[]>} The stories. Rejects when any year's index
 *   cannot be fetched or read.
 */
export function loadSearch(years) {
  const key = years.join(',');
  if (!searchLoad || searchLoad.key !== key) {
    const stories = Promise.all(years.map((year) => getJson(`${SETTINGS.searchUrl}/${year}.json`)))
      .then((files) => files.flatMap((file) => file.items || []).map((raw, index) => normalize(raw, index, raw.edition, true)));
    const load = { key, stories };
    stories.catch(() => { if (searchLoad === load) searchLoad = null; });
    searchLoad = load;
  }
  return searchLoad.stories;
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

/**
 * The stories that match the search and filters. Within a filter group any
 * choice may match; across groups all must match.
 *
 * @param {Object[]} items - Stories from loadEdition() or loadSearch().
 * @param {Object} state - The page state.
 * @param {string} state.q - Search words, all of which must appear.
 * @param {string[]} state.topics - Topic ids.
 * @param {string[]} state.actions - Action ids.
 * @param {boolean} state.picks - Top picks only.
 * @param {boolean} state.newOnly - New stories only.
 * @param {string} [skip] - 'topic', 'action', 'picks' or 'new': leaves that
 *   group out, which is how each choice gets its live count.
 * @returns {Object[]} A new array, in the order of items.
 */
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

/**
 * A sorted copy of the stories. 'rank' orders by edition, newest first, then by
 * rank; 'newest' orders by the story's date, newest first.
 *
 * @param {Object[]} items - Stories from loadEdition() or loadSearch().
 * @param {string} sort - A key of SORTS; any other value sorts by rank.
 * @returns {Object[]}
 */
export function sortItems(items, sort) {
  return [...items].sort(SORTERS[sort] || SORTERS.rank);
}
