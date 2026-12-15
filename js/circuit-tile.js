// The circuit tile for <circuit-title>: reads the tile's SVG and draws it, or
// some of its layers, to square bitmaps of white lines on transparency. The
// SVG is drawn with canvas commands, never as an image, so every canvas it
// touches stays readable with getImageData() in every browser.

const XLINK = 'http://www.w3.org/1999/xlink';

/**
 * The tile width, in tile units, that sizes given in tile units are written
 * for. A size is scaled by the tile's own width over this one. A tile with
 * neither a viewBox nor a width is taken to be this wide.
 */
export const DESIGN_SIZE = 1200;

// Circles in the pad layer smaller than this radius, in design units, are not
// taken as pads.
const MIN_PAD_RADIUS = 3;

// SVG's initial values for the presentation attributes the drawing reads.
const SVG_DEFAULTS = { fill: '#000', stroke: 'none', strokeWidth: '1', lineCap: 'butt', lineJoin: 'miter' };

/**
 * A canvas of the given size, at least one pixel each way.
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

// The color a fill or stroke is drawn in. White paint is paper, drawn black so
// that the bitmap's final pass turns it transparent over any line beneath it;
// any other paint is line, drawn white.
const inkOf = (paint) => {
  if (!paint || paint === 'none') return null;
  const value = paint.toLowerCase();
  return value === '#fff' || value === '#ffffff' || value === 'white' ? '#000' : '#fff';
};

// The id a <use> element points at.
const targetId = (use) => (use.getAttribute('href') || use.getAttributeNS(XLINK, 'href') || '').slice(1);

function applyTransform(context, transform) {
  for (const match of transform.matchAll(/(\w+)\(([^)]*)\)/g)) {
    const args = match[2].split(/[\s,]+/).filter(Boolean).map(Number);
    const kind = match[1];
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

// The outline of one SVG shape element as a Path2D, or null for an element
// that is not a shape or has no area to draw.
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
 * One parsed tile. A tile laid out as <use> copies of layer groups is drawn a
 * group at a time, so a bitmap can show only some layers; a tile without them
 * is one layer.
 */
