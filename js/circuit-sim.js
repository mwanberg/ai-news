// The simulation of power in a <circuit-title> scene: feeding cells under the
// pointer, the spread outward along the wires, the hidden joins arcing
// across, and the cooling once the power is cut.
//
// Every cell carries a brightness, a signal strength, and the spread step at
// which its light left the pointer. Each spread step reads the current arrays
// and writes the next ones, then swaps them. Only cells refreshed in the last
// step pass light on, so the spread stops as soon as feeding stops.

// A wire below this brightness is dark.
const DARK_BELOW = 0.02;
// The loop can stop once the brightest wire is below this.
const REST_BELOW = 0.004;
// The source step of a cell no light has reached: below every real step, so
// the first light to arrive is newer.
const NO_SOURCE_STEP = -9;
// The lit step of a cell that has never lit: far enough back that every delay
// counted from it has passed.
const NEVER_LIT_STEP = -1e9;
// A signal at or below this does not pass to a neighbor.
const MIN_SIGNAL = 0.03;
// A dark detail cell next to a trunk lights only once the trunk has been lit
// this many steps, so branches start a beat after the trunk passes.
const BRANCH_DELAY_STEPS = 6;
// A hidden join arcs across once its source has been lit this many steps.
const JOIN_DELAY_STEPS = 8;
// Shares of the gap to the lit level closed in one go: by a cell the spread
// reaches, by a fed cell, and by an already lit wire each step.
const SPREAD_EASE = 0.3;
const FEED_EASE = 0.5;
const LIT_EASE = 0.12;
// Glints: the chance that a newly lit cell sparks one, and the most at once
// from the spread and from the joins.
const GLINT_CHANCE = 0.003;
const MAX_SPREAD_GLINTS = 20;
const MAX_JOIN_GLINTS = 24;

// Cooling. A wire or node cools exponentially after its delay, and glows
// while its heat is above GLOW_HEAT, a share of its starting heat.
const GLOW_HEAT = 0.25;
// The fade length the cooling times are given for; a different fade scales
// every cooling time in proportion.
const REFERENCE_FADE_SECONDS = 0.73;
// A node starts cooling this long after the fade's sweep delay; a wire from 0
// to twice this long, by its variation from -1 to 1.
const COOL_JITTER_SECONDS = 0.03;
// The furthest wires and nodes from the pointer cool on a time constant this
// share shorter than the nearest.
const WIRE_SOONER = 0.55;
const NODE_SOONER = 0.65;
// The curve from heat to glow: an exponent above 1 dims a wire early in its
// cooling, and one below 1 keeps a node bright until late.
const WIRE_GLOW_EXPONENT = 1.25;
const NODE_GLOW_EXPONENT = 0.75;
// A wire at or below this brightness when a fade starts stays dark through it.
const COOL_FROM_ABOVE = 0.001;
// While powered, a node's brightness falls by this factor per 60th of a
// second toward its wire's.
const NODE_DIM_PER_FRAME = 0.974;

// The fade's sweep: the dark travels back toward the pointer's last position
// at this many spread steps a second, so a small lit patch goes out sooner
// than a whole lit title. The sweep option caps the trip, and it never takes
// less than MIN_SWEEP_SECONDS.
const SWEEP_RATE = 90;
const MIN_SWEEP_SECONDS = 0.1;
// The least distance, in spread steps, a fade measures from the pointer to its
// furthest lit wire.
const MIN_FADE_DISTANCE = 40;
// A wire this many spread steps or more from the pointer is left out of the
// fade's furthest distance.
const MAX_FADE_DISTANCE = 1e6;
// Power coming back within this many milliseconds of a fade's start snaps the
// light back; later, wires still lit keep cooling until the spread reaches
// them.
const SNAP_BACK_MS = 150;

