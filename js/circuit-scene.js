// One build of a <circuit-title>, as data: where the words go, the colors,
// the canvas layers, the grid of cells the power spreads through, which cells
// are trunks and chip outlines, the hidden joins between islands of wiring,
// the nodes, and how long each wire takes to cool. A scene is complete when
// createScene() returns. After that its values and arrays stay as they are;
// only its drawing layers are drawn on, every frame.

import { createCanvas, DESIGN_SIZE } from './circuit-tile.js';

// Colors used when the element's CSS gives none, as [r, g, b].
const FALLBACK_LETTER = [20, 28, 46];
const FALLBACK_LINE_ON_DARK = [238, 243, 255];
const FALLBACK_LINE_ON_LIGHT = [20, 28, 46];
const FALLBACK_GLOW = [255, 182, 39];
const FALLBACK_COLOR = [30, 78, 140];
const FALLBACK_LINE_OPACITY = 0.4;

// A title whose area in square CSS px is above this gets 3px grid cells
// instead of 2px, which keeps the cell count down.
const LARGE_TITLE_AREA = 500000;

// A grid cell conducts when the tile covers more of it than this share, and
// conducts fully from a quarter covered up.
const MIN_COVERAGE = 0.05;
// A conducting cell counts as a trunk or a chip outline when its layer covers
// more than this, out of 255.
const MASK_ALPHA = 12;
// Chip outlines are the chip layer's strokes whose stroke-width attribute is
// at least this, for a tile DESIGN_SIZE wide. The attribute is compared as
// written, in the units of the element it is on.
const CHIP_OUTLINE_STROKE = 5.3;

// Joins from a pad reach this far, in design units, and start this far
// outside the pad's edge, but never closer than JOIN_MIN_CELLS to its center.
const JOIN_REACH = 48;
const JOIN_GAP = 5;
const JOIN_MIN_CELLS = 1.5;

// A wire this many cells or more along the wiring from a node is as far from
// one as it gets, for cooling.
const NODE_DISTANCE_CELLS = 22;
// The cooling variation's noise has one value per this many cells each way.
const NOISE_CELLS = 20;

/**
 * The color the canvas draws for a CSS color.
 *
 * @param {CanvasRenderingContext2D} probe - A 1 by 1 context to draw on.
 * @param {string} value - Any CSS color.
 * @returns {?number[]} [r, g, b], or null when the value is empty, invalid
 *   or fully transparent.
 */
function cssColor(probe, value) {
  const color = (value || '').trim();
  if (!color) return null;
  // A canvas ignores a color it cannot parse and keeps the one before, so an
  // invalid color reads back differently after two different starting colors.
  probe.fillStyle = '#fff';
  probe.fillStyle = color;
  const first = probe.fillStyle;
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = '#000';
  probe.fillStyle = color;
  if (probe.fillStyle !== first) return null;
  probe.fillRect(0, 0, 1, 1);
  const pixel = probe.getImageData(0, 0, 1, 1).data;
  return pixel[3] ? [pixel[0], pixel[1], pixel[2]] : null;
}

const luminance = (rgb) => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
const cssRgb = (rgb) => `rgb(${rgb.map(Math.round).join(',')})`;
const lerp = (from, to, share) => from + (to - from) * share;

/**
 * The smoothstep curve.
 *
 * @param {number} t - From 0 to 1.
 * @returns {number} From 0 at 0 to 1 at 1, with zero slope at both ends.
 */
export const smoothstep = (t) => t * t * (3 - 2 * t);

/**
 * A number from text, such as an attribute or a custom property.
 *
 * @param {?string} value
 * @param {number} fallback - Returned when the value does not start with a
 *   finite number.
 * @returns {number}
 */
