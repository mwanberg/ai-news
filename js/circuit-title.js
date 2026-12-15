// <circuit-title>: a page title whose letters are filled with circuit-board
// line art. Resting a pointer or finger on the words feeds power into the
// wires: on dark letters it spreads as a glow (trunks first, then branches,
// arcing across hidden joins) and cools back down when the pointer leaves; on
// light letters the wires change color instead.
//
// The component is this module and the four it imports, circuit-tile.js,
// circuit-scene.js, circuit-sim.js and circuit-render.js, served from one
// folder. Importing this module defines the element:
//
//   <script type="module" src="circuit-title.js"></script>
//   <h1><circuit-title tile="circuit-tile.svg">Wired up</circuit-title></h1>
//
// Copyright (c) 2026 Marlene Wanberg. Released under the MIT License; see
// LICENSE.

import { loadTile, registerTileText } from './circuit-tile.js';
import { createScene, fontOf, numberOr } from './circuit-scene.js';
import { addRandomFeeder, createFade, createSimState, darken, feedAt, isAtRest, stepSimulation, updatePower } from './circuit-sim.js';
import { render } from './circuit-render.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const darkScheme = matchMedia('(prefers-color-scheme: dark)');

// A 60 Hz frame, in milliseconds.
const FRAME_MS = 16.667;
// A frame longer than this many 60ths of a second advances the simulation as
// if it were this long.
const MAX_FRAME_SCALE = 4;
// The intro sweeps across the title in this many 60ths of a second.
const INTRO_FRAMES = 80;
// Pointer moves are fed along their path at most this share of the touch
// radius apart.
const FEED_SPACING = 0.4;

// Attribute defaults, in the attributes' own units.
const DEFAULT_BRIGHTNESS = 0.45;
const DEFAULT_SPEED = 49.5;
// The speed attribute divided by this is the spread's base rate, in steps per
// 60th of a second.
const SPEED_SCALE = 66;
// The fade attribute's default, in seconds: the time a value multiplied by
// 0.95 every 60th of a second takes to fall to 5%, times 0.75.
const DEFAULT_FADE_SECONDS = Math.log(0.05) / Math.log(0.95) / 60 * 0.75;
const DEFAULT_LAYERS = { trunks: ['L_traces', 'L_pads'], chips: 'L_chips', pads: 'L_pads' };