/**
 * The state the simulation changes as it runs, for one scene. Its typed
 * arrays are indexed by grid cell, as the scene's are. The four pairs of
 * double buffers (`brightness`, `signal`, `sourceStep`, `fresh` and their
 * `next` partners) are read and written by a spread step, which then swaps
 * each pair.
 *
 * @typedef {object} SimState
 * @property {Float32Array} brightness - Each cell's brightness.
 * @property {Float32Array} nextBrightness
 * @property {Float32Array} signal - The signal strength each cell passes on.
 * @property {Float32Array} nextSignal
 * @property {Int32Array} sourceStep - The spread step at which a cell's light
 *   left the pointer.
 * @property {Int32Array} nextSourceStep
 * @property {Uint8Array} fresh - Set on a cell the last spread step reached;
 *   only these pass light on.
 * @property {Uint8Array} nextFresh
 * @property {Float32Array} fed - Set on cells fed since the last
 *   stepSimulation(), which clears them.
 * @property {number[]} fedCells - The cells set in `fed`.
 * @property {Float32Array} litAt - The frame time each cell last lit.
 * @property {Int32Array} litStep - The spread step at which each cell last
 *   lit.
 * @property {Uint8Array} stillCooling - Set on lit wires that keep cooling
 *   after the power comes back, until the spread reaches them.
 * @property {boolean} anyStillCooling - Whether any cell may be set in
 *   `stillCooling`.
 * @property {Float32Array} shown - The brightness each cell was last drawn at,
 *   after its rise and flicker.
 * @property {number} stepCount - Spread steps taken so far.
 * @property {number} stepCredit - Fractional spread steps carried to the next
 *   frame.
 * @property {number} maxBrightness - The brightest wire after the last step,
 *   raised to a feed's strength by feedAt().
 * @property {number} maxNodeBrightness - The brightest node at the last
 *   update of the nodes.
 * @property {boolean} powered - Whether the power is on this frame.
 * @property {boolean} wasPowered - Whether it was on last frame.
 * @property {number} poweredUntil - The frame time the power goes off unless
 *   something feeds again.
 * @property {number} poweredSeconds - Seconds of power so far, for easing the
 *   spread; 0 while unpowered.
 * @property {number} fadeStart - The frame time the power was last cut, or -1
 *   while powered and before the first cut.
 * @property {Feeder[]} feeders - Points fed for a number of frames.
 * @property {Glint[]} glints - Sparkles drawn by the glow look.
 * @property {NodeState[]} nodes - Each node's glow, in the order of
 *   scene.nodes.
 */

/**
 * A point fed for a number of frames, from pulse(), sparkle() or idle sparks.
 *
 * @typedef {object} Feeder
 * @property {number} x - CSS px from the canvas's left edge.
 * @property {number} y - CSS px from the canvas's top edge.
 * @property {number} strength - As for feedAt().
 * @property {number} radius - CSS px.
 * @property {number} framesLeft - In 60ths of a second.
 */

/**
 * A sparkle drawn by the glow look.
 *
 * @typedef {object} Glint
 * @property {number} x - CSS px from the canvas's left edge.
 * @property {number} y - CSS px from the canvas's top edge.
 * @property {number} size - CSS px.
 * @property {number} angle - Radians.
 * @property {number} age - In 60ths of a second.
 * @property {number} lifetime - In 60ths of a second.
 * @property {boolean} burning - Set once the power is cut, when its age jumps
 *   ahead.
 */

/**
 * One node's glow.
 *
 * @typedef {object} NodeState
 * @property {number} brightness
 * @property {number} size - A share of the node's full radius.
 * @property {number} heat - The node's sprite, from hot (0) to ember (3).
 * @property {boolean} cooling - Whether the node is cooling.
 * @property {number} startBrightness - Its brightness when it started cooling.
 * @property {number} coolStart - The frame time it started cooling.
 * @property {number} distance - Its share of the fade's distance from the
 *   pointer, or -1 until known.
 */

/**
 * The record a fade takes when it starts. One per engine, kept across
 * rebuilds; a rebuild clears `active` and replaces `startBrightness`.
 *
 * @typedef {object} Fade
 * @property {boolean} active - Cleared by every spread step and set when a
 *   fade starts.
 * @property {number} step - The spread step at the start.
 * @property {number} maxDistance - The furthest lit wire's distance from the
 *   pointer, in spread steps.
 * @property {number} startTime - The frame time the power was cut.
 * @property {number} sweepSeconds - How long the dark takes to travel back.
 * @property {?Float32Array} startBrightness - Each cell's brightness at the
 *   start.
 */

/**
 * A fresh simulation state for a scene, dark and unpowered.
 *
 * @param {Scene} scene
 * @returns {SimState}
 */
