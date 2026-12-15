// Draws one frame of a <circuit-title> scene from the simulation's state, in
// one of two looks. Dark letters get the glow look: light added along the
// wires, with a halo, a wire glow, glowing nodes and glints. Light letters get
// the color-change look: the lit wires and nodes turn the --circuit-color,
// following the same spread and timing, with nothing added around them.
//
// Drawing also advances the parts of the simulation that depend on the drawn
// frame: each wire's drawn brightness on every call of render(), and the
// nodes' heat and the glints' ages on every call that draws. The glow look
// skips the drawing, and those two with it, on a frame where nothing changed.

import { smoothstep } from './circuit-scene.js';
import { updateNodeHeat } from './circuit-sim.js';

// A wire eases in over this many milliseconds after it lights.
const RISE_MS = 320;
// In the glow look, a wire flickers as it strikes: its brightness is scaled
// by each of these in turn, FLICKER_STEP_MS apiece.
const FLICKER = [0.25, 1, 0.4, 0.95, 0.55, 1];
const FLICKER_STEP_MS = 36;
const FLICKER_MS = FLICKER.length * FLICKER_STEP_MS;
// A wire whose drawn brightness changes by more than this, or in the
// color-change look a node whose brightness or size does, redraws the canvas.
// A wire below it is not drawn.
const MIN_CHANGE = 0.002;
// Nodes below this brightness are not drawn.
const NODE_MIN = 0.02;

// The share of a wire's rise done `age` milliseconds after it lit.
function riseShare(age) {
  if (age >= RISE_MS) return 1;
  return smoothstep(age < 0 ? 0 : age / RISE_MS);
}

/**
 * Draws a frame onto the title's canvas. Writes every wire's drawn brightness
 * to sim.shown, then redraws the canvas unless nothing visible moved and
 * frameState.redraw is false, and clears frameState.redraw when it redraws.
 *
 * It also changes the simulation. In the glow look, a redraw ages the glints
 * and removes the spent ones, and, with the `nodes` option on and nodes in
 * the scene, updates each node's heat and sim.maxNodeBrightness. In the
 * color-change look, every frame empties sim.glints and resets
 * sim.maxNodeBrightness, and with the `nodes` option on updates each node's
 * heat and sim.maxNodeBrightness. isAtRest() reads sim.maxNodeBrightness.
 *
 * @param {CanvasRenderingContext2D} context - The 2D context of the title's
 *   canvas.
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {Fade} fade
 * @param {Options} options
 * @param {FrameState} frameState
 */
export function render(context, scene, sim, fade, options, frameState) {
  if (scene.look === 'glow') renderGlow(context, scene, sim, fade, options, frameState);
  else renderColorChange(context, scene, sim, fade, options, frameState);
}

// The glow look.
function renderGlow(context, scene, sim, fade, options, frameState) {
  const { lineCells, isTrunk, layers, colors, cell, cols, rows, dpr, deviceWidth, deviceHeight } = scene;
  const { brightness, litAt, shown } = sim;
  const { now, level } = frameState;
  const { ramp, ember } = colors;
  const pixels = layers.grid.image.data;
  const flicker = !frameState.reduceMotion;
  let changed = false;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const wire = brightness[i];
    const trunk = isTrunk[i];
    let drawn = 0;
    if (wire > MIN_CHANGE) {
      const age = now - litAt[i];
      let rise = riseShare(age);
      if (flicker && age < FLICKER_MS && age >= 0) rise *= FLICKER[(age / FLICKER_STEP_MS) | 0];
      drawn = wire * rise;
    }
    if (!changed && (drawn - shown[i] > MIN_CHANGE || shown[i] - drawn > MIN_CHANGE)) changed = true;
    shown[i] = drawn;
    // Color and opacity follow brightness, trunks drawn brighter than
    // branches. Branches, and wires below the lit level, lean toward the
    // ember color.
    const value = drawn * (trunk ? 0.84 : 0.5);
    const rampIndex = (value > 1.15 ? 255 : value * 222 | 0) * 3;
    const alpha = value * 340;
    const toEmber = Math.max(wire > MIN_CHANGE && wire < level ? (1 - wire / level) * 0.75 : 0, trunk ? 0 : 0.32);
    const pixel = i * 4;
    if (toEmber > 0) {
      pixels[pixel] = ramp[rampIndex] + (ember[0] - ramp[rampIndex]) * toEmber;
      pixels[pixel + 1] = ramp[rampIndex + 1] + (ember[1] - ramp[rampIndex + 1]) * toEmber;
      pixels[pixel + 2] = ramp[rampIndex + 2] + (ember[2] - ramp[rampIndex + 2]) * toEmber;
    } else {
      pixels[pixel] = ramp[rampIndex];
      pixels[pixel + 1] = ramp[rampIndex + 1];
      pixels[pixel + 2] = ramp[rampIndex + 2];
    }
    pixels[pixel + 3] = alpha > 255 ? 255 : alpha;
  }
  if (!changed && !frameState.redraw && !sim.glints.length && (sim.powered || sim.maxNodeBrightness < NODE_MIN)) return;
  frameState.redraw = false;

  const grid = layers.grid;
  grid.context.putImageData(grid.image, 0, 0);
  // The grid has one pixel per cell and a border of one cell, so it is drawn
  // scaled up by the cell size and shifted out by one cell.
  const offset = -cell * dpr;
  const scale = cell * dpr;
  const halo = layers.halo;
  if (options.halo && halo) drawHalo(scene, offset, scale);
  const lit = layers.lit;
  lit.context.globalCompositeOperation = 'source-over';
  lit.context.clearRect(0, 0, deviceWidth, deviceHeight);
  lit.context.drawImage(grid.canvas, offset, offset, cols * scale, rows * scale);
  lit.context.globalCompositeOperation = 'destination-in';
  lit.context.drawImage(layers.lineMask.canvas, 0, 0);

  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
  context.clearRect(0, 0, deviceWidth, deviceHeight);
  context.drawImage(layers.base.canvas, 0, 0);
  if (options.halo && halo) {
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 1;
    context.drawImage(halo.out.canvas, 0, 0);
  }
  context.globalCompositeOperation = 'lighter';
  if (options.wireGlow && layers.wireGlow) drawWireGlow(context, scene);
  context.globalAlpha = 0.85;
  context.drawImage(lit.canvas, 0, 0);
  context.globalAlpha = 1;
  if (options.nodes && scene.nodes.length) drawGlowingNodes(context, scene, sim, fade, frameState);
  context.globalCompositeOperation = 'source-over';
  drawGlints(context, scene, sim, frameState);
}