// Attributes whose change needs a new scene; the other observed attributes
// change only options the next frame reads.
const REBUILD = new Set(['tile', 'tile-size', 'effect', 'halo', 'wire-glow', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style', 'intro']);

/**
 * Ids of the tile's layer groups.
 *
 * @typedef {object} LayerIds
 * @property {string[]} trunks - The groups whose lines are trunks.
 * @property {string} chips - The group whose thick strokes are chip outlines.
 * @property {string} pads - The group whose circles are pads.
 */

/**
 * The element's options, read from its attributes.
 *
 * @typedef {object} Options
 * @property {string} tile - The tile's address, or a key from
 *   registerTileText().
 * @property {LayerIds} layers
 * @property {number} tileSize - CSS px across one tile.
 * @property {string} effect - `glow`, `color` or `auto`.
 * @property {number} speed - The spread's base rate, in steps per 60th of a
 *   second.
 * @property {number} fadeSeconds - Seconds that scale the cooling.
 * @property {number} fadePerFrame - The brightness kept per 60th of a second
 *   where the spread lets a wire decay: 5% remains after fadeSeconds / 0.75
 *   seconds.
 * @property {number} pause - Milliseconds the power stays on after feeding
 *   stops.
 * @property {number} sweep - The most seconds the dark takes to travel back to
 *   the pointer's last position.
 * @property {number} level - The lit level, 0.05 to 1.
 * @property {number} radius - CSS px fed around the pointer.
 * @property {boolean} nodes
 * @property {boolean} wireGlow
 * @property {boolean} joins
 * @property {boolean} glints
 * @property {boolean} halo
 * @property {boolean} idleSparks
 * @property {boolean} intro
 */

/**
 * Values each frame shares with the simulation and the drawing.
 *
 * @typedef {object} FrameState
 * @property {number} now - The frame time, in milliseconds.
 * @property {number} frameScale - This frame's length in 60ths of a second, at
 *   most MAX_FRAME_SCALE. The spread and every lifetime counted in frames are
 *   scaled by it.
 * @property {number} level - The lit level. With `fadeSeconds` and
 *   `glintsOn`, copied from the options each frame after the intro's feed, so
 *   that feed uses the previous frame's level.
 * @property {number} fadeSeconds - Seconds that scale the cooling.
 * @property {boolean} glintsOn - Whether glints are on and motion is not
 *   reduced.
 * @property {boolean} reduceMotion - Whether the reader asks for reduced
 *   motion.
 * @property {boolean} redraw - Set when the next frame has to draw even if
 *   nothing in it moved.
 */

/**
 * One title's engine.
 *
 * @typedef {object} Engine
 * @property {function(Options): Promise<boolean>} build - Builds a scene with
 *   these options and swaps it in. Resolves true when it did, and false when
 *   the tile could not be loaded, a newer build replaced it, or the engine was
 *   destroyed.
 * @property {function(Options)} setOptions - Uses these options from the next
 *   frame, with no rebuild.
 * @property {boolean} fontOk - Whether the font was available at the last
 *   build's check; true before any.
 * @property {function(number, number, number=)} pulse - Feeds a point, in CSS
 *   px from the content box's corner, for a number of 60ths of a second
 *   (default 24). Does nothing before the first scene.
 * @property {function(number=)} sparkle - Feeds a number of random spots
 *   (default 6). Does nothing before the first scene.
 * @property {function()} destroy - Stops the loop and removes every listener
 *   and observer the engine added.
 */

// An attribute flag: absent gives the default, and any value but off, false,
// 0 or no is on.
const flag = (element, name, fallback) => {
  if (!element.hasAttribute(name)) return fallback;
  const value = (element.getAttribute(name) || '').trim().toLowerCase();
  return !(value === 'off' || value === 'false' || value === '0' || value === 'no');
};

/**
 * Runs one title: builds its scenes, runs the frame loop and takes pointer
 * input. Any number of titles can share a page, each with its own engine.
 *
 * @param {HTMLElement} host - The <circuit-title> element.
 * @param {HTMLCanvasElement} canvas - The canvas in its shadow root.
 * @param {HTMLElement} box - The canvas's positioned parent.
 * @param {function(): boolean} claimIntro - Returns true the first time it is
 *   called for this element, so the intro plays once per element.
 * @returns {Engine}
 */
function createEngine(host, canvas, box, claimIntro) {
  const context = canvas.getContext('2d');
  let options = {};
  // The scene and the simulation on it, replaced together at the end of each
  // build; null until the first build finishes.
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
  let frameRequest = 0;
  let alive = true;
  let fontOk = true;
  let buildId = 0;

  const feed = (x, y, strength, radius) => {
    feedAt(scene, sim, frameState, x, y, strength, radius);
    idle = false;
  };

  function draw() {
    render(context, scene, sim, fade, options, frameState);
  }

  // Places the canvas for a finished scene, swaps it in with a fresh
  // simulation, and draws it at rest.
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
    frameState.redraw = true;
    if (buildOptions.intro && !frameState.reduceMotion && claimIntro()) intro = { frames: 0 };
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.clearRect(0, 0, next.deviceWidth, next.deviceHeight);
    context.drawImage(next.layers.base.canvas, 0, 0);
    host.dispatchEvent(new CustomEvent('circuit-ready'));
    wake();
  }

  // Builds a scene from the element's current layout, style and options, after
  // waiting for the font and the tile. Frames go on drawing the previous scene
  // until show() swaps in the new one. A build that a newer one has replaced,
  // or that finishes after the element left the page, returns false and
  // changes nothing, even when its tile failed to load.
  async function build(nextOptions) {
    const id = ++buildId;
    options = nextOptions;
    const style = getComputedStyle(host);
    const font = fontOf(style);
    const text = font.cased((host.textContent || '').replace(/\s+/g, ' ').trim());
    try {
      await document.fonts.load(font.shorthand, text || 'A');
    } catch {
      /* The build goes ahead with the faces the browser has; fontOk below is false if this font is not among them. */
    }
    if (id !== buildId || !alive) return false;
    fontOk = document.fonts.check(font.shorthand, text || 'A');
    let tile;
    try {
      tile = await loadTile(nextOptions.tile, nextOptions.layers);
    } catch (error) {
      if (id !== buildId || !alive) return false;
      host.dispatchEvent(new CustomEvent('circuit-error', { detail: error }));
      console.warn('<circuit-title>:', error.message);
      return false;
    }
    if (id !== buildId || !alive) return false;
    show(createScene({ host, box, style, font, tile, options: nextOptions }), nextOptions);
    return true;
  }

  function setOptions(nextOptions) {
    options = nextOptions;
    frameState.redraw = true;
    wake();
  }

  // The loop runs only while something is lit, moving or about to happen,
  // and while the title is on screen in a visible tab.
  function wake() {
    idle = false;
    if (!frameRequest && alive && scene) frameRequest = requestAnimationFrame(onFrame);
  }

  function onFrame(time) {
    frameRequest = 0;
    frameState.frameScale = lastTime ? Math.min(MAX_FRAME_SCALE, Math.max(0, (time - lastTime) / FRAME_MS)) : 1;
    lastTime = time;
    frameState.now = time;
    if (!scene || !onScreen || document.hidden || !alive) {
      lastTime = 0;
      return;
    }
    if (intro) {
      const progress = Math.min(1, intro.frames / INTRO_FRAMES);
      const x = scene.pad + (scene.width - scene.pad * 2) * progress;
      const y = scene.height * (0.5 + 0.18 * Math.sin(progress * Math.PI * 3));
      feed(x, y, 1, options.radius);
      intro.frames += frameState.frameScale;
      if (progress >= 1) intro = null;
    }
    frameState.glintsOn = options.glints && !frameState.reduceMotion;
    frameState.level = options.level;
    frameState.fadeSeconds = options.fadeSeconds;
    if (pointer.on) {
      const dx = pointer.x - pointer.lastX;
      const dy = pointer.y - pointer.lastY;
      const stops = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (options.radius * FEED_SPACING)));
      for (let s = 1; s <= stops; s++) feed(pointer.lastX + dx * s / stops, pointer.lastY + dy * s / stops, 1, options.radius);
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
    updatePower(scene, sim, time, frameState.frameScale, sim.fedCells.length > 0 || feeders.length > 0 || intro !== null, options.pause);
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
      stepSimulation(scene, sim, fade, options, frameState);
      draw();
    }
    frameRequest = requestAnimationFrame(onFrame);
  }

  // Pointer position in CSS px from the canvas's top left corner.
  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    const width = scene ? scene.width : 0;
    const height = scene ? scene.height : 0;
    return [(event.clientX - rect.left) * width / (rect.width || width), (event.clientY - rect.top) * height / (rect.height || height)];
  };
  // A mouse feeds while it hovers, a finger while it is down. Vertical swipes
  // still scroll the page and a pinch still zooms it, by the canvas's
  // touch-action.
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
  const onLeave = () => {
    pointer.on = false;
  };
  const onUp = (event) => {
    if (event.pointerType !== 'mouse') pointer.on = false;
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
 * The <circuit-title> element. It takes its font and color from CSS, and its
 * line breaks and alignment from where the browser lays out its text, which
 * stays in the page for screen readers and shows whenever the canvas is not
 * ready.
 *
 * Attributes, all optional but `tile` (or the tileSvg property):
 * - `tile`: the address of the circuit SVG.
 * - `tile-size`: CSS px across one tile, at least 60; default 360.
 * - `effect`: `glow`, `color`, or `auto` (the default: glow on dark letters,
 *   color change on light ones).
 * - `speed`: how fast the light spreads; default 49.5.
 * - `fade`: seconds that scale the cooling, at least 0.05; default
 *   DEFAULT_FADE_SECONDS, 0.73 to two places.
 * - `fade-sweep`: the most seconds the dark takes to travel back to the
 *   pointer's last position; default 1.2.
 * - `pause`: milliseconds the power stays on after feeding stops; default 400.
 * - `brightness`: the lit level, 0.05 to 1; default 0.45.
 * - `touch-size`: the radius fed around the pointer, in CSS px, at least 2;
 *   default 10.
 * - `nodes`, `wire-glow`, `joins`, `glints`: on unless set to off, false, 0
 *   or no. `halo`, `idle-sparks`, `intro`: off unless present with another
 *   value.
 * - `trunk-layers`, `chip-layer`, `pad-layer`: ids of the tile's layer
 *   groups; defaults `L_traces L_pads`, `L_chips`, `L_pads`, the ids in the
 *   tile that ships with the component, circuit-tile.svg.
 *
 * CSS custom properties: `--circuit-glow` (the glow look's color),
 * `--circuit-color` (the color-change look's color), `--circuit-line` (the
 * resting wires' color) and `--circuit-line-opacity` (default 0.4). A color
 * property that is not set falls back to a built-in color: amber for the
 * glow, navy for the color change, and for the resting wires a pale line on
 * dark letters or a dark line on light ones.
 *
 * Events: `circuit-ready` after each scene is drawn, and `circuit-error`,
 * with the error as its detail, when the tile cannot be loaded. The element
 * has a `data-ready` attribute from its first drawn scene until it leaves the
 * page. Shadow parts: `box` and `canvas`.
 */
class CircuitTitle extends HTMLElement {
  static observedAttributes = ['tile', 'tile-size', 'effect', 'speed', 'fade', 'fade-sweep', 'pause', 'brightness', 'touch-size', 'nodes', 'wire-glow', 'joins', 'glints', 'halo', 'idle-sparks', 'intro', 'trunk-layers', 'chip-layer', 'pad-layer', 'class', 'style'];

  // The canvas in the shadow root, and its positioned parent.
  #canvas;
  #box;
  // The engine while the element is on the page; null otherwise.
  #engine = null;
  // The style key recorded the last time a rebuild was due. It is stored even
  // when no tile is set, where no build starts.
  #lastStyleKey = '';
  #rebuildTimer = 0;
  // The timer for the warning that no tile is set.
  #tileHintTimer = 0;
  // Set once the intro has played, so it plays once per element.
  #introPlayed = false;
  // The tileSvg property's text, or null.
  #tileText = null;
  // The observers and listeners that start rebuilds, set while the element is
  // on the page.
  #resizeObserver = null;
  #themeObserver = null;
  #textObserver = null;
  #restyle = null;
  #onFontsLoaded = null;

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{display:block;position:relative}
      :host([hidden]){display:none}
      .box{position:relative}
      canvas{position:absolute;display:block;touch-action:pan-y pinch-zoom;-webkit-tap-highlight-color:transparent}
      /* The real text stays in the page for screen readers and search engines; the canvas draws it, and it cannot be selected. */
      .text{position:absolute;inset:0;color:transparent;overflow:hidden;pointer-events:none;user-select:none}
      :host(:not([data-ready])) .text{position:static;color:inherit}
      :host(:not([data-ready])) canvas{visibility:hidden}
    </style><div class="box" part="box"><div class="text"><slot></slot></div><canvas part="canvas" aria-hidden="true"></canvas></div>`;
    this.#canvas = root.querySelector('canvas');
    this.#box = root.querySelector('.box');
  }

  /**
   * The tile's SVG source, used in place of the `tile` address so no fetch is
   * made. Setting it rebuilds the title.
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

  // The computed style, text and width the drawing most often depends on.
  // Changes outside it are not watched; refresh() rebuilds for them.
  #styleKey() {
    const style = getComputedStyle(this);
    const property = (name) => style.getPropertyValue(name);
    return [
      style.color, style.fontFamily, style.fontSize, style.fontWeight, style.fontStyle, style.lineHeight, style.letterSpacing, style.textAlign, style.textTransform, style.direction,
      property('--circuit-line'), property('--circuit-line-opacity'), property('--circuit-glow'), property('--circuit-color'),
      (this.textContent || '').replace(/\s+/g, ' ').trim(),
      this.clientWidth,
    ].join('|');
  }

  // Rebuilds after a short settle, unless the style key is unchanged and the
  // font was right; `force` rebuilds at once whatever the key.
  #schedule(force) {
    clearTimeout(this.#rebuildTimer);
    this.#rebuildTimer = setTimeout(() => {
      if (!this.isConnected || !this.#engine) return;
      const key = this.#styleKey();
      if (!force && key === this.#lastStyleKey && this.#engine.fontOk) return;
      this.#lastStyleKey = key;
      const options = this.#options();
      if (this.#tileText) options.tile = registerTileText(this.#tileText, options.layers);
      if (!options.tile) return;
      this.#engine.build(options).then((ok) => {
        if (ok) this.setAttribute('data-ready', '');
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
    // Theme switches: the color scheme, or a class or attribute on <html> or
    // <body>.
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
    this.removeAttribute('data-ready');
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (!this.#engine || oldValue === newValue) return;
    if (REBUILD.has(name)) this.#schedule(name !== 'class' && name !== 'style');
    else this.#engine.setOptions(this.#options());
  }

  /**
   * Lights the wires at a point for 24 60ths of a second, as if touched
   * briefly. Does nothing before the first scene is drawn.
   *
   * @param {number} x - CSS px from the left edge of the element's content
   *   box.
   * @param {number} y - CSS px from the top edge of the element's content box.
   */
  pulse(x, y) {
    this.#engine?.pulse(x, y);
  }

  /**
   * Lights random spots on the wiring. Does nothing before the first scene is
   * drawn.
   *
   * @param {number} [count=6]
   */
  sparkle(count) {
    this.#engine?.sparkle(count);
  }

  /** Rebuilds the title, for a change it does not watch, such as a font loaded another way. */
  refresh() {
    this.#schedule(true);
  }
}

if (!customElements.get('circuit-title')) customElements.define('circuit-title', CircuitTitle);
export { CircuitTitle };