export function createSimState(scene) {
  const size = scene.cellCount;
  return {
    brightness: new Float32Array(size),
    nextBrightness: new Float32Array(size),
    signal: new Float32Array(size),
    nextSignal: new Float32Array(size),
    sourceStep: new Int32Array(size).fill(NO_SOURCE_STEP),
    nextSourceStep: new Int32Array(size).fill(NO_SOURCE_STEP),
    fresh: new Uint8Array(size),
    nextFresh: new Uint8Array(size),

    fed: new Float32Array(size),
    fedCells: [],
    litAt: new Float32Array(size),
    litStep: new Int32Array(size).fill(NEVER_LIT_STEP),
    stillCooling: new Uint8Array(size),
    anyStillCooling: false,
    shown: new Float32Array(size),

    stepCount: 0,
    stepCredit: 0,
    maxBrightness: 0,
    maxNodeBrightness: 0,
    powered: false,
    wasPowered: false,
    poweredUntil: 0,
    poweredSeconds: 0,
    fadeStart: -1,

    feeders: [],
    glints: [],
    nodes: scene.nodes.map(() => ({
      brightness: 0,
      size: 0,
      heat: 0,
      cooling: false,
      startBrightness: 0,
      coolStart: 0,
      distance: -1,
    })),
  };
}

/**
 * The engine's fade record, before any fade.
 *
 * @returns {Fade}
 */
export function createFade() {
  return { active: false, step: 0, maxDistance: MIN_FADE_DISTANCE, startTime: 0, sweepSeconds: MIN_SWEEP_SECONDS, startBrightness: null };
}

// How far a cell's light had traveled from the pointer when the fade
// started, from 0 at the pointer to 1 at the furthest lit wire.
const fadeDistance = (fadeStep, maxDistance, sourceStep) => Math.min(1, Math.max(0, (fadeStep - sourceStep) / maxDistance));

// The cooling rule for wires and nodes: the share of its glow a wire or node
// keeps, elapsedSeconds after its cooling started. The furthest from the
// pointer (distance 1) start at once and the nearest wait sweepSeconds, so the
// light retreats toward the pointer and goes out there last.
function coolingGlow(elapsedSeconds, jitterSeconds, sweepSeconds, distance, coolTime, sooner, fadeSeconds, exponent) {
  const heat = Math.exp(-Math.max(0, elapsedSeconds - jitterSeconds - sweepSeconds * (1 - distance)) / (coolTime * (1 - sooner * distance) * fadeSeconds / REFERENCE_FADE_SECONDS));
  return heat <= GLOW_HEAT ? 0 : ((heat - GLOW_HEAT) / (1 - GLOW_HEAT)) ** exponent;
}

const glintAt = (x, y, sizeSpread, life, lifeSpread) => ({
  x,
  y,
  size: 1.2 + Math.random() * sizeSpread,
  angle: Math.random() * 0.5 - 0.25,
  age: 0,
  lifetime: life + Math.random() * lifeSpread,
  burning: false,
});

/**
 * Feeds the cells within a radius of a point: they light at once and pass
 * light on in the next spread step.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {FrameState} frameState - Read for the frame's time and the lit
 *   level.
 * @param {number} x - CSS px from the canvas's left edge.
 * @param {number} y - CSS px from the canvas's top edge.
 * @param {number} strength - Raises the frame's peak brightness to at least
 *   this, which keeps the loop running.
 * @param {number} radius - CSS px.
 */
export function feedAt(scene, sim, frameState, x, y, strength, radius) {
  const { cell, cols, rows, conductance } = scene;
  const { brightness, fed, fedCells, litAt, litStep, stillCooling } = sim;
  const { now, level } = frameState;
  const stepCount = sim.stepCount;
  const gx = x / cell + 1;
  const gy = y / cell + 1;
  const reach = radius / cell;
  const top = Math.max(1, Math.floor(gy - reach));
  const bottom = Math.min(rows - 2, Math.ceil(gy + reach));
  const left = Math.max(1, Math.floor(gx - reach));
  const right = Math.min(cols - 2, Math.ceil(gx + reach));
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      const i = row * cols + col;
      if (!conductance[i]) continue;
      if (Math.hypot(col - gx, row - gy) > reach) continue;
      if (!fed[i]) fedCells.push(i);
      fed[i] = 1;
      stillCooling[i] = 0;
      if (brightness[i] < DARK_BELOW) {
        brightness[i] = level;
        litAt[i] = now;
        litStep[i] = stepCount;
      } else if (brightness[i] < level) {
        brightness[i] += (level - brightness[i]) * FEED_EASE;
      }
    }
  }
  if (strength > sim.maxBrightness) sim.maxBrightness = strength;
}