export function numberOr(value, fallback) {
  const parsed = parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * The font the element's text is drawn in, and its text-transform.
 *
 * @typedef {object} Font
 * @property {string} shorthand - A CSS font shorthand, for a canvas's `font`
 *   and for document.fonts.
 * @property {number} size - The font size in CSS px.
 * @property {function(string): string} cased - Applies the element's
 *   text-transform to a string.
 */

/**
 * The font the element's text is drawn in, and its text-transform.
 *
 * @param {CSSStyleDeclaration} style - The element's computed style.
 * @returns {Font}
 */
export function fontOf(style) {
  const size = parseFloat(style.fontSize) || 64;
  const shorthand = `${style.fontStyle} ${style.fontWeight} ${size}px ${style.fontFamily}`;
  const transform = style.textTransform;
  let cased = (text) => text;
  if (transform === 'uppercase') cased = (text) => text.toUpperCase();
  else if (transform === 'lowercase') cased = (text) => text.toLowerCase();
  else if (transform === 'capitalize') cased = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  return { shorthand, size, cased };
}

// The words under `host` where the browser laid them out: each word's text,
// the left and top of its box in the viewport, and the number of its line.
// Reading the layout, rather than redoing it, keeps the drawn letters on the
// page's own line breaks, alignment and direction.
function laidOutWords(host) {
  const range = document.createRange();
  const words = [];
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  let line = -1;
  let lineTop = -Infinity;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (const match of node.data.matchAll(/\S+/g)) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      const box = range.getClientRects()[0];
      if (!box) continue;
      if (box.top - lineTop > box.height / 2) {
        line++;
        lineTop = box.top;
      }
      words.push({ text: match[0], left: box.left, top: box.top, line });
    }
  }
  return words;
}

// Where each word goes on the canvas, and the canvas's size. Each word is
// placed where its box is on the page: its left edge, and a baseline one
// ascent below its top. Both are snapped to whole device pixels, as the
// browser snaps the page's own text and the canvas's box, so the drawn letters
// land on the plain ones.
function layoutWords(host, box, style, font, fontSize, cased) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const textWidth = Math.max(20, host.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0));
  const measure = createCanvas(1, 1).getContext('2d');
  measure.font = font;
  const spacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  const laidOut = laidOutWords(host);
  const lineCount = laidOut.length ? laidOut[laidOut.length - 1].line + 1 : 1;
  const metrics = measure.measureText('Hg');
  const ascent = metrics.fontBoundingBoxAscent || metrics.actualBoundingBoxAscent || fontSize * 0.8;
  const descent = metrics.fontBoundingBoxDescent || metrics.actualBoundingBoxDescent || fontSize * 0.2;
  const lineHeight = style.lineHeight === 'normal' ? (ascent + descent) * 1.05 : parseFloat(style.lineHeight) || fontSize * 1.1;
  // Room around the text box for letters that overhang it.
  const pad = Math.ceil(fontSize * 0.12) + 4;
  const origin = box.getBoundingClientRect();
  const snap = (value) => Math.round(value * dpr) / dpr;
  const words = laidOut.map((word) => ({
    text: cased(word.text),
    x: snap(word.left) - snap(origin.left - pad),
    y: snap(word.top + ascent) - snap(origin.top - pad),
  }));
  const width = Math.ceil(textWidth + pad * 2);
  const height = Math.ceil(lineCount * lineHeight + pad * 2);
  return {
    font,
    spacing,
    words,
    pad,
    dpr,
    width,
    height,
    // Unrounded, as the plain text's own lines are.
    boxHeight: lineCount * lineHeight,
    deviceWidth: Math.round(width * dpr),
    deviceHeight: Math.round(height * dpr),
  };
}

// Draws the words in white, in the layout's font, at the layout's places in
// the context's current coordinates.
function drawLetters(context, layout) {
  context.font = layout.font;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = '#fff';
  if ('letterSpacing' in context) context.letterSpacing = layout.spacing;
  for (const word of layout.words) context.fillText(word.text, word.x, word.y);
}

// The colors from the element's CSS, and which look it gets: dark letters
// glow, light letters change color, unless the effect option names one.
function readPalette(style, options) {
  const probe = createCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const property = (name) => style.getPropertyValue(name);
  const letter = cssColor(probe, style.color) || FALLBACK_LETTER;
  const darkLetters = luminance(letter) < 0.5;
  const look = options.effect === 'glow' ? 'glow' : options.effect === 'color' ? 'color' : darkLetters ? 'glow' : 'color';
  return {
    look,
    letter,
    line: cssColor(probe, property('--circuit-line')) || (darkLetters ? FALLBACK_LINE_ON_DARK : FALLBACK_LINE_ON_LIGHT),
    lineOpacity: numberOr(property('--circuit-line-opacity'), FALLBACK_LINE_OPACITY),
    glow: cssColor(probe, property('--circuit-glow')) || FALLBACK_GLOW,
    color: cssColor(probe, property('--circuit-color')) || FALLBACK_COLOR,
  };
}