// A wide soft halo, drawn to the halo layer's `out` canvas: the grid halved
// and quartered, then stretched back up by the grid's `scale` and shifted by
// its `offset`, and cut to the letters.
function drawHalo(scene, offset, scale) {
  const { layers, cols, rows, deviceWidth, deviceHeight } = scene;
  const { half, quarter, out } = layers.halo;
  half.context.clearRect(0, 0, half.canvas.width, half.canvas.height);
  half.context.drawImage(layers.grid.canvas, 0, 0, cols / 2, rows / 2);
  quarter.context.clearRect(0, 0, quarter.canvas.width, quarter.canvas.height);
  quarter.context.drawImage(half.canvas, 0, 0, half.canvas.width / 2, half.canvas.height / 2);
  out.context.globalCompositeOperation = 'source-over';
  out.context.clearRect(0, 0, deviceWidth, deviceHeight);
  out.context.globalAlpha = 0.9;
  out.context.drawImage(quarter.canvas, offset, offset, quarter.canvas.width * 4 * scale, quarter.canvas.height * 4 * scale);
  out.context.globalAlpha = 0.55;
  out.context.drawImage(half.canvas, offset, offset, half.canvas.width * 2 * scale, half.canvas.height * 2 * scale);
  out.context.globalAlpha = 1;
  out.context.globalCompositeOperation = 'destination-in';
  out.context.drawImage(layers.textMask.canvas, 0, 0);
}

// A glow a few pixels wide around each lit wire, added to the frame: the lit
// wires halved three times, the quarter and eighth sizes laid back together at
// half resolution, cut to the letters, and stretched over the canvas. Leaves
// the frame's context compositing with 'lighter'.
function drawWireGlow(context, scene) {
  const { layers, deviceWidth, deviceHeight } = scene;
  const { half, quarter, eighth, out, mask } = layers.wireGlow;
  half.context.clearRect(0, 0, half.canvas.width, half.canvas.height);
  half.context.drawImage(layers.lit.canvas, 0, 0, deviceWidth / 2, deviceHeight / 2);
  quarter.context.clearRect(0, 0, quarter.canvas.width, quarter.canvas.height);
  quarter.context.drawImage(half.canvas, 0, 0, half.canvas.width / 2, half.canvas.height / 2);
  eighth.context.clearRect(0, 0, eighth.canvas.width, eighth.canvas.height);
  eighth.context.drawImage(quarter.canvas, 0, 0, quarter.canvas.width / 2, quarter.canvas.height / 2);
  out.context.globalCompositeOperation = 'source-over';
  out.context.clearRect(0, 0, out.canvas.width, out.canvas.height);
  out.context.globalAlpha = 1;
  out.context.drawImage(quarter.canvas, 0, 0, quarter.canvas.width * 2, quarter.canvas.height * 2);
  out.context.globalAlpha = 0.9;
  out.context.drawImage(eighth.canvas, 0, 0, eighth.canvas.width * 4, eighth.canvas.height * 4);
  out.context.globalAlpha = 1;
  out.context.globalCompositeOperation = 'destination-in';
  out.context.drawImage(mask.canvas, 0, 0);
  context.globalCompositeOperation = 'lighter';
  context.globalAlpha = 0.55;
  context.drawImage(out.canvas, 0, 0, deviceWidth, deviceHeight);
}