/**
 * Adds a feeder at a random wire cell. Draws one Math.random() value when the
 * scene has any wire.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {number} strength - As for feedAt().
 * @param {number} radius - CSS px.
 * @param {number} frames - How long it feeds, in 60ths of a second.
 */
export function addRandomFeeder(scene, sim, strength, radius, frames) {
  const { lineCells, cols, cell } = scene;
  if (!lineCells.length) return;
  const i = lineCells[(Math.random() * lineCells.length) | 0];
  sim.feeders.push({ x: (i % cols - 1) * cell, y: ((i / cols | 0) - 1) * cell, strength, radius, framesLeft: frames });
}

/**
 * Turns the power on or off for this frame. Power stays on while anything
 * feeds and for `pause` milliseconds after, which bridges a pointer's hops
 * between letters.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {number} time - The frame time, in milliseconds.
 * @param {number} frameScale - The frame's length in 60ths of a second.
 * @param {boolean} feeding - Whether anything fed this frame.
 * @param {number} pause - Milliseconds.
 */
export function updatePower(scene, sim, time, frameScale, feeding, pause) {
  if (feeding) sim.poweredUntil = time + pause;
  sim.powered = time < sim.poweredUntil;
  sim.poweredSeconds = sim.powered ? sim.poweredSeconds + frameScale / 60 : 0;
  if (sim.powered && !sim.wasPowered && sim.fadeStart >= 0 && time - sim.fadeStart >= SNAP_BACK_MS) {
    const { lineCells } = scene;
    for (let j = 0; j < lineCells.length; j++) {
      const i = lineCells[j];
      if (sim.brightness[i] > DARK_BELOW) sim.stillCooling[i] = 1;
    }
    sim.anyStillCooling = true;
  }
  if (!sim.powered && sim.wasPowered) {
    sim.fadeStart = time;
    sim.stillCooling.fill(0);
  }
  if (sim.powered) sim.fadeStart = -1;
  sim.wasPowered = sim.powered;
}

/**
 * Whether the simulation has nothing left to animate: no wire or node lit, no
 * power, no glint and no feeder.
 *
 * @param {SimState} sim
 * @returns {boolean}
 */
export function isAtRest(sim) {
  return sim.maxBrightness < REST_BELOW && sim.maxNodeBrightness < DARK_BELOW && !sim.powered && !sim.glints.length && !sim.feeders.length;
}

/**
 * Sets every cell and node to dark.
 *
 * @param {SimState} sim
 */
export function darken(sim) {
  sim.brightness.fill(0);
  for (const node of sim.nodes) node.brightness = 0;
}

/**
 * Advances the simulation by one frame: while powered, as many spread steps
 * as the frame's length and the speed give; otherwise, the cooling. Clears
 * the frame's fed cells.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {Fade} fade
 * @param {Options} options
 * @param {FrameState} frameState
 */
export function stepSimulation(scene, sim, fade, options, frameState) {
  if (sim.powered) {
    // The spread eases out: its rate starts at 1.1 times the speed option and
    // falls toward 0.33 times it, with a time constant of 1.6 seconds of power.
    const rate = options.speed * 0.55 * (0.6 + 1.4 * Math.exp(-sim.poweredSeconds / 1.6));
    sim.stepCredit += rate * frameState.frameScale;
    let steps = 0;
    while (sim.stepCredit >= 1) {
      sim.stepCredit -= 1;
      steps++;
    }
    if (steps) {
      // Brightness kept per step, so that a frame of steps keeps fadePerFrame.
      const decay = Math.pow(options.fadePerFrame, 1 / rate);
      for (let k = 0; k < steps; k++) spreadStep(scene, sim, fade, options, frameState, decay);
    }
  } else {
    cool(scene, sim, fade, options, frameState);
  }
  for (const i of sim.fedCells) sim.fed[i] = 0;
  sim.fedCells.length = 0;
}

