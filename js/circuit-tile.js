// Reads the circuit tile's SVG and draws it, or some of its layers, to square
// bitmaps. It is drawn with canvas commands, never as an image, which keeps
// the canvases readable with getImageData() in every browser.

const XLINK = 'http://www.w3.org/1999/xlink';

/**
 * The tile width that sizes in design units are written for, and the width of
 * a tile that gives none.
 */
export const DESIGN_SIZE = 1200;

// In design units; smaller circles in the pad layer are not pads.
const MIN_PAD_RADIUS = 3;

// Pixels converted to alpha between pauses.
const BAND_PIXELS = 1 << 17;

// SVG's initial values.
const SVG_DEFAULTS = { fill: '#000', stroke: 'none', strokeWidth: '1', lineCap: 'butt', lineJoin: 'miter' };

/**
 * A canvas of the given size, at least 1 by 1.
 *
 * @param {number} width
 * @param {number} height
 * @returns {HTMLCanvasElement}
 */
export function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  return canvas;
}

// White paint is drawn black, which the final pass turns transparent over any
// line beneath it; any other paint is drawn white.
const inkOf = (paint) => {
  if (!paint || paint === 'none') return null;
  const value = paint.toLowerCase();
  return value === '#fff' || value === '#ffffff' || value === 'white' ? '#000' : '#fff';
};

const targetId = (use) => (use.getAttribute('href') || use.getAttributeNS(XLINK, 'href') || '').slice(1);

// As [name, numbers] steps, in order.
function parseTransform(transform) {
  const steps = [];
  for (const match of transform.matchAll(/(\w+)\(([^)]*)\)/g)) steps.push([match[1], match[2].split(/[\s,]+/).filter(Boolean).map(Number)]);
  return steps;
}

// skewX and skewY are not supported.
function applyTransform(context, steps) {
  for (const [kind, args] of steps) {
    if (kind === 'translate') {
      context.translate(args[0], args[1] || 0);
    } else if (kind === 'rotate') {
      if (args.length === 3) {
        context.translate(args[1], args[2]);
        context.rotate(args[0] * Math.PI / 180);
        context.translate(-args[1], -args[2]);
      } else {
        context.rotate(args[0] * Math.PI / 180);
      }
    } else if (kind === 'scale') {
      context.scale(args[0], args.length > 1 ? args[1] : args[0]);
    } else if (kind === 'matrix') {
      context.transform(args[0], args[1], args[2], args[3], args[4], args[5]);
    }
  }
}

// Null for a rect with no size, or an element that is not a shape.
function shapePath(element, tag) {
  const attr = (name) => element.getAttribute(name);
  const number = (name) => +attr(name) || 0;
  const path = new Path2D();
  if (tag === 'rect') {
    const x = number('x');
    const y = number('y');
    const width = number('width');
    const height = number('height');
    const radius = Math.min(number('rx') || number('ry'), width / 2, height / 2);
    if (!(width > 0 && height > 0)) return null;
    path.moveTo(x + radius, y);
    path.arcTo(x + width, y, x + width, y + height, radius);
    path.arcTo(x + width, y + height, x, y + height, radius);
    path.arcTo(x, y + height, x, y, radius);
    path.arcTo(x, y, x + width, y, radius);
    path.closePath();
    return path;
  }
  if (tag === 'circle') {
    path.arc(number('cx'), number('cy'), number('r'), 0, Math.PI * 2);
    return path;
  }
  if (tag === 'ellipse') {
    path.ellipse(number('cx'), number('cy'), number('rx'), number('ry'), 0, 0, Math.PI * 2);
    return path;
  }
  if (tag === 'line') {
    path.moveTo(number('x1'), number('y1'));
    path.lineTo(number('x2'), number('y2'));
    return path;
  }
  if (tag === 'path') return new Path2D(attr('d') || '');
  if (tag === 'polyline' || tag === 'polygon') {
    const points = (attr('points') || '').trim().split(/[\s,]+/).map(Number);
    for (let i = 0; i + 1 < points.length; i += 2) {
      if (i) path.lineTo(points[i], points[i + 1]);
      else path.moveTo(points[i], points[i + 1]);
    }
    if (tag === 'polygon') path.closePath();
    return path;
  }
  return null;
}

/**
 * A drawable element, built once so that later draws do not read the SVG.
 *
 * @typedef {object} Shape
 * @property {string} tag
 * @property {?Array<[string, number[]]>} transform - From parseTransform().
 * @property {?number[]} offset - A <use> element's [x, y].
 * @property {Shape[]} children
 * @property {?Path2D} path
 * @property {?string} fill - From inkOf().
 * @property {?string} stroke - From inkOf().
 * @property {number} strokeWidth - NaN when the attribute is not a plain
 *   number.
 * @property {string} lineCap
 * @property {string} lineJoin
 */

