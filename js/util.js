// Small helpers shared by every module.

/**
 * Builds an element. Text always goes in as text, never as HTML.
 *
 * @param {string} tag - Element name.
 * @param {?Object.<string, *>} attrs - Attributes by name. A value of true adds
 *   the attribute empty; null, undefined or false leaves it off.
 * @param {...*} children - Nodes and strings, in arrays nested to any depth.
 *   null, undefined and false are skipped.
 * @returns {HTMLElement}
 */
export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/**
 * A value as trimmed text, for reading untrusted data fields.
 *
 * @param {*} value
 * @returns {string} The trimmed string, or an empty string when value is not a
 *   string.
 */
export function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

let counter = 0;
/**
 * An id that no other call returns while the page is open, for linking elements
 * by id.
 *
 * @param {string} prefix - Starts the id, as in "prefix-3".
 * @returns {string}
 */
export function uid(prefix) {
  counter += 1;
  return `${prefix}-${counter}`;
}

/**
 * Checks an untrusted address, so a digest link cannot carry a javascript: or
 * data: address.
 *
 * @param {*} value - The address to check.
 * @returns {?string} The address, normalized, when it is absolute http or
 *   https; otherwise null.
 */
export function safeUrl(value) {
  try {
    const url = new URL(text(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Wraps fn so it runs once calls pause for wait milliseconds, with the last
 * call's arguments.
 *
 * @param {Function} fn - Its return value is discarded.
 * @param {number} wait - The pause, in milliseconds.
 * @returns {function(...*): void}
 */
export function debounce(fn, wait) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

/**
 * Runs a change to the page as a short cross-fade where the browser supports
 * view transitions, and instantly where it does not or where the reader asked
 * for less motion.
 *
 * @param {function(): void} update - Makes the change.
 * @returns {Promise<void>} Resolves once update has run, and rejects with
 *   whatever update throws, with or without the cross-fade.
 */
export function smoothly(update) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced) {
    try {
      update();
      return Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }
  const transition = document.startViewTransition(update);
  // These two also reject when update throws, and `ready` when a newer
  // transition replaces this one. The caller hears of a failed update once,
  // through the promise returned.
  transition.ready.catch(() => {});
  transition.finished.catch(() => {});
  return transition.updateCallbackDone;
}

const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * Reads a duration token from tokens.css, such as "420ms" or "0s".
 *
 * @param {string} name - The token, with its leading dashes.
 * @returns {number} Milliseconds, or 0 when the token has no duration.
 */
export function tokenMs(name) {
  const value = token(name);
  return parseFloat(value) * (value.endsWith('ms') ? 1 : 1000) || 0;
}

/**
 * Moves an element to its place from where it was, after a change above it
 * pushed it down or let it up. Inside smoothly() the move and the cross-fade
 * run together. Reduced motion shortens the duration token, so the element is
 * in place at once.
 *
 * @param {HTMLElement} element - Already in its new place.
 * @param {number} distance - How far down the page it moved, in pixels;
 *   negative when it moved up.
 */
export function glide(element, distance) {
  if (!distance) return;
  element.animate({ translate: [`0 ${-distance}px`, '0 0'] },
    { duration: tokenMs('--motion-base'), easing: token('--ease-out') });
}

let pointerLast = false;
document.addEventListener('pointerdown', () => { pointerLast = true; }, { capture: true });
document.addEventListener('keydown', () => { pointerLast = false; }, { capture: true });
/**
 * Moves focus for the reader, after a control they used goes away or hands
 * over. A focus ring is for keyboard and assistive technology, so when the last
 * input was a pointer (mouse, pen or finger) focus moves without one; otherwise
 * the browser decides as usual.
 *
 * @param {(HTMLElement|null|undefined)} target - The element to focus. Null or
 *   undefined does nothing.
 * @param {Object} [options]
 * @param {boolean} [options.preventScroll=true] - Whether the page stays where
 *   it is.
 */
export function moveFocus(target, { preventScroll = true } = {}) {
  target?.focus(pointerLast ? { preventScroll, focusVisible: false } : { preventScroll });
}

let announcing = 0;
/**
 * Puts a short message in the page's live region (#announce in index.html),
 * which screen readers read out. The region is emptied first and filled a
 * moment later, so a message repeated word for word is still a change. A few
 * seconds later it is emptied again, so a reader going through the page later
 * does not meet an old message. A newer message replaces one still waiting to
 * show, and cancels the emptying of the one before. On a page without the
 * region it does nothing.
 *
 * @param {string} message
 */
export function announce(message) {
  const region = document.getElementById('announce');
  if (!region) return;
  window.clearTimeout(announcing);
  region.textContent = '';
  announcing = window.setTimeout(() => {
    region.textContent = message;
    announcing = window.setTimeout(() => { region.textContent = ''; }, 5000);
  }, 100);
}

// ---------- Icons: 16px line drawings that take the text color ----------

const ICONS = {
  external: 'M5 11 11 5M6 5h5v5',
  search: 'M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.4 10.4 14 14',
  filter: 'M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7M9 4.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0zM4 11.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 0 0-3 0z',
  'chevron-down': 'M4 6l4 4 4-4',
  'arrow-left': 'M13 8H3M7 4 3 8l4 4',
  'arrow-right': 'M3 8h10M9 4l4 4-4 4',
  close: 'M4 4l8 8M12 4l-8 8',
};

/**
 * An icon, hidden from assistive technology, so its control needs a text name
 * of its own.
 *
 * @param {string} name - A key of ICONS.
 * @returns {SVGSVGElement}
 * @throws {RangeError} When no icon has that name.
 */
export function icon(name) {
  if (!Object.hasOwn(ICONS, name)) throw new RangeError(`No icon is named "${name}"`);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs = {
    class: 'icon', viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

// ---------- Dates ----------

// Dates arrive as YYYY-MM-DD. They are read as plain calendar dates so the
// reader's time zone can never shift them by a day.
function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(value));
  return match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
}

const DATE_STYLES = {
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  weekday: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  short: { day: 'numeric', month: 'short', year: 'numeric' },
  longNoYear: { day: 'numeric', month: 'long' },
  shortNoYear: { day: 'numeric', month: 'short' },
};

/**
 * A date in US English, such as "December 10, 2026".
 *
 * @param {*} value - A string starting YYYY-MM-DD; anything after the date is
 *   ignored.
 * @param {string} [style=long] - A key of DATE_STYLES.
 * @returns {string} The formatted date, or an empty string when value does not
 *   start with a date.
 * @throws {RangeError} When style is not a key of DATE_STYLES.
 */
export function formatDate(value, style = 'long') {
  if (!Object.hasOwn(DATE_STYLES, style)) throw new RangeError(`No date style is named "${style}"`);
  const date = parseDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-US', { ...DATE_STYLES[style], timeZone: 'UTC' }).format(date);
}

/**
 * Two dates as a range, such as "December 3 to December 10, 2026". The first
 * date drops its year when both share one.
 *
 * @param {*} start - A string starting YYYY-MM-DD.
 * @param {*} end - A string starting YYYY-MM-DD.
 * @param {string} [style=long] - 'long' or 'short', the styles that have a form
 *   without the year.
 * @returns {string} The range, or an empty string when either date cannot be
 *   read.
 * @throws {RangeError} When style has no form without the year.
 */
export function formatRange(start, end, style = 'long') {
  if (!Object.hasOwn(DATE_STYLES, `${style}NoYear`)) throw new RangeError(`The date style "${style}" has no form without the year`);
  const a = parseDate(start);
  const b = parseDate(end);
  if (!a || !b) return '';
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  return `${formatDate(start, sameYear ? `${style}NoYear` : style)} to ${formatDate(end, style)}`;
}

/**
 * Whole days from a calendar date to now.
 *
 * @param {*} value - A string starting YYYY-MM-DD.
 * @returns {number} The days passed, negative for a future date, and 0 when
 *   value cannot be read.
 */
export function daysSince(value) {
  const date = parseDate(value);
  return date ? Math.floor((Date.now() - date.getTime()) / 86400000) : 0;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/**
 * A count in words from zero to ten, and in digits above that.
 *
 * @param {number} n
 * @returns {string}
 */
export function countWord(n) {
  return NUMBER_WORDS[n] || String(n);
}

/**
 * The word that agrees with a count.
 *
 * @param {number} n - The count.
 * @param {string} one - The word for exactly one.
 * @param {string} many - The word for any other count.
 * @returns {string}
 */
export function plural(n, one, many) {
  return n === 1 ? one : many;
}