// One spread step. Each wire cell takes the light that left the pointer most
// recently among itself, its feeding and its fresh neighbors, and lights if it
// was dark. Then the joins arc across, the buffers swap, and two quick passes
// carry the light further along the trunks and through wires still cooling
// from before.
function spreadStep(scene, sim, fade, options, frameState, decay) {
  const { cell, cols, conductance, lineCells, isTrunk, trunkCells, neighbors, variation, coolTime } = scene;
  const { fed, litAt, litStep, stillCooling, glints } = sim;
  const { now, level, glintsOn, fadeSeconds } = frameState;
  const brightness = sim.brightness;
  const nextBrightness = sim.nextBrightness;
  const signal = sim.signal;
  const nextSignal = sim.nextSignal;
  const sourceStep = sim.sourceStep;
  const nextSourceStep = sim.nextSourceStep;
  const fresh = sim.fresh;
  const nextFresh = sim.nextFresh;
  const { startBrightness, step: fadeStep, maxDistance, sweepSeconds } = fade;
  // Seconds since the last fade started, for wires still cooling from it.
  const coolingSeconds = (now - fade.startTime) / 1000;
  const step = ++sim.stepCount;
  let maxBrightness = 0;
  let anyStillCooling = sim.anyStillCooling;
  fade.active = false;

  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const lit = brightness[i];
    const own = sourceStep[i];
    let newest = own;
    let strength = 0;
    if (fed[i] > 0) {
      newest = step;
      strength = fed[i];
    }
    const passes = conductance[i] >= 0.5 ? 1 : conductance[i];
    const dark = lit < DARK_BELOW;
    const trunk = isTrunk[i];
    for (let k = 0; k < 8; k++) {
      const neighbor = i + neighbors[k];
      if (!fresh[neighbor]) continue;
      if (dark && !trunk && isTrunk[neighbor] && step - litStep[neighbor] < BRANCH_DELAY_STEPS) continue;
      const passed = signal[neighbor] * passes;
      if (passed > MIN_SIGNAL) {
        const neighborStep = sourceStep[neighbor];
        if (neighborStep > newest) {
          newest = neighborStep;
          strength = passed;
        } else if (neighborStep === newest && passed > strength) {
          strength = passed;
        }
      }
    }
    let next;
    if (newest > own) {
      nextSignal[i] = strength;
      nextSourceStep[i] = newest;
      nextFresh[i] = 1;
      stillCooling[i] = 0;
      next = lit < DARK_BELOW ? level : lit < level ? lit + (level - lit) * SPREAD_EASE : Math.max(level, lit * decay);
      if (lit < DARK_BELOW) {
        litAt[i] = now;
        litStep[i] = step;
        if (glintsOn && glints.length < MAX_SPREAD_GLINTS && Math.random() < GLINT_CHANCE) {
          glints.push(glintAt((i % cols - 1) * cell, ((i / cols | 0) - 1) * cell, 1.8, 20, 22));
        }
      }
    } else {
      nextSignal[i] = signal[i];
      nextSourceStep[i] = own;
      nextFresh[i] = 0;
      if (stillCooling[i]) {
        const glow = coolingGlow(coolingSeconds, (variation[i] + 1) * COOL_JITTER_SECONDS, sweepSeconds, fadeDistance(fadeStep, maxDistance, own), coolTime[i], WIRE_SOONER, fadeSeconds, WIRE_GLOW_EXPONENT);
        next = Math.min(lit, startBrightness[i] * glow);
        if (next < DARK_BELOW) stillCooling[i] = 0;
        else anyStillCooling = true;
      } else {
        // A lit wire eases up to the lit level and decays above it; a dark one
        // decays.
        next = lit > DARK_BELOW ? (lit < level ? lit + (level - lit) * LIT_EASE : Math.max(level, lit * decay)) : lit * decay;
      }
    }
    nextBrightness[i] = next;
    if (next > maxBrightness) maxBrightness = next;
  }
  sim.anyStillCooling = anyStillCooling;

  if (options.joins) maxBrightness = arcJoins(scene, sim, frameState, step, maxBrightness);

  sim.brightness = nextBrightness;
  sim.nextBrightness = brightness;
  sim.signal = nextSignal;
  sim.nextSignal = signal;
  sim.sourceStep = nextSourceStep;
  sim.nextSourceStep = sourceStep;
  sim.fresh = nextFresh;
  sim.nextFresh = fresh;
  sim.maxBrightness = maxBrightness;

  carryAlongTrunks(sim, trunkCells, isTrunk, neighbors, now, level, step);
  if (sim.anyStillCooling) carryThroughCooling(sim, lineCells, neighbors, now, level, step);
}

