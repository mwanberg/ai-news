// Settings, and the wording for actions, topics and sorts.

/**
 * Page settings. Which stories are top picks is set in tools/build_site.py,
 * where the picks are chosen.
 */
export const SETTINGS = {
  editionsUrl: 'editions.json', // list of editions, newest first
  searchUrl: 'search',          // folder of per-year search indexes, loaded only for all-editions search
  staleAfterDays: 21,           // after this, the latest edition is flagged as possibly out of date
  pageSize: 50,                 // stories shown at a time when searching all editions
};

/**
 * The action levels by id. `label` names the level on a story's tag,
 * `pastLabel` (when present) replaces it in a past edition, and `fallback` is
 * the advice shown when a story has no takeaway of its own.
 */
export const ACTIONS = {
  act:   { label: 'Act now',       pastLabel: 'Action advised', fallback: 'Act on this soon. The source has the steps.' },
  try:   { label: 'Worth an hour', fallback: 'Worth an hour of experimenting. The source shows how to start.' },
  know:  { label: 'Good to know',  fallback: 'Nothing to do now. Keep it in mind for your own work and for client conversations.' },
  watch: { label: 'Keep watching', fallback: 'Nothing to do yet. This is unresolved and may need action later.' },
};
/** The action ids in the order the Action filter lists them. */
export const ACTION_ORDER = ['act', 'try', 'know', 'watch'];

/**
 * The label for an action level. In a past edition "Act now" would mislead, so
 * it reads "Action advised".
 *
 * @param {string} action - A key of ACTIONS.
 * @param {boolean} [past=false] - Whether the story's edition is no longer
 *   current.
 * @returns {string}
 * @throws {TypeError} When action is not a key of ACTIONS.
 */
export function actionLabel(action, past = false) {
  const entry = ACTIONS[action];
  return (past && entry.pastLabel) || entry.label;
}

/**
 * Display names for the known topic ids, in the order the Topic filter lists
 * them.
 */
export const TOPICS = {
  'security': 'Security',
  'privacy': 'Privacy',
  'models': 'AI models',
  'dev-tools': 'Developer tools',
  'drupal': 'Drupal',
  'design-ux': 'Design and UX',
  'accessibility': 'Accessibility',
  'hardware-networking': 'Hardware and networking',
  'work-money': 'Work and money',
  'policy': 'Policy',
  'hype-check': 'Hype check',
  'life': 'Life',
};

/**
 * A topic's display name.
 *
 * @param {string} topic - A topic id.
 * @returns {string} The name from TOPICS, or the id itself for a topic not
 *   listed there.
 */
export function topicLabel(topic) {
  return TOPICS[topic] || topic;
}

/**
 * The sort ids the Sort by menu offers, with their labels. sortItems() in
 * data.js sorts by rank for an id it has no rule for.
 */
export const SORTS = {
  rank: 'Importance',
  newest: 'Newest first',
};