// The share of a glowing node's own brightness it shows while its wire is
// fully lit; it brightens as the wire fades, standing in for the pad ring and
// wire glow it loses, so it looks the same strength until its final shrink.
const NODE_SHARE_ON_LIT_WIRE = 0.55;

// Pads and the ends of hidden joins glow as soft dots, brighter than the
// lines. A cooling node also gets a small solid core, which keeps the spark
// crisp as it shrinks.
function drawGlowingNodes(context, scene, sim, fade, frameState) {
  const { nodes, layers, colors, dpr, deviceWidth, deviceHeight } = scene;
  const { nodeSprites, coreSprites } = colors;
  const { shown } = sim;
  const level = frameState.level;
  const target = layers.nodes;
  const nodeContext = target.context;
  nodeContext.globalCompositeOperation = 'source-over';
  nodeContext.clearRect(0, 0, deviceWidth, deviceHeight);
  let any = false;
  sim.maxNodeBrightness = 0;
  for (let k = 0; k < nodes.length; k++) {
    const node = nodes[k];
    const state = sim.nodes[k];
    const wire = shown[node.cell];
    updateNodeHeat(node, state, wire, sim, fade, frameState);
    if (state.brightness < NODE_MIN || state.size < 0.01) continue;
    any = true;
    if (state.brightness > sim.maxNodeBrightness) sim.maxNodeBrightness = state.brightness;
    const strength = Math.min(1, state.brightness / level);
    const wireFaded = 1 - Math.min(1, wire / level);
    const alpha = Math.min(1, strength * (NODE_SHARE_ON_LIT_WIRE + (1 - NODE_SHARE_ON_LIT_WIRE) * wireFaded * 1.15));
    nodeContext.globalAlpha = alpha;
    const radius = node.radius * dpr * state.size;
    nodeContext.drawImage(nodeSprites[state.heat], node.x * dpr - radius, node.y * dpr - radius, radius * 2, radius * 2);
    if (state.cooling) {
      const coreRadius = 1.8 * dpr * Math.min(1, state.size / 0.8);
      nodeContext.globalAlpha = alpha;
      nodeContext.drawImage(coreSprites[state.heat], node.x * dpr - coreRadius, node.y * dpr - coreRadius, coreRadius * 2, coreRadius * 2);
    }
  }
  if (any) {
    nodeContext.globalAlpha = 1;
    nodeContext.globalCompositeOperation = 'destination-in';
    nodeContext.drawImage(layers.textMask.canvas, 0, 0);
    context.globalCompositeOperation = 'lighter';
    context.globalAlpha = 1;
    context.drawImage(target.canvas, 0, 0);
    context.globalAlpha = 1;
  }
}

// A four-pointed star of radius `size`, centered on the origin.
function drawStar(context, size) {
  context.beginPath();
  context.moveTo(0, -size);
  context.quadraticCurveTo(0, 0, size * 0.8, 0);
  context.quadraticCurveTo(0, 0, 0, size);
  context.quadraticCurveTo(0, 0, -size * 0.8, 0);
  context.quadraticCurveTo(0, 0, 0, -size);
  context.fill();
}

