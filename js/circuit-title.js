// <circuit-title>: a page title whose letters are filled with circuit wiring
// that lights under a pointer or finger. Dark letters glow; light letters
// change color. Serve this module and the four it imports from one folder.
//
//   <script type="module" src="circuit-title.js"></script>
//   <h1><circuit-title tile="circuit-tile.svg">Wired up</circuit-title></h1>
//
// Copyright (c) 2026 Marlene Wanberg. Released under the MIT License; see
// LICENSE.

import { loadTile, registerTileText } from './circuit-tile.js';
import { createScene, drawingRatio, fontOf, numberOr } from './circuit-scene.js';
import { addRandomFeeder, catchUpAtRest, createFade, createSimState, darken, feedAt, frameScaleBetween, isAtRest, isSteady, stepSimulation, updatePower } from './circuit-sim.js';
import { render } from './circuit-render.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const darkScheme = matchMedia('(prefers-color-scheme: dark)');

// The intro's length, in 60ths of a second.
const INTRO_FRAMES = 80;
// The most space between feeds along a pointer's path, as a share of the touch
// radius.
const FEED_SPACING = 0.4;

// Attribute defaults, in the attributes' own units.
const DEFAULT_BRIGHTNESS = 0.45;
const DEFAULT_SPEED = 49.5;
// The speed attribute over this is the spread's base rate, in steps per 60th
// of a second.
const SPEED_SCALE = 66;
// In seconds: how long 0.95 per 60th of a second takes to decay to 5%, times
// 0.75.
const DEFAULT_FADE_SECONDS = Math.log(0.05) / Math.log(0.95) / 60 * 0.75;
const DEFAULT_LAYERS = { trunks: ['L_traces', 'L_pads'], chips: 'L_chips', pads: 'L_pads' };

// Changes that can need a new scene; the others apply from the next frame.
const REBUILD = new Set(['tile', 'tile-size', 'effect', 'halo', 'wire-glow', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style', 'intro']);

/**
 * Ids of the tile's layer groups.
 *
 * @typedef {object} LayerIds
 * @property {string[]} trunks
 * @property {string} chips - Its thick strokes are chip outlines.
 * @property {string} pads - Its circles are pads.
 */

/**
 * The element's attributes, parsed; CircuitTitle documents them.
 *
 * @typedef {object} Options
 * @property {string} tile - An address, or a key from registerTileText().
 * @property {LayerIds} layers
 * @property {number} tileSize
 * @property {string} effect
 * @property {number} speed - Spread steps per 60th of a second.
 * @property {number} fadeSeconds - The `fade` attribute.
 * @property {number} fadePerFrame - What a decaying wire keeps of its
 *   brightness per 60th of a second.
 * @property {number} pause
 * @property {number} sweep - The `fade-sweep` attribute.
 * @property {number} level - The `brightness` attribute.
 * @property {number} radius - The `touch-size` attribute.
 * @property {boolean} nodes
 * @property {boolean} wireGlow
 * @property {boolean} joins
 * @property {boolean} glints
 * @property {boolean} halo
 * @property {boolean} idleSparks
 * @property {boolean} intro
 */

/**
 * What each frame shares with the simulation and the drawing.
 *
 * @typedef {object} FrameState
 * @property {number} now - The frame time, in milliseconds.
 * @property {number} frameScale - The frame's length in 60ths of a second.
 * @property {number} level
 * @property {number} fadeSeconds
 * @property {boolean} glintsOn
 * @property {boolean} reduceMotion
 * @property {boolean} redraw - Makes the next frame draw even if nothing
 *   moved.
 */

/**
 * @typedef {object} Engine
 * @property {function(Options): Promise<boolean>} build - Resolves true once
 *   the new scene shows, and false when the tile fails or the build is
 *   replaced or stopped. Rejects when a stage throws.
 * @property {function(): boolean} cancel - Stops a build under way; returns
 *   whether there was one.
 * @property {function(Options)} setOptions - Applies from the next frame, with
 *   no rebuild.
 * @property {boolean} fontOk - Whether the last build had the font; true
 *   before any.
 * @property {function(number, number, number=)} pulse - Feeds a point, in CSS
 *   px from the content box's corner, for a number of 60ths of a second.
 * @property {function(number=)} sparkle - Feeds a number of random spots.
 * @property {function()} destroy
 */

// Lets the browser handle input and draw before the caller continues.
const nextTurn = () => (globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0)));

