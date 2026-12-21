// Draws one frame of a <circuit-title> scene, in the glow look (light added
// along the wires) or the color-change look (the wires recolored).

import { smoothstep } from './circuit-scene.js';
import { DRAWN_ABOVE, updateNodeHeat } from './circuit-sim.js';

// How long a wire eases in after it lights.
const RISE_MS = 320;
// In the glow look, a striking wire's brightness is scaled by each in turn.
const FLICKER = [0.25, 1, 0.4, 0.95, 0.55, 1];
const FLICKER_STEP_MS = 36;
const FLICKER_MS = FLICKER.length * FLICKER_STEP_MS;
// A bigger change in a wire, or in a color-change node, redraws the canvas.
const MIN_CHANGE = 0.002;
// Dimmer nodes are not drawn.
const NODE_MIN = 0.02;

// `age` is the milliseconds since the wire lit.
function riseShare(age) {
  if (age >= RISE_MS) return 1;
  return smoothstep(age < 0 ? 0 : age / RISE_MS);
}

/**
 * Draws a frame, unless nothing visible moved and frameState.redraw is false.
 * Also updates sim.shown, the glints, the nodes and sim.maxNodeBrightness.
 *
 * @param {CanvasRenderingContext2D} context - The title canvas's.
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {Fade} fade
 * @param {Options} options
 * @param {FrameState} frameState
 * @returns {boolean} True when nothing drawn still changes on its own.
 *   Glow-look nodes do not count; isAtRest() covers them.
 */
export function render(context, scene, sim, fade, options, frameState) {
  if (scene.look === 'glow') return renderGlow(context, scene, sim, fade, options, frameState);
  return renderColorChange(context, scene, sim, fade, options, frameState);
}

function renderGlow(context, scene, sim, fade, options, frameState) {
  const { lineCells, isTrunk, layers, colors, cell, cols, rows, dpr, deviceWidth, deviceHeight } = scene;
  const { brightness, litAt, shown } = sim;
  const { now, level } = frameState;
  const { ramp, ember } = colors;
  const pixels = layers.grid.image.data;
  const flicker = !frameState.reduceMotion;
  // With no nodes drawn, none keeps the loop running.
  const nodesDrawn = options.nodes && scene.nodes.length > 0;
  if (!nodesDrawn) sim.maxNodeBrightness = 0;
  let changed = false;
  let rising = false;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const wire = brightness[i];
    const trunk = isTrunk[i];
    let drawn = 0;
    if (wire > DRAWN_ABOVE) {
      const age = now - litAt[i];
      if (age < RISE_MS) rising = true;
      let rise = riseShare(age);
      if (flicker && age < FLICKER_MS && age >= 0) rise *= FLICKER[(age / FLICKER_STEP_MS) | 0];
      drawn = wire * rise;
    }
    if (!changed && (drawn - shown[i] > MIN_CHANGE || shown[i] - drawn > MIN_CHANGE)) changed = true;
    shown[i] = drawn;
    // Trunks are drawn brighter. Branches and dimmed wires lean toward ember.
    const value = drawn * (trunk ? 0.84 : 0.5);
    const rampIndex = (value > 1.15 ? 255 : value * 222 | 0) * 3;
    const alpha = value * 340;
    const toEmber = Math.max(wire > DRAWN_ABOVE && wire < level ? (1 - wire / level) * 0.75 : 0, trunk ? 0 : 0.32);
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
  if (!changed && !frameState.redraw && !sim.glints.length && (sim.powered || sim.maxNodeBrightness < NODE_MIN)) return !rising;
  frameState.redraw = false;

  const grid = layers.grid;
  grid.context.putImageData(grid.image, 0, 0);
  // The grid's one-cell border falls outside the canvas.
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
  if (nodesDrawn) drawGlowingNodes(context, scene, sim, fade, frameState);
  context.globalCompositeOperation = 'source-over';
  drawGlints(context, scene, sim, frameState);
  return !rising && !sim.glints.length;
}

// The grid, blurred by shrinking and stretching, and cut to the letters.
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

// The lit wires, blurred by shrinking and stretching, and cut to the letters.
// Leaves `context` at 'lighter' and alpha 0.55.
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

// The share of its brightness a node shows on a fully lit wire. It shows more
// as the wire fades, to make up for the light lost around it.
const NODE_SHARE_ON_LIT_WIRE = 0.55;

// A cooling node gets a small solid core, which keeps it crisp as it shrinks.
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

// A four-pointed star, centered on the origin.
function drawStar(context, size) {
  context.beginPath();
  context.moveTo(0, -size);
  context.quadraticCurveTo(0, 0, size * 0.8, 0);
  context.quadraticCurveTo(0, 0, 0, size);
  context.quadraticCurveTo(0, 0, -size * 0.8, 0);
  context.quadraticCurveTo(0, 0, 0, -size);
  context.fill();
}

// A power cut speeds every glint to its end.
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

function renderColorChange(context, scene, sim, fade, options, frameState) {
  const { lineCells, isTrunk, layers, colors, nodes, cell, cols, rows, dpr, deviceWidth, deviceHeight } = scene;
  const { brightness, litAt, shown } = sim;
  const { now, level } = frameState;
  const { trunk: trunkColor, branch: branchColor } = colors;
  const pixels = layers.grid.image.data;
  let changed = false;
  let rising = false;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const wire = brightness[i];
    let drawn = 0;
    if (wire > DRAWN_ABOVE) {
      const age = now - litAt[i];
      if (age < RISE_MS) rising = true;
      drawn = wire * riseShare(age);
    }
    if (!changed && (drawn - shown[i] > MIN_CHANGE || shown[i] - drawn > MIN_CHANGE)) changed = true;
    shown[i] = drawn;
    // The color comes in over a short middle stretch, so a wire switches
    // cleanly instead of lingering half-mixed.
    const strength = Math.min(1, drawn / level);
    const colorShare = strength <= 0.2 ? 0 : strength >= 0.7 ? 1 : (strength - 0.2) / 0.5;
    const pixel = i * 4;
    const color = isTrunk[i] ? trunkColor : branchColor;
    pixels[pixel] = color[0];
    pixels[pixel + 1] = color[1];
    pixels[pixel + 2] = color[2];
    pixels[pixel + 3] = smoothstep(colorShare) * 255;
  }
  // Glints are for the glow look only.
  sim.glints.length = 0;

  let nodesChanged = false;
  // Settled: at its wire's brightness, or cooled to nothing.
  let nodesSettled = true;
  sim.maxNodeBrightness = 0;
  if (options.nodes) {
    for (let k = 0; k < nodes.length; k++) {
      const state = sim.nodes[k];
      const before = state.brightness;
      const sizeBefore = state.size;
      const wire = shown[nodes[k].cell];
      updateNodeHeat(nodes[k], state, wire, sim, fade, frameState);
      if (state.brightness > sim.maxNodeBrightness) sim.maxNodeBrightness = state.brightness;
      if (Math.abs(state.brightness - before) > MIN_CHANGE || Math.abs(state.size - sizeBefore) > MIN_CHANGE) nodesChanged = true;
      if (state.cooling ? state.size !== 0 : state.brightness !== wire) nodesSettled = false;
    }
  }
  const still = !rising && nodesSettled;
  if (!changed && !nodesChanged && !frameState.redraw) return still;
  frameState.redraw = false;

  const grid = layers.grid;
  grid.context.putImageData(grid.image, 0, 0);
  const offset = -cell * dpr;
  const scale = cell * dpr;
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
  // A disc of color over each pad, cut to the wiring, that shrinks as the node
  // cools.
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
  return still;
}