// The glow look's colors. The ramp runs from deep and dark for faint power to
// bright and pale for hot power, as 256 [r, g, b] triples. A cooling wire
// leans toward the ember color. Node sprites come at four heats, from hot (0)
// to ember (3), each as a soft glow and a small solid core.
function glowColors(glow) {
  const ramp = new Uint8Array(768);
  const low = glow.map((value) => value * 0.55);
  const high = glow.map((value) => lerp(value, 255, 0.7));
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    for (let k = 0; k < 3; k++) ramp[i * 3 + k] = t < 0.5 ? lerp(low[k], glow[k], t * 2) : lerp(glow[k], high[k], (t - 0.5) * 2);
  }
  const ember = [glow[0] * 0.95, glow[1] * 0.42, glow[2] * 0.18];
  const hottest = [ramp[765], ramp[766], ramp[767]];
  const nodeSprites = [];
  const coreSprites = [];
  for (let heat = 0; heat < 4; heat++) {
    const share = heat / 3;
    const mix = (from, to) => from.map((value, k) => Math.round(lerp(value, to[k], share))).join(',');
    const outer = mix(hottest, ember);
    const center = mix([255, 250, 235], hottest.map((value, k) => lerp(value, ember[k], 0.5)));
    const sprite = createCanvas(64, 64);
    const spriteContext = sprite.getContext('2d');
    const glowGradient = spriteContext.createRadialGradient(32, 32, 0, 32, 32, 32);
    glowGradient.addColorStop(0, `rgba(${center},1)`);
    glowGradient.addColorStop(0.16, `rgba(${outer},.95)`);
    glowGradient.addColorStop(0.4, `rgba(${outer},.32)`);
    glowGradient.addColorStop(1, `rgba(${outer},0)`);
    spriteContext.fillStyle = glowGradient;
    spriteContext.fillRect(0, 0, 64, 64);
    nodeSprites.push(sprite);
    const core = createCanvas(16, 16);
    const coreContext = core.getContext('2d');
    const coreGradient = coreContext.createRadialGradient(8, 8, 0, 8, 8, 8);
    coreGradient.addColorStop(0, `rgba(${center},1)`);
    coreGradient.addColorStop(0.4, `rgba(${outer},.9)`);
    coreGradient.addColorStop(1, `rgba(${outer},0)`);
    coreContext.fillStyle = coreGradient;
    coreContext.fillRect(0, 0, 16, 16);
    coreSprites.push(core);
  }
  return { ramp, ember, glint: `rgb(${hottest[0]},${hottest[1]},${hottest[2]})`, nodeSprites, coreSprites };
}

// The color look's colors: the --circuit-color for trunks and nodes, and a
// tint of it toward the letter color for the branches (chip interiors and
// components), so the branches read as quieter than the trunks.
function changeColors(color, letter) {
  return {
    trunk: color,
    branch: color.map((value, k) => Math.round(value + (letter[k] - value) * 0.3)),
    node: `rgb(${color.join(',')})`,
  };
}

const layer = (width, height) => {
  const canvas = createCanvas(width, height);
  return { canvas, context: canvas.getContext('2d') };
};

// A grid-sized context with the letters drawn in, cell (1, 1) at the canvas's
// top left corner, for sampling the wiring inside the letters.
function letterGrid(layout, cell, cols, rows) {
  const context = createCanvas(cols, rows).getContext('2d', { willReadFrequently: true });
  context.save();
  context.translate(1, 1);
  context.scale(1 / cell, 1 / cell);
  drawLetters(context, layout);
  context.restore();
  return context;
}