// The hidden joins of one spread step, between its pass over the wires and the
// swap: a join whose source has been lit JOIN_DELAY_STEPS carries that light
// to its far end. Returns the step's brightest wire, raised by any join.
function arcJoins(scene, sim, frameState, step, maxBrightness) {
  const { cell, cols, joinFrom, joinTo } = scene;
  const { brightness, nextBrightness, signal, nextSignal, sourceStep, nextSourceStep, fresh, nextFresh, litAt, litStep, stillCooling, glints } = sim;
  const { now, level, glintsOn } = frameState;
  let brightest = maxBrightness;
  for (let q = 0; q < joinFrom.length; q++) {
    const from = joinFrom[q];
    if (!fresh[from] || step - litStep[from] < JOIN_DELAY_STEPS) continue;
    const to = joinTo[q];
    const fromStep = sourceStep[from];
    if (fromStep <= sourceStep[to]) continue;
    const passed = signal[from];
    if (passed <= MIN_SIGNAL) continue;
    if (fromStep > nextSourceStep[to] || (fromStep === nextSourceStep[to] && passed > nextSignal[to])) {
      if (brightness[to] < DARK_BELOW && nextBrightness[to] < DARK_BELOW) {
        litAt[to] = now;
        litStep[to] = step;
        if (glintsOn && glints.length < MAX_JOIN_GLINTS) {
          glints.push(glintAt((from % cols - 1) * cell, ((from / cols | 0) - 1) * cell, 1.5, 18, 14));
        }
      }
      nextSignal[to] = passed;
      nextSourceStep[to] = fromStep;
      nextFresh[to] = 1;
      stillCooling[to] = 0;
      const lit = brightness[to];
      if (lit < level) {
        const raised = lit < DARK_BELOW ? level : lit + (level - lit) * SPREAD_EASE;
        if (raised > nextBrightness[to]) nextBrightness[to] = raised;
        if (raised > brightest) brightest = raised;
      }
    }
  }
  return brightest;
}

// Trunks carry the spread fast: two extra cells per step along the traces.
function carryAlongTrunks(sim, trunkCells, isTrunk, neighbors, now, level, step) {
  const { brightness, signal, sourceStep, fresh, litAt, litStep, stillCooling } = sim;
  for (let pass = 0; pass < 2; pass++) {
    const reached = [];
    for (const i of trunkCells) {
      if (fresh[i] || brightness[i] >= DARK_BELOW) continue;
      for (let k = 0; k < 8; k++) {
        const neighbor = i + neighbors[k];
        if (isTrunk[neighbor] && fresh[neighbor] && brightness[neighbor] >= DARK_BELOW) {
          reached.push(i, neighbor);
          break;
        }
      }
    }
    if (!reached.length) break;
    for (let q = 0; q < reached.length; q += 2) {
      const i = reached[q];
      const neighbor = reached[q + 1];
      sourceStep[i] = sourceStep[neighbor];
      signal[i] = signal[neighbor];
      fresh[i] = 1;
      stillCooling[i] = 0;
      brightness[i] = level;
      litAt[i] = now;
      litStep[i] = step;
    }
  }
}

// Wires still cooling from before carry the new spread fast too: two extra
// cells per step through them.
function carryThroughCooling(sim, lineCells, neighbors, now, level, step) {
  const { brightness, signal, sourceStep, fresh, litAt, litStep, stillCooling } = sim;
  let anyStillCooling = false;
  for (let pass = 0; pass < 2; pass++) {
    const reached = [];
    for (let j = 0; j < lineCells.length; j++) {
      const i = lineCells[j];
      if (!stillCooling[i] || fresh[i]) continue;
      anyStillCooling = true;
      for (let k = 0; k < 8; k++) {
        const neighbor = i + neighbors[k];
        if (fresh[neighbor] && sourceStep[neighbor] > sourceStep[i]) {
          reached.push(i, neighbor);
          break;
        }
      }
    }
    for (let q = 0; q < reached.length; q += 2) {
      const i = reached[q];
      const neighbor = reached[q + 1];
      const lit = brightness[i];
      sourceStep[i] = sourceStep[neighbor];
      signal[i] = signal[neighbor];
      fresh[i] = 1;
      stillCooling[i] = 0;
      if (lit < DARK_BELOW) {
        brightness[i] = level;
        litAt[i] = now;
        litStep[i] = step;
      } else if (lit < level) {
        brightness[i] = lit + (level - lit) * SPREAD_EASE;
      }
    }
  }
  sim.anyStillCooling = anyStillCooling;
}