// Glints swell and fade over their lifetime, counted in 60ths of a second.
// Once the power is cut, each one jumps to at least 60% of its life and runs
// half again as fast, so none lingers on the nodes.
function drawGlints(context, scene, sim, frameState) {
  const glints = sim.glints;
  if (!glints.length) return;
  const { dpr, colors } = scene;
  context.globalCompositeOperation = 'lighter';
  for (let k = glints.length - 1; k >= 0; k--) {
    const glint = glints[k];
    if (!sim.powered && !glint.burning) {
      glint.burning = true;
      glint.age = Math.max(glint.age, glint.lifetime * 0.6);
    }
    glint.age += (sim.powered ? 1 : 1.5) * frameState.frameScale;
    const progress = glint.age / glint.lifetime;
    if (progress >= 1) {
      glints.splice(k, 1);
      continue;
    }
    const swell = Math.sin(Math.PI * progress);
    const size = glint.size * dpr * (0.55 + 0.45 * swell);
    context.save();
    context.translate(glint.x * dpr, glint.y * dpr);
    context.rotate(glint.angle);
    context.globalAlpha = swell * 0.5;
    context.fillStyle = colors.glint;
    drawStar(context, size * 1.6);
    context.globalAlpha = swell;
    context.fillStyle = '#fff';
    drawStar(context, size);
    context.restore();
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

// The color-change look.
function renderColorChange(context, scene, sim, fade, options, frameState) {
  const { lineCells, isTrunk, layers, colors, nodes, cell, cols, rows, dpr, deviceWidth, deviceHeight } = scene;
  const { brightness, litAt, shown } = sim;
  const { now, level } = frameState;
  const { trunk: trunkColor, branch: branchColor } = colors;
  const pixels = layers.grid.image.data;
  let changed = false;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const wire = brightness[i];
    let drawn = 0;
    if (wire > MIN_CHANGE) drawn = wire * riseShare(now - litAt[i]);
    if (!changed && (drawn - shown[i] > MIN_CHANGE || shown[i] - drawn > MIN_CHANGE)) changed = true;
    shown[i] = drawn;
    // The color comes in over a short middle stretch of the wire's strength,
    // so a wire switches cleanly between its resting color and the theme
    // color instead of lingering half-mixed.
    const strength = Math.min(1, drawn / level);
    const colorShare = strength <= 0.2 ? 0 : strength >= 0.7 ? 1 : (strength - 0.2) / 0.5;
    const pixel = i * 4;
    const color = isTrunk[i] ? trunkColor : branchColor;
    pixels[pixel] = color[0];
    pixels[pixel + 1] = color[1];
    pixels[pixel + 2] = color[2];
    pixels[pixel + 3] = smoothstep(colorShare) * 255;
  }
  // Glints belong to the glow look; this look draws none.
  sim.glints.length = 0;

  // Nodes follow the same timing as the glow look's: a node keeps its color
  // after its wire has changed back, then shrinks from the outside in and goes
  // out.
  let nodesChanged = false;
  sim.maxNodeBrightness = 0;
  if (options.nodes) {
    for (let k = 0; k < nodes.length; k++) {
      const state = sim.nodes[k];
      const before = state.brightness;
      const sizeBefore = state.size;
      updateNodeHeat(nodes[k], state, shown[nodes[k].cell], sim, fade, frameState);
      if (state.brightness > sim.maxNodeBrightness) sim.maxNodeBrightness = state.brightness;
      if (Math.abs(state.brightness - before) > MIN_CHANGE || Math.abs(state.size - sizeBefore) > MIN_CHANGE) nodesChanged = true;
    }
  }
  if (!changed && !nodesChanged && !frameState.redraw) return;
  frameState.redraw = false;

  const grid = layers.grid;
  grid.context.putImageData(grid.image, 0, 0);
  const offset = -cell * dpr;
  const scale = cell * dpr;
  // The colored wires: the grid of colors stretched over the crisp line mask,
  // laid over the resting lines.
  const lit = layers.lit;
  lit.context.globalCompositeOperation = 'source-over';
  lit.context.clearRect(0, 0, deviceWidth, deviceHeight);
  lit.context.imageSmoothingEnabled = true;
  lit.context.drawImage(grid.canvas, offset, offset, cols * scale, rows * scale);
  lit.context.globalCompositeOperation = 'destination-in';
  lit.context.drawImage(layers.lineMask.canvas, 0, 0);
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = 1;
  context.clearRect(0, 0, deviceWidth, deviceHeight);
  context.drawImage(layers.base.canvas, 0, 0);
  context.drawImage(lit.canvas, 0, 0);
  // Nodes: a disc of the theme color over each pad, cut to the drawn lines,
  // so the pad itself changes color. It shrinks as the node cools, so the
  // color draws in from the pad's edge before it goes.
  if (options.nodes && sim.maxNodeBrightness > NODE_MIN) {
    const nodeContext = layers.nodes.context;
    nodeContext.globalCompositeOperation = 'source-over';
    nodeContext.clearRect(0, 0, deviceWidth, deviceHeight);
    nodeContext.fillStyle = colors.node;
    for (let k = 0; k < nodes.length; k++) {
      const node = nodes[k];
      const state = sim.nodes[k];
      if (state.brightness < NODE_MIN || state.size < 0.01) continue;
      const strength = Math.min(1, state.brightness / level / 0.5);
      const radius = (node.padRadius + 1.2) * dpr * state.size;
      nodeContext.globalAlpha = smoothstep(strength);
      nodeContext.beginPath();
      nodeContext.arc(node.x * dpr, node.y * dpr, radius, 0, Math.PI * 2);
      nodeContext.fill();
    }
    nodeContext.globalAlpha = 1;
    nodeContext.globalCompositeOperation = 'destination-in';
    nodeContext.drawImage(layers.lineMask.canvas, 0, 0);
    context.drawImage(layers.nodes.canvas, 0, 0);
  }
}