// The full-size layers: the letters as a mask, the wiring cut to the letters,
// and the resting title (letters with their faint lines), plus the drawing
// layers each frame uses. The halo and wire-glow layers exist only for the
// glow look with that option on.
function buildLayers(layout, palette, lineBitmap, tileSize, options, cols, rows) {
  const { dpr, deviceWidth, deviceHeight } = layout;
  const textMask = layer(deviceWidth, deviceHeight);
  textMask.context.scale(dpr, dpr);
  drawLetters(textMask.context, layout);

  const lineMask = layer(deviceWidth, deviceHeight);
  lineMask.context.drawImage(textMask.canvas, 0, 0);
  lineMask.context.globalCompositeOperation = 'source-in';
  const linePattern = lineMask.context.createPattern(lineBitmap, 'repeat');
  const lineScale = tileSize * dpr / lineBitmap.width;
  linePattern.setTransform(new DOMMatrix([lineScale, 0, 0, lineScale, 0, 0]));
  lineMask.context.fillStyle = linePattern;
  lineMask.context.fillRect(0, 0, deviceWidth, deviceHeight);

  const tint = layer(deviceWidth, deviceHeight);
  tint.context.drawImage(lineMask.canvas, 0, 0);
  tint.context.globalCompositeOperation = 'source-in';
  tint.context.fillStyle = cssRgb(palette.line);
  tint.context.fillRect(0, 0, deviceWidth, deviceHeight);

  const base = layer(deviceWidth, deviceHeight);
  base.context.drawImage(textMask.canvas, 0, 0);
  base.context.globalCompositeOperation = 'source-in';
  base.context.fillStyle = cssRgb(palette.letter);
  base.context.fillRect(0, 0, deviceWidth, deviceHeight);
  base.context.globalCompositeOperation = 'source-over';
  base.context.globalAlpha = palette.lineOpacity;
  base.context.drawImage(tint.canvas, 0, 0);

  const grid = layer(cols, rows);
  const layers = {
    textMask,
    lineMask,
    base,
    grid: { ...grid, image: grid.context.createImageData(cols, rows) },
    lit: layer(deviceWidth, deviceHeight),
    nodes: layer(deviceWidth, deviceHeight),
    halo: null,
    wireGlow: null,
  };
  if (palette.look === 'glow' && options.halo) {
    layers.halo = {
      half: layer(Math.ceil(cols / 2), Math.ceil(rows / 2)),
      quarter: layer(Math.ceil(cols / 4), Math.ceil(rows / 4)),
      out: layer(deviceWidth, deviceHeight),
    };
  }
  if (palette.look === 'glow' && options.wireGlow) {
    const out = layer(Math.ceil(deviceWidth / 2), Math.ceil(deviceHeight / 2));
    const mask = layer(out.canvas.width, out.canvas.height);
    mask.context.drawImage(textMask.canvas, 0, 0, deviceWidth / 2, deviceHeight / 2);
    layers.wireGlow = {
      out,
      mask,
      half: layer(Math.ceil(deviceWidth / 2), Math.ceil(deviceHeight / 2)),
      quarter: layer(Math.ceil(deviceWidth / 4), Math.ceil(deviceHeight / 4)),
      eighth: layer(Math.ceil(deviceWidth / 8), Math.ceil(deviceHeight / 8)),
    };
  }
  return layers;
}

// Which grid cells conduct, and how well: one cell per `cell` CSS px, with a
// border of one dead cell all round so every live cell has eight neighbors.
function sampleWiring(layout, gridBitmap, tileSize, cell, cols, rows) {
  const context = letterGrid(layout, cell, cols, rows);
  context.globalCompositeOperation = 'source-in';
  const pattern = context.createPattern(gridBitmap, 'repeat');
  const scale = (tileSize / cell) / gridBitmap.width;
  pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, 1, 1]));
  context.fillStyle = pattern;
  context.fillRect(0, 0, cols, rows);
  const pixels = context.getImageData(0, 0, cols, rows).data;
  const conductance = new Float32Array(cols * rows);
  const lineCells = [];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      const coverage = pixels[i * 4 + 3] / 255;
      if (coverage > MIN_COVERAGE) {
        conductance[i] = Math.min(1, coverage * 4);
        lineCells.push(i);
      }
    }
  }
  return { conductance, lineCells: Int32Array.from(lineCells) };
}

// Trunks are the cells on the routed traces and their pads, and on the chips'
// thick outlines. Everything else, such as chip interiors and components, is
// detail that fills in from them.
function markTrunks(layout, trunkBitmap, chipBitmap, tileSize, grid) {
  const { cell, cols, rows, conductance, lineCells } = grid;
  const scale = (tileSize / cell) / trunkBitmap.width;
  const coverageOf = (bitmap) => {
    const wiring = createCanvas(cols, rows);
    const wiringContext = wiring.getContext('2d');
    const pattern = wiringContext.createPattern(bitmap, 'repeat');
    pattern.setTransform(new DOMMatrix([scale, 0, 0, scale, 1, 1]));
    wiringContext.fillStyle = pattern;
    wiringContext.fillRect(0, 0, cols, rows);
    const context = letterGrid(layout, cell, cols, rows);
    context.globalCompositeOperation = 'source-in';
    context.drawImage(wiring, 0, 0);
    return context.getImageData(0, 0, cols, rows).data;
  };
  const trunkPixels = coverageOf(trunkBitmap);
  const chipPixels = coverageOf(chipBitmap);
  const isTrunk = new Uint8Array(cols * rows);
  const isChipOutline = new Uint8Array(cols * rows);
  const trunkCells = [];
  for (const i of lineCells) {
    if (conductance[i] < 0.5) continue;
    const onTrace = trunkPixels[i * 4 + 3] > MASK_ALPHA;
    const onChipOutline = chipPixels[i * 4 + 3] > MASK_ALPHA;
    if (onTrace || onChipOutline) {
      isTrunk[i] = 1;
      trunkCells.push(i);
    }
    if (onChipOutline) isChipOutline[i] = 1;
  }
  return { isTrunk, isChipOutline, trunkCells: Int32Array.from(trunkCells) };
}