// Unpowered: the dark sweeps back along the wires toward where the pointer
// last fed, and each wire cools at its own rate: wire middles sooner than
// wire near nodes, and each wire a little earlier or later by its variation.
// Nothing new lights. Cooling follows the clock, not the spread's steps, so it
// runs once a frame.
function cool(scene, sim, fade, options, frameState) {
  const { lineCells, coolTime, variation } = scene;
  const { brightness, sourceStep, fresh } = sim;
  if (!fade.active) startFade(scene, sim, fade, options);
  const { startBrightness, step: fadeStep, maxDistance, sweepSeconds } = fade;
  const fadeSeconds = frameState.fadeSeconds;
  const elapsedSeconds = (frameState.now - sim.fadeStart) / 1000;
  let maxBrightness = 0;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    const start = startBrightness[i];
    let next = 0;
    if (start > COOL_FROM_ABOVE && brightness[i] > 0) {
      next = start * coolingGlow(elapsedSeconds, (variation[i] + 1) * COOL_JITTER_SECONDS, sweepSeconds, fadeDistance(fadeStep, maxDistance, sourceStep[i]), coolTime[i], WIRE_SOONER, fadeSeconds, WIRE_GLOW_EXPONENT);
    }
    brightness[i] = next;
    fresh[i] = 0;
    if (next > maxBrightness) maxBrightness = next;
  }
  sim.maxBrightness = maxBrightness;
}

function startFade(scene, sim, fade, options) {
  const { lineCells } = scene;
  const { brightness, sourceStep } = sim;
  let furthest = MIN_FADE_DISTANCE;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    fade.startBrightness[i] = brightness[i];
    if (brightness[i] > DARK_BELOW) {
      const distance = sim.stepCount - sourceStep[i];
      if (distance > furthest && distance < MAX_FADE_DISTANCE) furthest = distance;
    }
  }
  fade.active = true;
  fade.step = sim.stepCount;
  fade.maxDistance = furthest;
  fade.startTime = sim.fadeStart;
  fade.sweepSeconds = Math.max(MIN_SWEEP_SECONDS, Math.min(options.sweep, furthest / SWEEP_RATE));
}

/**
 * Updates one node's glow for this frame. While powered, a node follows its
 * wire, dimming slowly when the wire dims. Unpowered, or still cooling from an
 * earlier cut while its wire is still cooling or dark, it cools by the same
 * rule as the wires, on its own time constant: it stays bright, shifts toward
 * ember and shrinks slightly as it cools, then goes dark.
 *
 * @param {SceneNode} node - From scene.nodes.
 * @param {NodeState} state - The node's entry in sim.nodes.
 * @param {number} shown - Its wire cell's drawn brightness this frame.
 * @param {SimState} sim
 * @param {Fade} fade
 * @param {FrameState} frameState
 */
export function updateNodeHeat(node, state, shown, sim, fade, frameState) {
  const cell = node.cell;
  const cooling = !sim.powered || (state.cooling && (sim.stillCooling[cell] || sim.brightness[cell] < DARK_BELOW));
  if (!cooling) {
    state.cooling = false;
    state.size = 1;
    state.heat = 0;
    state.brightness = shown >= state.brightness ? shown : Math.max(shown, state.brightness * NODE_DIM_PER_FRAME ** frameState.frameScale);
    return;
  }
  if (!state.cooling) {
    state.cooling = true;
    state.startBrightness = Math.max(state.brightness, sim.brightness[cell] > DARK_BELOW ? frameState.level : 0);
    state.coolStart = sim.fadeStart;
    state.distance = -1;
  }
  if (state.distance < 0 && fade.active) state.distance = fadeDistance(fade.step, fade.maxDistance, sim.sourceStep[cell]);
  const distance = state.distance < 0 ? 0 : state.distance;
  const glow = coolingGlow((frameState.now - state.coolStart) / 1000, COOL_JITTER_SECONDS, fade.sweepSeconds, distance, node.coolTime, NODE_SOONER, frameState.fadeSeconds, NODE_GLOW_EXPONENT);
  if (glow === 0) {
    state.brightness = 0;
    state.size = 0;
  } else {
    state.brightness = Math.max(shown, state.startBrightness * glow);
    state.size = 0.6 + 0.4 * Math.sqrt(glow);
    state.heat = Math.min(3, Math.round((1 - glow) * 3.4));
  }
}