// With minStroke, draws only strokes at least that wide, and no fills.
function drawShape(context, shape, minStroke) {
  context.save();
  if (shape.transform) applyTransform(context, shape.transform);
  if (shape.offset) context.translate(shape.offset[0], shape.offset[1]);
  for (const child of shape.children) drawShape(context, child, minStroke);
  if (shape.path && !(minStroke && shape.strokeWidth < minStroke)) {
    const fill = minStroke ? null : shape.fill;
    if (fill && shape.tag !== 'line') {
      context.fillStyle = fill;
      context.fill(shape.path);
    }
    if (shape.stroke && shape.strokeWidth > 0) {
      context.strokeStyle = shape.stroke;
      context.lineWidth = shape.strokeWidth;
      context.lineCap = shape.lineCap;
      context.lineJoin = shape.lineJoin;
      context.stroke(shape.path);
    }
  }
  context.restore();
}

/**
 * One parsed tile. A tile laid out as <use> copies of layer groups is drawn a
 * group at a time, and nothing outside the copies is drawn; any other tile is
 * one layer.
 */
class TileSource {
  #svg;
  #byId = {};
  // The root's <use> children.
  #copies;
  // By element.
  #shapes = new Map();
  // Finished or part drawn, by size, layers and least stroke width.
  #bitmaps = new Map();

  /**
   * @param {string} text - The tile's SVG source.
   * @param {LayerIds} layers - Only `pads` is read.
   * @throws {Error} When the text is not an SVG document.
   */
  constructor(text, layers) {
    const svg = new DOMParser().parseFromString(text.trim(), 'image/svg+xml').documentElement;
    if (!svg || svg.localName !== 'svg') throw new Error('the tile is not a valid SVG');
    this.#svg = svg;
    for (const element of svg.querySelectorAll('[id]')) this.#byId[element.id] = element;
    const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    /** The tile's width in tile units. */
    this.size = viewBox.length === 4 && viewBox[2] > 0 ? viewBox[2] : (parseFloat(svg.getAttribute('width')) || DESIGN_SIZE);
    this.#copies = [...svg.children].filter((child) => child.localName === 'use' && this.#byId[targetId(child)]);
    /**
     * Pad centers folded into one tile, one per spot, in tile units.
     *
     * @type {{x: number, y: number, radius: number}[]}
     */
    this.pads = [];
    const size = this.size;
    const seen = new Set();
    const padLayer = this.#byId[layers.pads];
    if (padLayer) {
      for (const circle of padLayer.querySelectorAll('circle')) {
        const radius = +circle.getAttribute('r');
        if (radius < MIN_PAD_RADIUS * size / DESIGN_SIZE) continue;
        const x = ((+circle.getAttribute('cx')) % size + size) % size;
        const y = ((+circle.getAttribute('cy')) % size + size) % size;
        const key = Math.round(x) + ',' + Math.round(y);
        if (!seen.has(key)) {
          seen.add(key);
          this.pads.push({ x, y, radius });
        }
      }
    }
  }