// How long a node holds its heat once the power is cut, in seconds at the
// reference fade: bigger pads hold heat longer, and each node varies by its
// random draw.
const nodeCoolTime = (radius, random) => 0.22 + 0.011 * radius * radius * (0.45 + 1.6 * random ** 1.8);

// Nodes and joins at the pads: each pad inside the letters becomes a node on
// its nearest conducting cell, with a join from that cell to the nearest other
// line in each of eight directions. Returns the joins' start and end cells, in
// matching order, and the nodes.
function joinPads(tile, tileSize, layout, grid) {
  const { cell, cols, rows, conductance } = grid;
  const joinFrom = [];
  const joinTo = [];
  const nodes = [];
  const toCss = tileSize / tile.size;
  const designUnit = tile.size / DESIGN_SIZE;
  const reach = JOIN_REACH * designUnit * toCss / cell;
  for (let tileTop = 0; tileTop < layout.height + tileSize; tileTop += tileSize) {
    for (let tileLeft = 0; tileLeft < layout.width + tileSize; tileLeft += tileSize) {
      for (const pad of tile.pads) {
        const gx = (tileLeft + pad.x * toCss) / cell + 1;
        const gy = (tileTop + pad.y * toCss) / cell + 1;
        if (gx < 1 || gy < 1 || gx > cols - 2 || gy > rows - 2) continue;
        let from = -1;
        let nearest = 9;
        for (let y = Math.floor(gy - 2); y <= Math.ceil(gy + 2); y++) {
          for (let x = Math.floor(gx - 2); x <= Math.ceil(gx + 2); x++) {
            if (x < 1 || y < 1 || x > cols - 2 || y > rows - 2) continue;
            const i = y * cols + x;
            if (conductance[i] < 0.5) continue;
            const d = Math.hypot(x - gx, y - gy);
            if (d < nearest) {
              nearest = d;
              from = i;
            }
          }
        }
        if (from < 0) continue;
        const inner = Math.max(JOIN_MIN_CELLS, (pad.radius + JOIN_GAP * designUnit) * toCss / cell);
        const best = new Array(8).fill(-1);
        const bestDistance = new Array(8).fill(1e9);
        const top = Math.max(1, Math.floor(gy - reach));
        const bottom = Math.min(rows - 2, Math.ceil(gy + reach));
        const left = Math.max(1, Math.floor(gx - reach));
        const right = Math.min(cols - 2, Math.ceil(gx + reach));
        for (let y = top; y <= bottom; y++) {
          for (let x = left; x <= right; x++) {
            const i = y * cols + x;
            if (conductance[i] < 0.5) continue;
            const d = Math.hypot(x - gx, y - gy);
            if (d < inner || d > reach) continue;
            const direction = ((Math.round(Math.atan2(y - gy, x - gx) / (Math.PI / 4)) % 8) + 8) % 8;
            if (d < bestDistance[direction]) {
              bestDistance[direction] = d;
              best[direction] = i;
            }
          }
        }
        for (const to of best) {
          if (to >= 0) {
            joinFrom.push(from);
            joinTo.push(to);
          }
        }
        const radius = pad.radius * toCss * 2.6 + 3;
        const random = Math.random();
        nodes.push({ x: tileLeft + pad.x * toCss, y: tileTop + pad.y * toCss, cell: from, radius, padRadius: pad.radius * toCss, coolTime: nodeCoolTime(radius, random) });
      }
    }
  }
  return { joinFrom, joinTo, nodes };
}

// Every separate island of wiring, as an island number per cell (-1 off the
// wiring), and the island count.
function findIslands(grid) {
  const { cols, rows, conductance, lineCells, neighbors } = grid;
  const island = new Int32Array(cols * rows).fill(-1);
  let count = 0;
  const stack = [];
  for (let j = 0; j < lineCells.length; j++) {
    const start = lineCells[j];
    if (conductance[start] < 0.5 || island[start] >= 0) continue;
    island[start] = count;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop();
      for (const offset of neighbors) {
        const q = i + offset;
        if (conductance[q] >= 0.5 && island[q] < 0) {
          island[q] = count;
          stack.push(q);
        }
      }
    }
    count++;
  }
  return { island, count };
}

