// Small helpers shared by every module.

// Build an element. An attribute set to true is added empty; null, undefined
// or false leaves it off. Text always goes in as text, never as HTML.
export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

let counter = 0;
export function uid(prefix) {
  counter += 1;
  return `${prefix}-${counter}`;
}

// The address when it is http or https, else null, so a digest link cannot
// carry a javascript: or data: address.
export function safeUrl(value) {
  try {
    const url = new URL(text(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function debounce(fn, wait) {
  let timer = 0;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
}

// Run a change to the page as a short cross-fade where the browser supports it,
// and instantly where it does not or where the reader asked for less motion.
export function smoothly(update) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduced) {
    update();
    return Promise.resolve();
  }
  return document.startViewTransition(update).updateCallbackDone.catch(() => {});
}

// Move focus for the reader, after a control they used goes away or hands
// over. A focus ring is for keyboard and assistive technology, so when the
// last input was a pointer (mouse, pen or finger) focus moves without one;
// otherwise the browser decides as usual.
let pointerLast = false;
document.addEventListener('pointerdown', () => { pointerLast = true; }, { capture: true });
document.addEventListener('keydown', () => { pointerLast = false; }, { capture: true });
export function moveFocus(target, { preventScroll = true } = {}) {
  target?.focus(pointerLast ? { preventScroll, focusVisible: false } : { preventScroll });
}

// Put a short message in the page's live region (#announce in index.html),
// which screen readers read out. The region is emptied first and filled a
// moment later, so a message repeated word for word is still a change. A few
// seconds later it is emptied again, so a reader going through the page later
// does not meet an old message. A newer message replaces one still waiting to
// show, and cancels the emptying of the one before. On a page without the
// region it does nothing.
let announcing = 0;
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

export function icon(name) {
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

export function formatDate(value, style = 'long') {
  const date = parseDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('en-US', { ...DATE_STYLES[style], timeZone: 'UTC' }).format(date);
}

export function formatRange(start, end, style = 'long') {
  const a = parseDate(start);
  const b = parseDate(end);
  if (!a || !b) return '';
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  return `${formatDate(start, sameYear ? `${style}NoYear` : style)} to ${formatDate(end, style)}`;
}

export function daysSince(value) {
  const date = parseDate(value);
  return date ? Math.floor((Date.now() - date.getTime()) / 86400000) : 0;
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

export function countWord(n) {
  return NUMBER_WORDS[n] || String(n);
}

export function plural(n, one, many) {
  return n === 1 ? one : many;
}