// Absent gives the fallback; off, false, 0 and no are off; any other value is
// on.
const flag = (element, name, fallback) => {
  if (!element.hasAttribute(name)) return fallback;
  const value = (element.getAttribute(name) || '').trim().toLowerCase();
  return !(value === 'off' || value === 'false' || value === '0' || value === 'no');
};

/**
 * Runs one title: its builds, frame loop and pointer input.
 *
 * @param {HTMLElement} host
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} box - The canvas's positioned parent.
 * @param {function(): boolean} claimIntro - Returns true on its first call
 *   only.
 * @returns {Engine}
 */
function createEngine(host, canvas, box, claimIntro) {
  const context = canvas.getContext('2d');
  let options = {};
  // Replaced together by each build; null before the first.
  let scene = null;
  let sim = null;
  const fade = createFade();
  /** @type {FrameState} */
  const frameState = {
    now: 0,
    frameScale: 1,
    level: DEFAULT_BRIGHTNESS,
    fadeSeconds: DEFAULT_FADE_SECONDS,
    glintsOn: false,
    reduceMotion: reducedMotion.matches,
    redraw: true,
  };
  const pointer = { on: false, x: 0, y: 0, lastX: 0, lastY: 0 };
  let intro = null;
  let nextSpark = 0;
  let lastTime = 0;
  let onScreen = true;
  let idle = false;
  // Under a resting pointer: the simulation is steady (see isSteady()) or
  // dark.
  let settled = false;
  // What catchUpAtRest() needs, while the loop is stopped under a resting
  // pointer.
  let rest = null;
  let frameRequest = 0;
  let alive = true;
  let fontOk = true;
  let buildId = 0;
  let building = false;

  const feed = (x, y, strength, radius) => {
    idle = false;
    return feedAt(scene, sim, frameState, x, y, strength, radius);
  };

  // Returns true when nothing drawn still changes on its own.
  function draw() {
    return render(context, scene, sim, fade, options, frameState);
  }

  // Swaps in a finished scene, at rest.
  function show(next, buildOptions) {
    box.style.height = next.boxHeight + 'px';
    canvas.style.left = canvas.style.top = -next.pad + 'px';
    canvas.style.width = next.width + 'px';
    canvas.style.height = next.height + 'px';
    canvas.width = next.deviceWidth;
    canvas.height = next.deviceHeight;
    scene = next;
    sim = createSimState(next);
    fade.active = false;
    fade.startBrightness = new Float32Array(next.cellCount);
    idle = false;
    settled = false;
    // The new simulation has nothing to catch up.
    if (rest) {
      rest = null;
      lastTime = 0;
    }
    frameState.redraw = true;
    if (buildOptions.intro && !frameState.reduceMotion && claimIntro()) intro = { frames: 0 };
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.clearRect(0, 0, next.deviceWidth, next.deviceHeight);
    context.drawImage(next.layers.base.canvas, 0, 0);
    host.dispatchEvent(new CustomEvent('circuit-ready'));
    wake();
  }

  // The options apply at once, to the old scene's frames too. A build that is
  // replaced, stopped or off the page reports nothing, not even a failed tile.
  async function build(nextOptions) {
    const id = ++buildId;
    building = true;
    const current = () => id === buildId && alive;
    try {
      options = nextOptions;
      const style = getComputedStyle(host);
      const font = fontOf(style);
      const text = font.cased((host.textContent || '').replace(/\s+/g, ' ').trim());
      try {
        await document.fonts.load(font.shorthand, text || 'A');
      } catch {
        /* Builds with a fallback face, and fontOk is false. */
      }
      if (!current()) return false;
      fontOk = document.fonts.check(font.shorthand, text || 'A');
      let tile;
      try {
        tile = await loadTile(nextOptions.tile, nextOptions.layers);
      } catch (error) {
        if (!current()) return false;
        host.dispatchEvent(new CustomEvent('circuit-error', { detail: error }));
        console.warn('<circuit-title>:', error.message);
        return false;
      }
      if (!current()) return false;
      const stages = createScene({ host, box, style, font, tile, options: nextOptions });
      let stage = stages.next();
      while (!stage.done) {
        await nextTurn();
        if (!current()) return false;
        stage = stages.next();
      }
      show(stage.value, nextOptions);
      return true;
    } finally {
      if (id === buildId) building = false;
    }
  }

  function cancel() {
    if (!building) return false;
    buildId++;
    building = false;
    return true;
  }

  function setOptions(nextOptions) {
    options = nextOptions;
    // Worked out under the old options.
    settled = false;
    frameState.redraw = true;
    wake();
  }

  // The loop runs only while something changes and the title is visible. After
  // a stop under a resting pointer, its next frame catches up.
  function wake() {
    idle = false;
    if (!frameRequest && alive && scene) frameRequest = requestAnimationFrame(onFrame);
  }

  function onFrame(time) {
    frameRequest = 0;
    if (!scene || !onScreen || document.hidden || !alive) {
      lastTime = 0;
      return;
    }
    if (rest) {
      lastTime = catchUpAtRest(scene, sim, rest.options, rest.feeding, rest.time, time);
      rest = null;
    }
    frameState.frameScale = frameScaleBetween(lastTime, time);
    lastTime = time;
    frameState.now = time;
    frameState.glintsOn = options.glints && !frameState.reduceMotion;
    frameState.level = options.level;
    frameState.fadeSeconds = options.fadeSeconds;
    // Read before the feeding below, which can end the intro or a feeder.
    const otherFeeding = intro !== null || sim.feeders.length > 0;
    if (intro) {
      const progress = Math.min(1, intro.frames / INTRO_FRAMES);
      const x = scene.pad + (scene.width - scene.pad * 2) * progress;
      const y = scene.height * (0.5 + 0.18 * Math.sin(progress * Math.PI * 3));
      feed(x, y, 1, options.radius);
      intro.frames += frameState.frameScale;
      if (progress >= 1) intro = null;
    }
    let moved = false;
    let fedChange = false;
    if (pointer.on) {
      const dx = pointer.x - pointer.lastX;
      const dy = pointer.y - pointer.lastY;
      moved = dx !== 0 || dy !== 0;
      const stops = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (options.radius * FEED_SPACING)));
      for (let s = 1; s <= stops; s++) {
        if (feed(pointer.lastX + dx * s / stops, pointer.lastY + dy * s / stops, 1, options.radius)) fedChange = true;
      }
      pointer.lastX = pointer.x;
      pointer.lastY = pointer.y;
    }
    const feeders = sim.feeders;
    for (let k = feeders.length - 1; k >= 0; k--) {
      const feeder = feeders[k];
      feed(feeder.x, feeder.y, feeder.strength, feeder.radius);
      feeder.framesLeft -= frameState.frameScale;
      if (feeder.framesLeft <= 0) feeders.splice(k, 1);
    }
    const idleSparks = options.idleSparks && !frameState.reduceMotion;
    if (idleSparks && time > nextSpark) {
      addRandomFeeder(scene, sim, 0.8, 6, 20);
      nextSpark = time + 500 + Math.random() * 900;
    }
    const feeding = sim.fedThisFrame || feeders.length > 0 || intro !== null;
    updatePower(scene, sim, time, frameState.frameScale, feeding, options.pause);
    if (isAtRest(sim) && !pointer.on && !intro) {
      if (!idle) {
        darken(sim);
        draw();
        idle = true;
      }
      if (!idleSparks) {
        lastTime = 0;
        return;
      }
    } else {
      const stepsBefore = sim.stepCount;
      stepSimulation(scene, sim, fade, options, frameState);
      const still = draw();
      if (pointer.on && !moved && !otherFeeding && !idleSparks) {
        if (sim.powered) settled = feeding && !fedChange && (sim.stepCount === stepsBefore ? settled : isSteady(scene, sim));
        else settled = isAtRest(sim) && sim.maxBrightness === 0;
        if (settled && still) {
          rest = { time, options, feeding };
          return;
        }
      } else {
        settled = false;
      }
    }
    frameRequest = requestAnimationFrame(onFrame);
  }

  // In CSS px from the canvas's top left corner.
  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    const width = scene ? scene.width : 0;
    const height = scene ? scene.height : 0;
    return [(event.clientX - rect.left) * width / (rect.width || width), (event.clientY - rect.top) * height / (rect.height || height)];
  };
  // The canvas's touch-action keeps vertical swipes scrolling and pinches
  // zooming.
  const onMove = (event) => {
    const [x, y] = toCanvas(event);
    if (!pointer.on) {
      pointer.lastX = x;
      pointer.lastY = y;
    }
    pointer.x = x;
    pointer.y = y;
    pointer.on = true;
    wake();
  };
  const onDown = (event) => {
    const [x, y] = toCanvas(event);
    pointer.lastX = pointer.x = x;
    pointer.lastY = pointer.y = y;
    pointer.on = true;
    wake();
  };
  // Restarts a stopped loop, for the hold and the fade.
  const onLeave = () => {
    if (!pointer.on) return;
    pointer.on = false;
    wake();
  };
  const onUp = (event) => {
    if (event.pointerType !== 'mouse') onLeave();
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointercancel', onLeave);
  canvas.addEventListener('pointerup', onUp);
  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    frameState.redraw = true;
    if (onScreen) wake();
  });
  visibility.observe(canvas);
  const onTabShown = () => {
    if (!document.hidden) {
      frameState.redraw = true;
      wake();
    }
  };
  document.addEventListener('visibilitychange', onTabShown);
  const onReducedMotion = () => {
    frameState.reduceMotion = reducedMotion.matches;
  };
  reducedMotion.addEventListener('change', onReducedMotion);

  return {
    build,
    cancel,
    setOptions,
    get fontOk() {
      return fontOk;
    },
    pulse(x, y, frames = 24) {
      if (!scene) return;
      sim.feeders.push({ x: x + scene.pad, y: y + scene.pad, strength: 1, radius: options.radius, framesLeft: frames });
      wake();
    },
    sparkle(count = 6) {
      if (!scene) return;
      for (let i = 0; i < count; i++) addRandomFeeder(scene, sim, 1, 10, 50);
      wake();
    },
    destroy() {
      alive = false;
      if (frameRequest) cancelAnimationFrame(frameRequest);
      frameRequest = 0;
      visibility.disconnect();
      document.removeEventListener('visibilitychange', onTabShown);
      reducedMotion.removeEventListener('change', onReducedMotion);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointercancel', onLeave);
      canvas.removeEventListener('pointerup', onUp);
    },
  };
}