// Hidden joins between islands, so the light can reach the whole title: every
// island is linked to its nearest neighbor through the gaps (a minimum
// spanning tree, the gaps measured by a breadth-first search out from every
// island at once). Each join gets a node at both ends. Returns the joins' start
// and end cells, in matching order, and the nodes.
function joinIslands(grid, island, islandCount) {
  const { cell, cols, rows, lineCells } = grid;
  const joinFrom = [];
  const joinTo = [];
  const nodes = [];
  const size = cols * rows;
  const owner = new Int32Array(size).fill(-1);
  const distance = new Int32Array(size).fill(-1);
  const origin = new Int32Array(size);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  for (let j = 0; j < lineCells.length; j++) {
    const start = lineCells[j];
    if (island[start] >= 0) {
      owner[start] = island[start];
      distance[start] = 0;
      origin[start] = start;
      queue[tail++] = start;
    }
  }
  const sideways = [-1, 1, -cols, cols];
  while (head < tail) {
    const i = queue[head++];
    for (const offset of sideways) {
      const q = i + offset;
      const qx = q % cols;
      const qy = q / cols | 0;
      if (qx < 1 || qy < 1 || qx > cols - 2 || qy > rows - 2 || distance[q] >= 0) continue;
      distance[q] = distance[i] + 1;
      owner[q] = owner[i];
      origin[q] = origin[i];
      queue[tail++] = q;
    }
  }
  // The shortest gap between each pair of islands that meet, keyed by the pair.
  const shortest = new Map();
  const rightAndDown = [1, cols];
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const a = y * cols + x;
      if (owner[a] < 0) continue;
      for (const offset of rightAndDown) {
        const b = a + offset;
        if (owner[b] < 0 || owner[b] === owner[a]) continue;
        const first = Math.min(owner[a], owner[b]);
        const second = Math.max(owner[a], owner[b]);
        const key = first * islandCount + second;
        const length = distance[a] + distance[b] + 1;
        const known = shortest.get(key);
        if (!known || known[0] > length) shortest.set(key, [length, origin[a], origin[b], first, second]);
      }
    }
  }
  const parent = new Int32Array(islandCount).map((_, i) => i);
  const root = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (const [, a, b, first, second] of [...shortest.values()].sort((p, q) => p[0] - q[0])) {
    const rootA = root(first);
    const rootB = root(second);
    if (rootA === rootB) continue;
    parent[rootA] = rootB;
    joinFrom.push(a, b);
    joinTo.push(b, a);
    for (const end of [a, b]) {
      const random = Math.random();
      nodes.push({ x: (end % cols - 1) * cell + cell / 2, y: ((end / cols | 0) - 1) * cell + cell / 2, cell: end, radius: 4, padRadius: cell * 0.6, coolTime: nodeCoolTime(4, random) });
    }
  }
  return { joinFrom, joinTo, nodes };
}

// Distance along the wiring to the nearest node, as a share: 0 at a node, 1
// from NODE_DISTANCE_CELLS cells away and for wiring no node reaches.
function measureNodeDistance(grid, nodes) {
  const { cols, rows, conductance, lineCells, neighbors } = grid;
  const share = new Float32Array(cols * rows).fill(1);
  const steps = new Int32Array(cols * rows).fill(-1);
  const queue = new Int32Array(cols * rows);
  let head = 0;
  let tail = 0;
  for (const node of nodes) {
    if (steps[node.cell] < 0) {
      steps[node.cell] = 0;
      queue[tail++] = node.cell;
    }
  }
  while (head < tail) {
    const i = queue[head++];
    for (const offset of neighbors) {
      const q = i + offset;
      if (conductance[q] >= 0.5 && steps[q] < 0) {
        steps[q] = steps[i] + 1;
        queue[tail++] = q;
      }
    }
  }
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    if (steps[i] >= 0) share[i] = Math.min(1, steps[i] / NODE_DISTANCE_CELLS);
  }
  return share;
}

