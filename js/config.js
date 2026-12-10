// Settings and wording. Change labels here, not in the views.

export const SETTINGS = {
  editionsUrl: 'editions.json', // list of editions, newest first
  registerUrl: 'register.json', // slim list of every story in every edition
  knownFormats: ['2'],          // digest format versions this page understands
  topCount: 5,                  // how many stories lead the Top picks tab
  drupalMaxPriority: 2,         // "Also for Drupal sites" shows Drupal items with priority 1 or 2
  staleAfterDays: 21,           // after this, the latest edition is flagged as possibly out of date
  pageSize: 50,                 // stories shown at a time when searching all editions
};

export const ACTIONS = {
  act:   { label: 'Act now',       pastLabel: 'Action advised', tally: 'to act on now',    fallback: 'Act on this soon. The source has the steps.' },
  try:   { label: 'Worth an hour', tally: 'worth an hour',    fallback: 'Worth an hour of experimenting. The source shows how to start.' },
  know:  { label: 'Good to know',  tally: 'good to know',     fallback: 'Nothing to do now. Keep it in mind for your own work and for client conversations.' },
  watch: { label: 'Keep watching', tally: 'to keep watching', fallback: 'Nothing to do yet. This is unresolved and may need action later.' },
};
export const ACTION_ORDER = ['act', 'try', 'know', 'watch'];

// In a past edition "Act now" would mislead, so it reads "Action advised".
export function actionLabel(action, past = false) {
  const entry = ACTIONS[action];
  return (past && entry.pastLabel) || entry.label;
}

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

export function topicLabel(topic) {
  return TOPICS[topic] || topic;
}

export const SORTS = {
  rank: 'Importance',
  newest: 'Newest first',
};