/**
 * The <circuit-title> element. Its font, color, line breaks and alignment are
 * the page's own. The real text stays in the page for screen readers, and
 * shows until the canvas is ready.
 *
 * Attributes, of which only `tile` (or the tileSvg property) is required:
 * - `tile`: the circuit SVG's address.
 * - `tile-size`: CSS px across one tile, at least 60; default 360.
 * - `effect`: `glow`, `color` or `auto` (the default: glow on dark letters,
 *   color on light ones).
 * - `speed`: how fast the light spreads, at least 3.3; default 49.5.
 * - `fade`: seconds that scale the cooling, at least 0.05; default about 0.73.
 * - `fade-sweep`: the most seconds the dark takes to travel back to the
 *   pointer's last position, at least 0.1; default 1.2.
 * - `pause`: milliseconds the power stays on after feeding stops; default 400.
 * - `brightness`: the lit level, 0.05 to 1; default 0.45.
 * - `touch-size`: CSS px fed around the pointer, at least 2; default 10.
 * - `nodes`, `joins`, `wire-glow`, `glints`: on by default; off, false, 0 or
 *   no turns one off. The last two are for the glow look only.
 * - `halo` (glow look only), `idle-sparks`, `intro`: off by default.
 * - `trunk-layers`, `chip-layer`, `pad-layer`: ids of the tile's layer groups;
 *   defaults `L_traces L_pads`, `L_chips`, `L_pads`.
 *
 * Reduced motion turns off the intro, glints, idle sparks and flicker.
 *
 * CSS custom properties: `--circuit-glow` (the glow look), `--circuit-color`
 * (the color look), `--circuit-line` (resting wires) and
 * `--circuit-line-opacity` (default 0.4). An unset or invalid color falls back
 * to a built-in one.
 *
 * Events: `circuit-ready` after each new scene, and `circuit-error`, with the
 * error as its detail, when the tile or a build fails. `data-ready` is set
 * just after the first `circuit-ready`. Shadow parts: `box` and `canvas`.
 */