  // Null for an element that is never drawn.
  #build(element, inherited) {
    const tag = element.localName;
    if (tag === 'defs' || tag === 'metadata' || tag === 'title' || tag === 'desc' || tag === 'style') return null;
    const attr = (name) => element.getAttribute(name);
    const style = {
      fill: attr('fill') ?? inherited.fill,
      stroke: attr('stroke') ?? inherited.stroke,
      strokeWidth: attr('stroke-width') ?? inherited.strokeWidth,
      lineCap: attr('stroke-linecap') ?? inherited.lineCap,
      lineJoin: attr('stroke-linejoin') ?? inherited.lineJoin,
    };
    const transform = attr('transform');
    /** @type {Shape} */
    const shape = {
      tag,
      transform: transform ? parseTransform(transform) : null,
      offset: null,
      children: [],
      path: null,
      fill: inkOf(style.fill),
      stroke: inkOf(style.stroke),
      strokeWidth: +style.strokeWidth,
      lineCap: style.lineCap,
      lineJoin: style.lineJoin,
    };
    const add = (child) => {
      const built = this.#build(child, style);
      if (built) shape.children.push(built);
    };
    if (tag === 'use') {
      const target = this.#byId[targetId(element)];
      shape.offset = [+attr('x') || 0, +attr('y') || 0];
      if (target) add(target);
    } else if (tag === 'g' || tag === 'svg' || tag === 'symbol') {
      for (const child of element.children) add(child);
    } else {
      shape.path = shapePath(element, tag);
    }
    return shape;
  }

  #draw(context, element, minStroke) {
    if (!this.#shapes.has(element)) this.#shapes.set(element, this.#build(element, SVG_DEFAULTS));
    const shape = this.#shapes.get(element);
    if (shape) drawShape(context, shape, minStroke);
  }

  /**
   * A square bitmap of the tile, white lines on transparency, drawn a piece at
   * a time so the caller can let the browser run in between. Bitmaps are
   * cached, finished or not, so a later call carries on where a stopped one
   * left off. The canvas is shared: callers must not draw on it.
   *
   * @param {number} size - In pixels, rounded to a multiple of 8, from 32 to
   *   1600.
   * @param {string[]} [layerIds] - Only these layer groups; a tile without
   *   groups gives an empty bitmap.
   * @param {number} [minStroke] - Only strokes at least this wide as written,
   *   before any transform; no fills.
   * @returns {Generator<void, HTMLCanvasElement>} Pauses before each piece.
   */
  *bitmap(size, layerIds, minStroke) {
    const px = Math.max(32, Math.min(1600, Math.round(size / 8) * 8));
    const key = px + (layerIds ? ':' + layerIds.join(',') : '') + (minStroke ? '>' + minStroke : '');
    if (!this.#bitmaps.has(key)) this.#bitmaps.set(key, { canvas: null, pieces: this.#drawBitmap(px, layerIds, minStroke) });
    const bitmap = this.#bitmaps.get(key);
    while (!bitmap.canvas) {
      let piece;
      try {
        piece = bitmap.pieces.next();
      } catch (error) {
        // A generator that threw cannot resume, so the next call starts again.
        this.#bitmaps.delete(key);
        throw error;
      }
      if (piece.done) return (bitmap.canvas = piece.value);
      yield;
    }
    return bitmap.canvas;
  }

  *#drawBitmap(px, layerIds, minStroke) {
    const tileSize = this.size;
    const scale = px / tileSize;
    const canvas = createCanvas(px, px);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (this.#copies.length) {
      // Each group is drawn on a scratch canvas with an eighth of a tile's
      // margin, for lines that cross the edge, then stamped at each copy. A
      // group is one piece: in Chromium, splitting it across tasks changes its
      // pixels.
      const margin = tileSize / 8 * scale;
      const scratchSize = Math.ceil(tileSize * 1.25 * scale);
      const scratch = createCanvas(scratchSize, scratchSize);
      const scratchContext = scratch.getContext('2d');
      let drawn = '';
      for (const copy of this.#copies) {
        const id = targetId(copy);
        if (layerIds && !layerIds.includes(id)) continue;
        if (id !== drawn) {
          yield;
          drawn = id;
          scratchContext.setTransform(1, 0, 0, 1, 0, 0);
          scratchContext.clearRect(0, 0, scratchSize, scratchSize);
          scratchContext.setTransform(scale, 0, 0, scale, margin, margin);
          this.#draw(scratchContext, this.#byId[id], minStroke || 0);
        }
        const x = Math.round((+copy.getAttribute('x') || 0) * scale - margin);
        const y = Math.round((+copy.getAttribute('y') || 0) * scale - margin);
        context.drawImage(scratch, x, y);
      }
      // Frees the pixels without waiting for garbage collection.
      scratch.width = scratch.height = 1;
    } else if (!layerIds) {
      yield;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      this.#draw(context, this.#svg, minStroke || 0);
      context.setTransform(1, 0, 0, 1, 0, 0);
    }
    // White lines keep their coverage as alpha; black becomes clear.
    const image = context.getImageData(0, 0, px, px);
    const data = image.data;
    for (let start = 0; start < data.length; start += BAND_PIXELS * 4) {
      yield;
      const end = Math.min(data.length, start + BAND_PIXELS * 4);
      for (let i = start; i < end; i += 4) {
        const alpha = data[i] * data[i + 3] / 255;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  }
}

// Promises by address and layer names, shared by every title on the page. A
// failed one stays until a new fetch or registration replaces it.
const tiles = new Map();
const failed = new WeakSet();

const tileKey = (url, layers) => url + '|' + JSON.stringify(layers);

function keep(key, tile) {
  const kept = tile.catch((error) => {
    failed.add(kept);
    throw error;
  });
  tiles.set(key, kept);
}

const usable = (key) => tiles.has(key) && !failed.has(tiles.get(key));

/**
 * Loads a tile, once per page for each set of layer names. After a failure,
 * the next call fetches again.
 *
 * @param {string} url - An address, or a key from registerTileText(), which is
 *   never fetched.
 * @param {LayerIds} layers
 * @returns {Promise<TileSource>} Rejects when the tile cannot be fetched or
 *   parsed, or the key is not registered with these layers.
 */
export function loadTile(url, layers) {
  const key = tileKey(url, layers);
  if (url.startsWith(INLINE)) return tiles.get(key) ?? Promise.reject(new Error(`no tile registered as ${url}`));
  if (!usable(key)) {
    keep(key, fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`couldn't load the tile (${response.status})`);
        return response.text();
      })
      .then((text) => new TileSource(text, layers)));
  }
  return tiles.get(key);
}

// The start of every key from registerTileText().
const INLINE = 'inline:';

// An id for each registered text.
const textIds = new Map();

/**
 * Makes a tile given as SVG text loadable through loadTile().
 *
 * @param {string} text
 * @param {LayerIds} layers
 * @returns {string} The key for loadTile(); equal texts get equal keys.
 */
export function registerTileText(text, layers) {
  if (!textIds.has(text)) textIds.set(text, textIds.size + 1);
  const url = INLINE + textIds.get(text);
  const key = tileKey(url, layers);
  if (!usable(key)) keep(key, Promise.resolve().then(() => new TileSource(text, layers)));
  return url;
}