// A hash of two integers to [0, 1).
const hash = (a, b) => {
  let x = (Math.imul(a, 374761393) + Math.imul(b, 668265263)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

// A slight variation per cell, from -1 to 1: smooth value noise over the
// title mixed with a fixed value per island.
function measureVariation(grid, island) {
  const { cols, rows, lineCells } = grid;
  const variation = new Float32Array(cols * rows);
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const gx = (i % cols) / NOISE_CELLS;
    const gy = ((i / cols) | 0) / NOISE_CELLS;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const u = smoothstep(gx - x0);
    const w = smoothstep(gy - y0);
    const noise = (hash(x0, y0) * (1 - u) + hash(x0 + 1, y0) * u) * (1 - w) + (hash(x0, y0 + 1) * (1 - u) + hash(x0 + 1, y0 + 1) * u) * w;
    const perIsland = island[i] >= 0 ? hash(island[i], 977) : 0.5;
    variation[i] = (noise * 0.55 + perIsland * 0.45) * 2 - 1;
  }
  return variation;
}

// How long each wire cell holds its heat once the power is cut, in seconds at
// the reference fade. Detail (chip interiors and components) cools fastest,
// traces slower, thick chip outlines slowest. Wire at a node holds its heat
// 2.6 times as long as wire NODE_DISTANCE_CELLS or more from one, so wire
// middles go dark first, and the variation moves each cell by up to 30% either
// way.
function measureCoolTime(grid, nodeDistance, variation) {
  const { cols, rows, lineCells, isTrunk, isChipOutline } = grid;
  const coolTime = new Float32Array(cols * rows);
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const kind = isChipOutline[i] ? 0.3 : isTrunk[i] ? 0.13 : 0.1;
    coolTime[i] = kind * (1 + 1.6 * (1 - nodeDistance[i])) * (1 + 0.3 * variation[i]);
  }
  return coolTime;
}

/**
 * A canvas and its 2D context.
 *
 * @typedef {object} Layer
 * @property {HTMLCanvasElement} canvas
 * @property {CanvasRenderingContext2D} context
 */

/**
 * A scene's canvases. All but `grid`, `halo.half`, `halo.quarter` and the
 * wire glow's are the size of the title's canvas, in device pixels.
 *
 * @typedef {object} Layers
 * @property {Layer} textMask - The letters in white.
 * @property {Layer} lineMask - The wiring cut to the letters.
 * @property {Layer} base - The resting title: letters with their faint lines.
 * @property {{canvas: HTMLCanvasElement, context: CanvasRenderingContext2D,
 *   image: ImageData}} grid - One pixel per grid cell. render() writes the
 *   wires' colors to `image` every frame, and puts it on the canvas on a
 *   redraw.
 * @property {Layer} lit - The frame's lit wires.
 * @property {Layer} nodes - The frame's nodes.
 * @property {?{half: Layer, quarter: Layer, out: Layer}} halo - The halo's
 *   canvases, or null unless the glow look has the `halo` option on.
 * @property {?{half: Layer, quarter: Layer, eighth: Layer, out: Layer,
 *   mask: Layer}} wireGlow - The wire glow's canvases, at half size and
 *   below, or null unless the glow look has the `wire-glow` option on.
 */

/**
 * The glow look's colors.
 *
 * @typedef {object} GlowColors
 * @property {Uint8Array} ramp - 256 [r, g, b] triples, from faint power to
 *   hot.
 * @property {number[]} ember - The [r, g, b] a cooling wire leans toward.
 * @property {string} glint - The CSS color of a glint's outer star.
 * @property {HTMLCanvasElement[]} nodeSprites - A node's soft glow at four
 *   heats, from hot (0) to ember (3).
 * @property {HTMLCanvasElement[]} coreSprites - A cooling node's solid core,
 *   at the same four heats.
 */

/**
 * The color-change look's colors.
 *
 * @typedef {object} ChangeColors
 * @property {number[]} trunk - The [r, g, b] of a lit trunk.
 * @property {number[]} branch - The [r, g, b] of a lit branch.
 * @property {string} node - The CSS color of a lit node.
 */

/**
 * A node: a pad, or one end of a join between islands.
 *
 * @typedef {object} SceneNode
 * @property {number} x - CSS px from the canvas's left edge.
 * @property {number} y - CSS px from the canvas's top edge.
 * @property {number} cell - The grid cell it sits on.
 * @property {number} radius - The glow look's node radius, in CSS px.
 * @property {number} padRadius - The pad's radius, in CSS px.
 * @property {number} coolTime - Seconds it holds its heat at the reference
 *   fade.
 */

