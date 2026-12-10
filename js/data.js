// Loading editions and the register, plus the filtering and sorting rules.

import { SETTINGS, ACTIONS, topicLabel } from './config.js';
import { text } from './util.js';

const editionCache = new Map(); // edition id -> promise of the prepared edition
let followUps = new Map();      // story id -> later stories that follow it up
let firstSeen = new Map();      // story id -> the earliest edition it appeared in
let newCounts = new Map();      // edition id -> how many of its stories are new, when only some are

// How many stories made their first appearance in this edition. Null when that
// says nothing useful: the register is missing, or every story in it is new
// (which is the case whenever an edition does not overlap an earlier one).
export function newIn(editionId) {
  return newCounts.has(editionId) ? newCounts.get(editionId) : null;
}
const isNew = (id, edition) => newCounts.has(edition) && firstSeen.get(id) === edition;

// A preview build can carry its data inside the page. The published site never does.
export function isPreview() {
  return Boolean(document.getElementById('embedded-data'));
}

function embedded(path) {
  const node = document.getElementById('embedded-data');
  if (!node) return null;
  try {
    return JSON.parse(node.textContent)[path] || null;
  } catch {
    return null;
  }
}

async function getJson(path) {
  const local = embedded(path);
  if (local) return local;
  const response = await fetch(path, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json();
}

// The list of editions (needed) and the register of all stories (optional).
export async function loadIndex() {
  const [list, registerData] = await Promise.all([
    getJson(SETTINGS.editionsUrl),
    getJson(SETTINGS.registerUrl).catch(() => null),
  ]);
  const editions = Array.isArray(list && list.editions) ? list.editions.filter((entry) => entry && entry.id && entry.file) : [];
  if (!editions.length) throw new Error('No editions are listed in ' + SETTINGS.editionsUrl);
  editions.sort((a, b) => String(b.id).localeCompare(String(a.id)));
  return { editions, register: prepareRegister(registerData, editions) };
}

function prepareRegister(data, editions) {
  if (!data || !Array.isArray(data.items)) return null;
  const known = new Set(editions.map((entry) => entry.id));
  followUps = new Map();
  const all = data.items
    .filter((raw) => raw && typeof raw === 'object' && known.has(raw.edition))
    .map((raw, index) => {
      if (Array.isArray(raw.follow_ups) && raw.follow_ups.length) followUps.set(text(raw.id), raw.follow_ups);
      return normalise(raw, index, raw.edition, true);
    });

  // Picks are worked out per edition, exactly as on the Top picks tab.
  const byEdition = new Map();
  for (const item of all) {
    if (!byEdition.has(item.edition)) byEdition.set(item.edition, []);
    byEdition.get(item.edition).push(item);
  }
  for (const items of byEdition.values()) choosePicks(items.sort((a, b) => a.rank - b.rank));

  // A story is new in the first edition it appears in. Story ids come from the
  // story's address, so the same story keeps its id from one edition to the next.
  firstSeen = new Map();
  for (const item of all) {
    const seen = firstSeen.get(item.id);
    if (!seen || item.edition < seen) firstSeen.set(item.id, item.edition);
  }
  newCounts = new Map();
  for (const [id, items] of byEdition) {
    const fresh = items.filter((item) => firstSeen.get(item.id) === id).length;
    if (fresh > 0 && fresh < items.length) newCounts.set(id, fresh);
  }
  for (const item of all) item.isNew = isNew(item.id, item.edition);

  // A story that appears in several editions is listed once, from the newest.
  const seen = new Map();
  all.sort((a, b) => b.edition.localeCompare(a.edition) || a.rank - b.rank);
  for (const item of all) {
    const first = seen.get(item.id);
    if (first) first.alsoIn.push(item.edition);
    else seen.set(item.id, item);
  }
  return [...seen.values()];
}

export function loadEdition(entry) {
  if (!editionCache.has(entry.id)) {
    const loading = getJson(entry.file).then((data) => prepare(entry, data));
    loading.catch(() => editionCache.delete(entry.id));
    editionCache.set(entry.id, loading);
  }
  return editionCache.get(entry.id);
}

function prepare(entry, data) {
  const version = data && data.format && data.format.version;
  if (version !== undefined && !SETTINGS.knownFormats.includes(String(version))) {
    throw Object.assign(new Error(`${entry.file} uses digest format ${version}`), { code: 'format', version });
  }
  if (!data || !Array.isArray(data.items) || !data.items.length) {
    throw new Error(`${entry.file} has no stories`);
  }
  const items = data.items
    .filter((raw) => raw && typeof raw === 'object')
    .map((raw, index) => normalise(raw, index, entry.id, false))
    .sort((a, b) => a.rank - b.rank);
  for (const item of items) item.isNew = isNew(item.id, entry.id);
  return { id: entry.id, run: data.run || {}, items, ...choosePicks(items) };
}

// The top stories by rank, plus Drupal stories that made the digest.
// Takes one edition's stories in rank order and marks each pick.
function choosePicks(items) {
  const top = items.slice(0, SETTINGS.topCount);
  const drupal = items
    .slice(SETTINGS.topCount)
    .filter((item) => item.topics.includes('drupal') && item.priority <= SETTINGS.drupalMaxPriority);
  for (const item of [...top, ...drupal]) item.pick = true;
  return { top, drupal };
}

function normalise(raw, index, edition, slim) {
  const id = text(raw.id) || `item-${index}`;
  const item = {
    id,
    edition,
    key: `${edition}:${id}`,
    slim, // true when only the register's short record is loaded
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
    pick: false,
    isNew: false, // true when this edition is the first to carry the story
    alsoIn: [],
    followUps: followUps.get(id) || [],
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
