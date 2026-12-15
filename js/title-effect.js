// The masthead's circuit title, a reader's choice in the footer, off unless
// they turn it on. On, the title's words go inside a <circuit-title>
// (circuit-title.js), which draws the letters with circuit wiring that lights
// under a pointer or finger. Its script and tile load only then, so a page
// with the effect off carries neither.

import { el } from './util.js';
import { segmented } from './components.js';

const CHOICES = [['off', 'Off'], ['on', 'On']];
const TILE = 'img/circuit-tile.svg';
const heading = document.getElementById('title');

// Where the title stays plain whatever was chosen, and the switch is not
// offered: the wiring moves, and the canvas paints its letters in colors that
// forced colors cannot replace.
const plain = window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');

let chosen = false;
try {
  chosen = localStorage.getItem('title-effect') === 'on';
} catch {
  /* Storage is blocked here: the effect starts off. */
}

function choose(value) {
  chosen = value === 'on';
  try {
    if (chosen) localStorage.setItem('title-effect', 'on');
    else localStorage.removeItem('title-effect');
  } catch {
    /* Storage is blocked here: the choice lasts until the page closes. */
  }
  drawTitle();
}

const wanted = () => chosen && !plain.matches;

/**
 * Brings the masthead title in line with the reader's choice. Safe to call
 * again at any time.
 *
 * @returns {Promise<void>} Resolves once the title is drawn or left plain. A
 *   failed script load is logged rather than passed on, and the title stays
 *   plain.
 */
export async function drawTitle() {
  const drawn = heading.querySelector('circuit-title');
  if (!wanted()) {
    drawn?.replaceWith(...drawn.childNodes);
    return;
  }
  if (drawn) return;
  try {
    await import('./circuit-title.js');
  } catch (error) {
    console.error(error);
    return;
  }
  // The choice can change while the script loads, and a second call can get here first.
  if (!wanted() || heading.querySelector('circuit-title')) return;
  const title = el('circuit-title', { tile: TILE });
  title.append(...heading.childNodes);
  heading.append(title);
}

let control = null;

/**
 * The footer's switch for the title effect, hidden where the title stays plain.
 * The page has one: it is built on the first call and returned by every call.
 *
 * @returns {HTMLFieldSetElement}
 */
export function titleEffectSwitch() {
  if (!control) {
    control = segmented('Title effect', CHOICES, chosen ? 'on' : 'off', choose);
    control.hidden = plain.matches;
    plain.addEventListener('change', () => {
      control.hidden = plain.matches;
      drawTitle();
    });
  }
  return control;
}