class TileSource {
  /**
   * @param {string} text - The tile's SVG source.
   * @param {LayerIds} layers - Only `pads` is read: the id of the group whose
   *   circles are pads.
   * @throws {Error} When the text is not an SVG document.
   */
  constructor(text, layers) {
    const svg = new DOMParser().parseFromString(text.trim(), 'image/svg+xml').documentElement;
    if (!svg || svg.localName !== 'svg') throw new Error('the tile is not a valid SVG');
    this.svg = svg;
    this.byId = {};
    for (const element of svg.querySelectorAll('[id]')) this.byId[element.id] = element;
    // Bitmaps already drawn, by size, layers and least stroke width. Entries
    // stay as long as this tile does.
    this.bitmaps = new Map();
    const viewBox = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    /** The tile's width in tile units. */
    this.size = viewBox.length === 4 && viewBox[2] > 0 ? viewBox[2] : (parseFloat(svg.getAttribute('width')) || DESIGN_SIZE);
    this.copies = [...svg.children].filter((child) => child.localName === 'use' && this.byId[targetId(child)]);
    /**
     * Pad centers folded into one tile, one per spot, with their radii, in
     * tile units: power can jump from a pad to a nearby wire.
     *
     * @type {{x: number, y: number, radius: number}[]}
     */
    this.pads = [];
    const size = this.size;
    const seen = new Set();
    const padLayer = this.byId[layers.pads];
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

  // Draws an element and its children, each inheriting the presentation
  // attributes it does not set. With minStroke, only strokes whose
  // stroke-width attribute is at least minStroke are drawn, and no fills. The
  // comparison is with the attribute as written, in the user units of the
  // element it applies to, before any transform.
  draw(context, element, inherited, minStroke) {
    const tag = element.localName;
    if (tag === 'defs' || tag === 'metadata' || tag === 'title' || tag === 'desc' || tag === 'style') return;
    const attr = (name) => element.getAttribute(name);
    const style = {
      fill: attr('fill') ?? inherited.fill,
      stroke: attr('stroke') ?? inherited.stroke,
      strokeWidth: attr('stroke-width') ?? inherited.strokeWidth,
      lineCap: attr('stroke-linecap') ?? inherited.lineCap,
      lineJoin: attr('stroke-linejoin') ?? inherited.lineJoin,
    };
    context.save();
    const transform = attr('transform');
    if (transform) applyTransform(context, transform);
    if (tag === 'use') {
      const target = this.byId[targetId(element)];
      context.translate(+attr('x') || 0, +attr('y') || 0);
      if (target) this.draw(context, target, style, minStroke);
    } else if (tag === 'g' || tag === 'svg' || tag === 'symbol') {
      for (const child of element.children) this.draw(context, child, style, minStroke);
    } else {
      const path = shapePath(element, tag);
      if (path && !(minStroke && +style.strokeWidth < minStroke)) {
        const fill = minStroke ? null : inkOf(style.fill);
        const stroke = inkOf(style.stroke);
        if (fill && tag !== 'line') {
          context.fillStyle = fill;
          context.fill(path);
        }
        if (stroke && +style.strokeWidth > 0) {
          context.strokeStyle = stroke;
          context.lineWidth = +style.strokeWidth;
          context.lineCap = style.lineCap;
          context.lineJoin = style.lineJoin;
          context.stroke(path);
        }
      }
    }
    context.restore();
  }

  /**
   * A square bitmap of the tile: white lines on transparency, paper erasing
   * the lines it covers. Bitmaps are cached, so the returned canvas is shared
   * and must not be drawn on.
   *
   * @param {number} size - Width in pixels, rounded to a multiple of 8 and
   *   kept between 32 and 1600.
   * @param {string[]} [layerIds] - Only the layer groups with these ids. A
   *   tile without layer groups then gives an empty bitmap.
   * @param {number} [minStroke] - Only strokes whose stroke-width attribute is
   *   at least this, compared in the user units of the element the attribute
   *   is on; no fills.
   * @returns {HTMLCanvasElement}
   */
  bitmap(size, layerIds, minStroke) {
    const px = Math.max(32, Math.min(1600, Math.round(size / 8) * 8));
    const key = px + (layerIds ? ':' + layerIds.join(',') : '') + (minStroke ? '>' + minStroke : '');
    if (this.bitmaps.has(key)) return this.bitmaps.get(key);
    const tileSize = this.size;
    const scale = px / tileSize;
    const canvas = createCanvas(px, px);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (this.copies.length) {
      // Each group is drawn into a scratch canvas a quarter wider than the
      // tile, so a group can reach an eighth of a tile past each edge, then
      // stamped at each copy. Consecutive copies of one group share a drawing.
      const margin = tileSize / 8 * scale;
      const scratchSize = Math.ceil(tileSize * 1.25 * scale);
      const scratch = createCanvas(scratchSize, scratchSize);
      const scratchContext = scratch.getContext('2d');
      let drawn = '';
      for (const copy of this.copies) {
        const id = targetId(copy);
        if (layerIds && !layerIds.includes(id)) continue;
        if (id !== drawn) {
          drawn = id;
          scratchContext.setTransform(1, 0, 0, 1, 0, 0);
          scratchContext.clearRect(0, 0, scratchSize, scratchSize);
          scratchContext.setTransform(scale, 0, 0, scale, margin, margin);
          this.draw(scratchContext, this.byId[id], SVG_DEFAULTS, minStroke || 0);
        }
        const x = Math.round((+copy.getAttribute('x') || 0) * scale - margin);
        const y = Math.round((+copy.getAttribute('y') || 0) * scale - margin);
        context.drawImage(scratch, x, y);
      }
      // Releases the scratch canvas's pixels without waiting for garbage
      // collection.
      scratch.width = scratch.height = 1;
    } else if (!layerIds) {
      context.setTransform(scale, 0, 0, scale, 0, 0);
      this.draw(context, this.svg, SVG_DEFAULTS, minStroke || 0);
      context.setTransform(1, 0, 0, 1, 0, 0);
    }
    // White lines keep their coverage as alpha; black paper becomes clear.
    const image = context.getImageData(0, 0, px, px);
    const data = image.data;
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i] * data[i + 3] / 255;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = alpha;
    }
    context.putImageData(image, 0, 0);
    this.bitmaps.set(key, canvas);
    return canvas;
  }
}

// Parsed tiles, a promise of a TileSource for each address and set of layer
// names, shared by every title on the page. An entry whose fetch fails is
// removed when it fails, so the next build fetches the tile again; every other
// entry stays for the life of the page.
const tiles = new Map();

const tileKey = (url, layers) => url + '|' + JSON.stringify(layers);

/**
 * The tile at an address, fetched and parsed once per page for each set of
 * layer names.
 *
 * @param {string} url - The tile's address, or a key from registerTileText().
 * @param {LayerIds} layers - Ids of the tile's layer groups.
 * @returns {Promise<TileSource>} Rejects when the fetch fails, the response is
 *   not OK, or the text is not an SVG.
 */
export function loadTile(url, layers) {
  const key = tileKey(url, layers);
  if (!tiles.has(key)) {
    tiles.set(key, fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`couldn't load the tile (${response.status})`);
        return response.text();
      })
      .then((text) => new TileSource(text, layers))
      .catch((error) => {
        tiles.delete(key);
        throw error;
      }));
  }
  return tiles.get(key);
}

// An id for each tile given as text, which makes its key in `tiles`. Entries
// stay for the life of the page.
const textIds = new Map();

/**
 * Makes a tile given as SVG text loadable through loadTile(), with no fetch.
 *
 * @param {string} text - The tile's SVG source.
 * @param {LayerIds} layers
 * @returns {string} The key to pass to loadTile() as its address. Equal texts
 *   get equal keys.
 */
export function registerTileText(text, layers) {
  if (!textIds.has(text)) textIds.set(text, textIds.size + 1);
  const url = 'inline:' + textIds.get(text);
  const key = tileKey(url, layers);
  if (!tiles.has(key)) tiles.set(key, Promise.resolve().then(() => new TileSource(text, layers)));
  return url;
}