class CircuitTitle extends HTMLElement {
  static observedAttributes = ['tile', 'tile-size', 'effect', 'speed', 'fade', 'fade-sweep', 'pause', 'brightness', 'touch-size', 'nodes', 'wire-glow', 'joins', 'glints', 'halo', 'idle-sparks', 'intro', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style'];

  #canvas;
  #box;
  // Null while the element is off the page.
  #engine = null;
  #lastStyleKey = '';
  #rebuildTimer = 0;
  // Makes the next rebuild go ahead whatever the style key.
  #buildStopped = false;
  #tileHintTimer = 0;
  #introPlayed = false;
  #tileText = null;
  #resizeObserver = null;
  #themeObserver = null;
  #textObserver = null;
  #restyle = null;
  #pixelRatio = null;
  #onPixelRatio = null;
  #onFontsLoaded = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{display:block;position:relative}
      :host([hidden]){display:none}
      .box{position:relative}
      canvas{position:absolute;display:block;touch-action:pan-y pinch-zoom;-webkit-tap-highlight-color:transparent}
      /* The real text, for screen readers and search engines, under the drawn letters. */
      .text{position:absolute;inset:0;color:transparent;overflow:hidden;pointer-events:none;user-select:none}
      :host(:not([data-ready])) .text{position:static;color:inherit}
      :host(:not([data-ready])) canvas{visibility:hidden}
    </style><div class="box" part="box"><div class="text"><slot></slot></div><canvas part="canvas" aria-hidden="true"></canvas></div>`;
    this.#canvas = root.querySelector('canvas');
    this.#box = root.querySelector('.box');
  }

  /**
   * The tile's SVG source, used instead of fetching `tile`. Setting it
   * rebuilds the title.
   *
   * @type {?string}
   */
  set tileSvg(text) {
    this.#tileText = text;
    this.#schedule(true);
  }

  get tileSvg() {
    return this.#tileText || null;
  }

  /** @returns {Options} */
  #options() {
    const list = (name, fallback) => {
      const value = this.getAttribute(name);
      return value ? value.trim().split(/[\s,]+/) : fallback;
    };
    const layers = {
      trunks: list('trunk-layers', DEFAULT_LAYERS.trunks),
      chips: this.getAttribute('chip-layer') || DEFAULT_LAYERS.chips,
      pads: this.getAttribute('pad-layer') || DEFAULT_LAYERS.pads,
    };
    const fadeSeconds = Math.max(0.05, numberOr(this.getAttribute('fade'), DEFAULT_FADE_SECONDS));
    return {
      tile: this.getAttribute('tile') || '',
      layers,
      tileSize: Math.max(60, numberOr(this.getAttribute('tile-size'), 360)),
      effect: (this.getAttribute('effect') || 'auto').toLowerCase(),
      speed: Math.max(0.05, numberOr(this.getAttribute('speed'), DEFAULT_SPEED) / SPEED_SCALE),
      fadeSeconds,
      fadePerFrame: Math.exp(Math.log(0.05) * 0.75 / (60 * fadeSeconds)),
      pause: Math.max(0, numberOr(this.getAttribute('pause'), 400)),
      sweep: Math.max(0, numberOr(this.getAttribute('fade-sweep'), 1.2)),
      level: Math.min(1, Math.max(0.05, numberOr(this.getAttribute('brightness'), DEFAULT_BRIGHTNESS))),
      radius: Math.max(2, numberOr(this.getAttribute('touch-size'), 10)),
      nodes: flag(this, 'nodes', true),
      wireGlow: flag(this, 'wire-glow', true),
      joins: flag(this, 'joins', true),
      glints: flag(this, 'glints', true),
      halo: flag(this, 'halo', false),
      idleSparks: flag(this, 'idle-sparks', false),
      intro: flag(this, 'intro', false),
    };
  }

  // What a scene is drawn from. An observed change that leaves this the same
  // does not rebuild.
  #styleKey() {
    const style = getComputedStyle(this);
    const property = (name) => style.getPropertyValue(name);
    return [
      style.color, style.fontFamily, style.fontSize, style.fontWeight, style.fontStyle, style.lineHeight, style.letterSpacing, style.textAlign, style.textTransform, style.direction,
      property('--circuit-line'), property('--circuit-line-opacity'), property('--circuit-glow'), property('--circuit-color'),
      (this.textContent || '').replace(/\s+/g, ' ').trim(),
      this.clientWidth,
      drawingRatio(),
    ].join('|');
  }

  // A query matches one ratio, so each change needs a new query.
  #watchPixelRatio() {
    this.#pixelRatio?.removeEventListener('change', this.#onPixelRatio);
    this.#pixelRatio = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    this.#pixelRatio.addEventListener('change', this.#onPixelRatio);
  }

  // Rebuilds after a short settle if the style key changed or the font was
  // missing; `force` rebuilds at once. A build under way read the page before
  // this change, so it stops.
  #schedule(force) {
    clearTimeout(this.#rebuildTimer);
    if (this.#engine?.cancel()) this.#buildStopped = true;
    this.#rebuildTimer = setTimeout(() => {
      if (!this.isConnected || !this.#engine) return;
      const key = this.#styleKey();
      if (!force && !this.#buildStopped && key === this.#lastStyleKey && this.#engine.fontOk) return;
      this.#buildStopped = false;
      this.#lastStyleKey = key;
      const options = this.#options();
      if (this.#tileText) options.tile = registerTileText(this.#tileText, options.layers);
      if (!options.tile) return;
      this.#engine.build(options).then((ok) => {
        if (ok) this.setAttribute('data-ready', '');
      }, (error) => {
        this.dispatchEvent(new CustomEvent('circuit-error', { detail: error }));
        console.warn('<circuit-title>:', error.message);
      });
    }, force ? 0 : 60);
  }

  connectedCallback() {
    this.#engine = createEngine(this, this.#canvas, this.#box, () => {
      if (this.#introPlayed) return false;
      this.#introPlayed = true;
      return true;
    });
    this.#schedule(true);
    this.#tileHintTimer = setTimeout(() => {
      if (this.isConnected && !this.getAttribute('tile') && !this.#tileText) console.warn('<circuit-title>: set the tile attribute to the URL of your circuit SVG');
    }, 1500);
    let lastWidth = this.clientWidth;
    this.#resizeObserver = new ResizeObserver(() => {
      const width = this.clientWidth;
      if (width && Math.abs(width - lastWidth) > 1) {
        lastWidth = width;
        this.#schedule();
      }
    });
    this.#resizeObserver.observe(this);
    // Theme switches: the color scheme, or an attribute on <html> or <body>.
    this.#restyle = () => this.#schedule();
    darkScheme.addEventListener('change', this.#restyle);
    this.#themeObserver = new MutationObserver(this.#restyle);
    this.#themeObserver.observe(document.documentElement, { attributes: true });
    if (document.body) this.#themeObserver.observe(document.body, { attributes: true });
    this.#textObserver = new MutationObserver(this.#restyle);
    this.#textObserver.observe(this, { childList: true, characterData: true, subtree: true });
    // A web font that arrives after a draw in a fallback face.
    this.#onFontsLoaded = () => {
      if (this.#engine && !this.#engine.fontOk) this.#schedule(true);
    };
    document.fonts.addEventListener('loadingdone', this.#onFontsLoaded);
    // A move to another screen, or a zoom.
    this.#onPixelRatio = () => {
      this.#watchPixelRatio();
      this.#schedule();
    };
    this.#watchPixelRatio();
  }

  disconnectedCallback() {
    clearTimeout(this.#rebuildTimer);
    clearTimeout(this.#tileHintTimer);
    this.#engine?.destroy();
    this.#engine = null;
    this.#resizeObserver?.disconnect();
    this.#themeObserver?.disconnect();
    this.#textObserver?.disconnect();
    darkScheme.removeEventListener('change', this.#restyle);
    document.fonts.removeEventListener('loadingdone', this.#onFontsLoaded);
    this.#pixelRatio?.removeEventListener('change', this.#onPixelRatio);
    this.#pixelRatio = null;
    this.removeAttribute('data-ready');
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (!this.#engine || oldValue === newValue) return;
    if (REBUILD.has(name)) this.#schedule(name !== 'class' && name !== 'style');
    else this.#engine.setOptions(this.#options());
  }

  /**
   * Lights the wires at a point, as if touched briefly. Does nothing before
   * the first scene.
   *
   * @param {number} x - CSS px from the content box's left edge.
   * @param {number} y - CSS px from the content box's top edge.
   */
  pulse(x, y) {
    this.#engine?.pulse(x, y);
  }

  /**
   * Lights random spots on the wiring. Does nothing before the first scene.
   *
   * @param {number} [count=6]
   */
  sparkle(count) {
    this.#engine?.sparkle(count);
  }

  /** Rebuilds after a change it does not observe, such as a new stylesheet. */
  refresh() {
    this.#schedule(true);
  }
}

if (!customElements.get('circuit-title')) customElements.define('circuit-title', CircuitTitle);
export { CircuitTitle };