/**
 * One build of the title. Its typed arrays are indexed by grid cell,
 * y * cols + x, with a border of one dead cell all round.
 *
 * @typedef {object} Scene
 * @property {string} font - The canvas font the letters are drawn in.
 * @property {string} spacing - The letter spacing, as CSS.
 * @property {{text: string, x: number, y: number}[]} words - Each word and
 *   its baseline's start, in CSS px on the canvas.
 * @property {number} pad - CSS px of room around the text box.
 * @property {number} dpr - Device pixels per CSS px.
 * @property {number} width - The canvas's width in CSS px.
 * @property {number} height - The canvas's height in CSS px.
 * @property {number} boxHeight - The text's height in CSS px.
 * @property {number} deviceWidth - The canvas's width in device pixels.
 * @property {number} deviceHeight - The canvas's height in device pixels.
 * @property {string} look - Which look draws it: `glow` or `color`.
 * @property {GlowColors|ChangeColors} colors - The look's colors.
 * @property {Layers} layers
 * @property {number} cell - CSS px per grid cell.
 * @property {number} cols - Grid columns.
 * @property {number} rows - Grid rows.
 * @property {number} cellCount - cols * rows.
 * @property {Int32Array} neighbors - The eight neighbors of a cell, as index
 *   offsets.
 * @property {Float32Array} conductance - How well each cell conducts, 0 to 1.
 * @property {Int32Array} lineCells - The cells that conduct.
 * @property {Uint8Array} isTrunk - Set on trunk cells.
 * @property {Uint8Array} isChipOutline - Set on chip outline cells.
 * @property {Int32Array} trunkCells - The trunk cells.
 * @property {Int32Array} joinFrom - Each hidden join's start cell.
 * @property {Int32Array} joinTo - Each hidden join's end cell, in the same
 *   order.
 * @property {SceneNode[]} nodes
 * @property {Float32Array} nodeDistance - Distance along the wiring to the
 *   nearest node, as a share from 0 to 1.
 * @property {Float32Array} variation - A slight variation per cell, -1 to 1.
 * @property {Float32Array} coolTime - Seconds each wire cell holds its heat
 *   at the reference fade.
 */

/**
 * Builds one scene of the title from the element's current layout and style.
 * Reads the page's layout and draws only to canvases it creates, so the
 * element's canvas and the current scene are untouched until the engine swaps
 * this one in.
 *
 * @param {object} input
 * @param {HTMLElement} input.host - The <circuit-title> element.
 * @param {HTMLElement} input.box - The shadow box the canvas is placed in.
 * @param {CSSStyleDeclaration} input.style - The host's computed style.
 * @param {Font} input.font - From fontOf(), read when the build started.
 * @param {TileSource} input.tile - The loaded tile, from loadTile().
 * @param {Options} input.options - The element's options.
 * @returns {Scene}
 */
export function createScene({ host, box, style, font, tile, options }) {
  const palette = readPalette(style, options);
  const layout = layoutWords(host, box, style, font.shorthand, font.size, font.cased);
  const cell = layout.width * layout.height > LARGE_TITLE_AREA ? 3 : 2;
  const tileSize = options.tileSize;
  const layerIds = options.layers;
  const lineBitmap = tile.bitmap(tileSize * layout.dpr);
  const gridBitmap = tile.bitmap(tileSize / cell);
  const trunkBitmap = tile.bitmap(tileSize / cell, layerIds.trunks);
  const chipBitmap = tile.bitmap(tileSize / cell, [layerIds.chips], CHIP_OUTLINE_STROKE * tile.size / DESIGN_SIZE);
  const cols = Math.ceil(layout.width / cell) + 2;
  const rows = Math.ceil(layout.height / cell) + 2;
  const colors = palette.look === 'glow' ? glowColors(palette.glow) : changeColors(palette.color, palette.letter);
  const layers = buildLayers(layout, palette, lineBitmap, tileSize, options, cols, rows);

  // The eight neighbors of a cell, as index offsets: sideways first, then
  // diagonals.
  const neighbors = Int32Array.of(-1, 1, -cols, cols, -cols - 1, -cols + 1, cols - 1, cols + 1);
  const grid = { cell, cols, rows, neighbors, ...sampleWiring(layout, gridBitmap, tileSize, cell, cols, rows) };
  Object.assign(grid, markTrunks(layout, trunkBitmap, chipBitmap, tileSize, grid));

  const padJoins = joinPads(tile, tileSize, layout, grid);
  const { island, count } = findIslands(grid);
  const islandJoins = joinIslands(grid, island, count);
  const nodes = padJoins.nodes.concat(islandJoins.nodes);
  const nodeDistance = measureNodeDistance(grid, nodes);
  const variation = measureVariation(grid, island);

  return {
    ...layout,
    look: palette.look,
    colors,
    layers,
    ...grid,
    cellCount: cols * rows,
    joinFrom: Int32Array.from(padJoins.joinFrom.concat(islandJoins.joinFrom)),
    joinTo: Int32Array.from(padJoins.joinTo.concat(islandJoins.joinTo)),
    nodes,
    nodeDistance,
    variation,
    coolTime: measureCoolTime(grid, nodeDistance, variation),
  };
}
