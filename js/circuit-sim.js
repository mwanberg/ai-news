// The power in a <circuit-title> scene: feeding under the pointer, the spread
// along the wires and joins, and the cooling once the power is cut.
//
// A spread step reads the current arrays, writes the `next` ones and swaps
// them. Only cells refreshed in the last step pass light on.

// A 60 Hz frame.
const FRAME_MS = 16.667;
// Longer frames count as this many 60ths of a second.
const MAX_FRAME_SCALE = 4;
// The spread's easing has settled by this long, so longer rests replay no more
// than this.
const MAX_CATCH_UP_SECONDS = 20;

// A wire below this brightness is dark.
const DARK_BELOW = 0.02;
/** A wire at or below this brightness is not drawn. */
export const DRAWN_ABOVE = 0.002;
// The loop can stop once the brightest wire is below this.
const REST_BELOW = 0.004;
// Below every real step, so the first light to arrive is newer.
const NO_SOURCE_STEP = -9;
// Leaves lightStep() with the source step.
const NEVER_FED_STEP = NO_SOURCE_STEP;
// So far back that every delay counted from it has passed.
const NEVER_LIT_STEP = -1e9;
// Signals at or below this do not pass on.
const MIN_SIGNAL = 0.03;
// Steps a trunk is lit before its branches light.
const BRANCH_DELAY_STEPS = 6;
// Steps a join's source is lit before the join arcs.
const JOIN_DELAY_STEPS = 8;
const LONGEST_DELAY_STEPS = Math.max(BRANCH_DELAY_STEPS, JOIN_DELAY_STEPS);
// Shares of the gap to the lit level closed at once: by a cell the spread
// reaches, by a fed cell, and by a lit wire each step.
const SPREAD_EASE = 0.3;
const FEED_EASE = 0.5;
const LIT_EASE = 0.12;
// The chance that a newly lit cell sparks a glint, and the glint counts at
// which the spread and the joins add no more.
const GLINT_CHANCE = 0.003;
const MAX_SPREAD_GLINTS = 20;
const MAX_JOIN_GLINTS = 24;

// A wire or node glows while its heat is above this share of its starting
// heat.
const GLOW_HEAT = 0.25;
// The fade the cooling times are given for; other fades scale them in
// proportion.
const REFERENCE_FADE_SECONDS = 0.73;
// A node's delay after the sweep; a wire's is from 0 to twice this.
const COOL_JITTER_SECONDS = 0.03;
// How much shorter the time constant is at the furthest wires and nodes than
// at the nearest.
const WIRE_SOONER = 0.55;
const NODE_SOONER = 0.65;
// From heat to glow: above 1 dims early, below 1 stays bright until late.
const WIRE_GLOW_EXPONENT = 1.25;
const NODE_GLOW_EXPONENT = 0.75;
// Wires at or below this when a fade starts stay dark.
const COOL_FROM_ABOVE = 0.001;
// What a powered node keeps of its brightness per 60th of a second.
const NODE_DIM_PER_FRAME = 0.974;

// The dark travels back this many spread steps a second, so a small lit patch
// goes out sooner than a whole title.
const SWEEP_RATE = 90;
const MIN_SWEEP_SECONDS = 0.1;
// The least distance a fade measures, in spread steps.
const MIN_FADE_DISTANCE = 40;
// Power back within this long relights everything at once; after it, lit wires
// keep cooling until the spread reaches them.
const SNAP_BACK_MS = 150;

/**
 * What the simulation changes as it runs. Per-cell arrays are indexed as the
 * scene's are, and a spread step swaps each `next` array with its partner.
 *
 * @typedef {object} SimState
 * @property {Float32Array} brightness
 * @property {Float32Array} nextBrightness
 * @property {Float32Array} signal - The strength each cell passes on.
 * @property {Float32Array} nextSignal
 * @property {Int32Array} sourceStep - The step each cell's light left the
 *   pointer.
 * @property {Int32Array} nextSourceStep
 * @property {Uint8Array} fresh - Cells the last step reached.
 * @property {Uint8Array} nextFresh
 * @property {Float32Array} fed - Cells fed since the last step.
 * @property {number[]} fedCells - The cells set in `fed`.
 * @property {boolean} fedThisFrame
 * @property {Int32Array} fedStep - The step each cell was last fed.
 * @property {Float64Array} litAt - The frame time each cell last lit; a
 *   double, because frame times grow for as long as the page is open.
 * @property {Int32Array} litStep - The step each cell last lit.
 * @property {Uint8Array} stillCooling - Lit wires that keep cooling after the
 *   power returns.
 * @property {boolean} anyStillCooling - Whether `stillCooling` may have any.
 * @property {Float32Array} shown - The brightness drawn, after rise and
 *   flicker.
 * @property {Int32Array} reached - Work list of cell and neighbor pairs, each
 *   cell at most once per pass.
 * @property {number} stepCount
 * @property {number} stepCredit - The part of a step carried to the next
 *   frame.
 * @property {number} maxBrightness - The brightest wire, or a stronger feed.
 * @property {number} maxNodeBrightness
 * @property {boolean} powered
 * @property {boolean} wasPowered - Last frame's `powered`.
 * @property {number} poweredUntil - A frame time.
 * @property {number} poweredSeconds - Since the power came on.
 * @property {number} fadeStart - The frame time of the last power cut; -1
 *   while powered or before one.
 * @property {Feeder[]} feeders
 * @property {Glint[]} glints
 * @property {NodeState[]} nodes - In the order of scene.nodes.
 */

/**
 * A point fed for a while, from pulse(), sparkle() or idle sparks.
 *
 * @typedef {object} Feeder
 * @property {number} x - CSS px on the canvas.
 * @property {number} y - CSS px on the canvas.
 * @property {number} strength - As for feedAt().
 * @property {number} radius - CSS px.
 * @property {number} framesLeft - In 60ths of a second.
 */

/**
 * A sparkle in the glow look.
 *
 * @typedef {object} Glint
 * @property {number} x - CSS px on the canvas.
 * @property {number} y - CSS px on the canvas.
 * @property {number} size - CSS px.
 * @property {number} angle - Radians.
 * @property {number} age - In 60ths of a second.
 * @property {number} lifetime - In 60ths of a second.
 * @property {boolean} burning - Whether a power cut has sped it up.
 */

/**
 * @typedef {object} NodeState
 * @property {number} brightness
 * @property {number} size - A share of the full radius.
 * @property {number} heat - A sprite index, from hot (0) to ember (3).
 * @property {boolean} cooling
 * @property {number} startBrightness - When it started cooling.
 * @property {number} coolStart - The frame time of the power cut.
 * @property {number} distance - From fadeDistance(), or -1 until known.
 */

/**
 * What a fade records when it starts. One per engine, kept across rebuilds.
 *
 * @typedef {object} Fade
 * @property {boolean} active
 * @property {number} step - The spread step at the start.
 * @property {number} maxDistance - From the pointer to the furthest lit wire,
 *   in spread steps.
 * @property {number} startTime - The frame time of the power cut.
 * @property {number} sweepSeconds - How long the dark takes to travel back.
 * @property {?Float32Array} startBrightness - Per cell.
 */

/**
 * A dark, unpowered simulation of a scene.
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
    fedThisFrame: false,
    fedStep: new Int32Array(size).fill(NEVER_FED_STEP),
    litAt: new Float64Array(size),
    litStep: new Int32Array(size).fill(NEVER_LIT_STEP),
    stillCooling: new Uint8Array(size),
    anyStillCooling: false,
    shown: new Float32Array(size),
    reached: new Int32Array(scene.lineCells.length * 2),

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
 * The record before any fade.
 *
 * @returns {Fade}
 */
export function createFade() {
  return { active: false, step: 0, maxDistance: MIN_FADE_DISTANCE, startTime: 0, sweepSeconds: MIN_SWEEP_SECONDS, startBrightness: null };
}

// From 0 at the pointer to 1 at the furthest lit wire.
const fadeDistance = (fadeStep, maxDistance, sourceStep) => Math.min(1, Math.max(0, (fadeStep - sourceStep) / maxDistance));

// The power can go off before a step takes in the last feeding, so a cell's
// source step can be out of date.
const lightStep = (sourceStep, fedStep, i) => (sourceStep[i] > fedStep[i] ? sourceStep[i] : fedStep[i]);

// The share of its glow a wire or node keeps. The furthest from the pointer
// (distance 1) cool at once and the nearest wait sweepSeconds, so the light
// retreats toward the pointer.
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
 * Feeds the cells within a radius of a point: dark ones light at once, and
 * dimmer ones ease toward the lit level.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {FrameState} frameState
 * @param {number} x - CSS px on the canvas.
 * @param {number} y - CSS px on the canvas.
 * @param {number} strength - Raises sim.maxBrightness to at least this, which
 *   keeps the loop running.
 * @param {number} radius - CSS px.
 * @returns {boolean} Whether any cell brightened or stopped cooling.
 */
export function feedAt(scene, sim, frameState, x, y, strength, radius) {
  const { cell, cols, rows, conductance } = scene;
  const { brightness, fed, fedCells, fedStep, litAt, litStep, stillCooling } = sim;
  const { now, level } = frameState;
  const stepCount = sim.stepCount;
  const gx = x / cell + 1;
  const gy = y / cell + 1;
  const reach = radius / cell;
  const top = Math.max(1, Math.floor(gy - reach));
  const bottom = Math.min(rows - 2, Math.ceil(gy + reach));
  const left = Math.max(1, Math.floor(gx - reach));
  const right = Math.min(cols - 2, Math.ceil(gx + reach));
  let changed = false;
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) {
      const i = row * cols + col;
      if (!conductance[i]) continue;
      if (Math.hypot(col - gx, row - gy) > reach) continue;
      if (!fed[i]) fedCells.push(i);
      fed[i] = 1;
      sim.fedThisFrame = true;
      fedStep[i] = stepCount;
      if (stillCooling[i]) changed = true;
      stillCooling[i] = 0;
      const before = brightness[i];
      if (before < DARK_BELOW) {
        brightness[i] = level;
        litAt[i] = now;
        litStep[i] = stepCount;
      } else if (before < level) {
        brightness[i] += (level - before) * FEED_EASE;
      }
      if (brightness[i] !== before) changed = true;
    }
  }
  if (strength > sim.maxBrightness) sim.maxBrightness = strength;
  return changed;
}

/**
 * Adds a feeder at a random wire cell.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {number} strength - As for feedAt().
 * @param {number} radius - CSS px.
 * @param {number} frames - In 60ths of a second.
 */
export function addRandomFeeder(scene, sim, strength, radius, frames) {
  const { lineCells, cols, cell } = scene;
  if (!lineCells.length) return;
  const i = lineCells[(Math.random() * lineCells.length) | 0];
  sim.feeders.push({ x: (i % cols - 1) * cell, y: ((i / cols | 0) - 1) * cell, strength, radius, framesLeft: frames });
}

/**
 * Turns the power on or off for this frame. It stays on for a pause after
 * feeding stops, which bridges a pointer's hops between letters.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {number} time - The frame time, in milliseconds.
 * @param {number} frameScale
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
      if (sim.brightness[i] > DARK_BELOW && !sim.fed[i]) sim.stillCooling[i] = 1;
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
 * Whether nothing is left to animate.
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
 * Advances the simulation by one frame: spread steps while powered, cooling
 * otherwise.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @param {Fade} fade
 * @param {Options} options
 * @param {FrameState} frameState
 */
export function stepSimulation(scene, sim, fade, options, frameState) {
  let fedTaken = true;
  if (sim.powered) {
    const rate = spreadRate(sim, options);
    const steps = takeSteps(sim, rate, frameState.frameScale);
    if (steps) {
      const decay = stepDecay(options, rate);
      for (let k = 0; k < steps; k++) spreadStep(scene, sim, fade, options, frameState, decay);
    }
    fedTaken = steps > 0;
  } else {
    cool(scene, sim, fade, options, frameState);
  }
  if (fedTaken) {
    for (const i of sim.fedCells) sim.fed[i] = 0;
    sim.fedCells.length = 0;
  }
  sim.fedThisFrame = false;
}

// In steps per 60th of a second, easing out from 1.1 to 0.33 times the speed
// option.
const spreadRate = (sim, options) => options.speed * 0.55 * (0.6 + 1.4 * Math.exp(-sim.poweredSeconds / 1.6));

// Per step, so that a frame of steps keeps fadePerFrame.
const stepDecay = (options, rate) => Math.pow(options.fadePerFrame, 1 / rate);

// The whole steps due; the rest carries over.
function takeSteps(sim, rate, frameScale) {
  sim.stepCredit += rate * frameScale;
  let steps = 0;
  while (sim.stepCredit >= 1) {
    sim.stepCredit -= 1;
    steps++;
  }
  return steps;
}

/**
 * A frame's length in 60ths of a second, at most MAX_FRAME_SCALE.
 *
 * @param {number} lastTime - In milliseconds; 0 for the first frame since the
 *   loop started, which counts as 1.
 * @param {number} time - In milliseconds.
 * @returns {number}
 */
export function frameScaleBetween(lastTime, time) {
  return lastTime ? Math.min(MAX_FRAME_SCALE, Math.max(0, (time - lastTime) / FRAME_MS)) : 1;
}

/**
 * Whether more steps with the same feeding would change only what
 * catchUpAtRest() advances. Call it right after stepSimulation(), on a frame
 * that took a step.
 *
 * @param {Scene} scene
 * @param {SimState} sim
 * @returns {boolean}
 */
export function isSteady(scene, sim) {
  if (sim.anyStillCooling) return false;
  const { lineCells } = scene;
  // After the swap, the `next` arrays are the state before the step.
  const { brightness, signal, sourceStep, fresh, litStep } = sim;
  const { nextBrightness: brightnessBefore, nextSignal: signalBefore, nextSourceStep: sourceStepBefore, nextFresh: freshBefore } = sim;
  const step = sim.stepCount;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    if (step - litStep[i] < LONGEST_DELAY_STEPS) return false;
    if (fresh[i] !== freshBefore[i] || signal[i] !== signalBefore[i] || sourceStep[i] !== sourceStepBefore[i] + fresh[i]) return false;
    if (brightness[i] !== brightnessBefore[i] && (fresh[i] || brightnessBefore[i] > DRAWN_ABOVE)) return false;
  }
  return true;
}

/**
 * Advances a simulation at rest by the frames the loop skipped: the power, the
 * step count, refreshed wires' source steps, and the dimming of faint wires.
 * The later source steps then outrank the fed steps in lightStep(), so those
 * can stay.
 *
 * @param {Scene} scene
 * @param {SimState} sim - Steady (see isSteady()), or unpowered and dark.
 * @param {Options} options - Those the skipped frames would have used.
 * @param {boolean} feeding - Whether the resting pointer was feeding.
 * @param {number} lastTime - The last frame run, in milliseconds.
 * @param {number} time - The frame about to run, in milliseconds.
 * @returns {number} The time of the last skipped frame, or lastTime.
 */
export function catchUpAtRest(scene, sim, options, feeding, lastTime, time) {
  const from = Math.max(lastTime, time - MAX_CATCH_UP_SECONDS * 1000);
  const skipped = Math.round((time - from) / FRAME_MS) - 1;
  let previous = from;
  let steps = 0;
  let decay = 1;
  for (let k = 1; k <= skipped; k++) {
    const frameTime = from + (time - from) * k / (skipped + 1);
    const frameScale = frameScaleBetween(previous, frameTime);
    updatePower(scene, sim, frameTime, frameScale, feeding, options.pause);
    if (sim.powered) {
      const rate = spreadRate(sim, options);
      const taken = takeSteps(sim, rate, frameScale);
      if (taken) decay *= stepDecay(options, rate) ** taken;
      steps += taken;
    }
    previous = frameTime;
  }
  if (steps) {
    const { lineCells } = scene;
    const { brightness, sourceStep, fresh } = sim;
    sim.stepCount += steps;
    for (let j = 0; j < lineCells.length; j++) {
      const i = lineCells[j];
      if (fresh[i]) sourceStep[i] += steps;
      else if (brightness[i] <= DARK_BELOW) brightness[i] *= decay;
    }
  }
  return previous;
}

// Each wire takes the most recent light among itself, its feeding and its
// fresh neighbors.
function spreadStep(scene, sim, fade, options, frameState, decay) {
  const { cell, cols, conductance, lineCells, isTrunk, trunkCells, neighbors, variation, coolTime } = scene;
  const { fed, fedStep, litAt, litStep, stillCooling, glints } = sim;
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
  // For wires still cooling from the last fade.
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
        const glow = coolingGlow(coolingSeconds, (variation[i] + 1) * COOL_JITTER_SECONDS, sweepSeconds, fadeDistance(fadeStep, maxDistance, lightStep(sourceStep, fedStep, i)), coolTime[i], WIRE_SOONER, fadeSeconds, WIRE_GLOW_EXPONENT);
        next = Math.min(lit, startBrightness[i] * glow);
        if (next < DARK_BELOW) stillCooling[i] = 0;
        else anyStillCooling = true;
      } else {
        // Lit wires settle to the lit level; dark ones decay.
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

// Runs before the swap. Returns the step's brightest wire.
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

// Trunks carry the spread two extra cells per step.
function carryAlongTrunks(sim, trunkCells, isTrunk, neighbors, now, level, step) {
  const { brightness, signal, sourceStep, fresh, litAt, litStep, stillCooling, reached } = sim;
  for (let pass = 0; pass < 2; pass++) {
    let count = 0;
    for (const i of trunkCells) {
      if (fresh[i] || brightness[i] >= DARK_BELOW) continue;
      for (let k = 0; k < 8; k++) {
        const neighbor = i + neighbors[k];
        if (isTrunk[neighbor] && fresh[neighbor] && brightness[neighbor] >= DARK_BELOW) {
          reached[count++] = i;
          reached[count++] = neighbor;
          break;
        }
      }
    }
    if (!count) break;
    for (let q = 0; q < count; q += 2) {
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

// Wires still cooling from an earlier fade also carry the spread two extra
// cells per step.
function carryThroughCooling(sim, lineCells, neighbors, now, level, step) {
  const { brightness, signal, sourceStep, fresh, litAt, litStep, stillCooling, reached } = sim;
  let anyStillCooling = false;
  for (let pass = 0; pass < 2; pass++) {
    let count = 0;
    for (let j = 0; j < lineCells.length; j++) {
      const i = lineCells[j];
      if (!stillCooling[i] || fresh[i]) continue;
      anyStillCooling = true;
      for (let k = 0; k < 8; k++) {
        const neighbor = i + neighbors[k];
        if (fresh[neighbor] && sourceStep[neighbor] > sourceStep[i]) {
          reached[count++] = i;
          reached[count++] = neighbor;
          break;
        }
      }
    }
    for (let q = 0; q < count; q += 2) {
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

// Runs once a frame, since cooling follows the clock and not the spread's
// steps.
function cool(scene, sim, fade, options, frameState) {
  const { lineCells, coolTime, variation } = scene;
  const { brightness, fresh, sourceStep, fedStep } = sim;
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
      next = start * coolingGlow(elapsedSeconds, (variation[i] + 1) * COOL_JITTER_SECONDS, sweepSeconds, fadeDistance(fadeStep, maxDistance, lightStep(sourceStep, fedStep, i)), coolTime[i], WIRE_SOONER, fadeSeconds, WIRE_GLOW_EXPONENT);
    }
    brightness[i] = next;
    fresh[i] = 0;
    if (next > maxBrightness) maxBrightness = next;
  }
  sim.maxBrightness = maxBrightness;
}

function startFade(scene, sim, fade, options) {
  const { lineCells } = scene;
  const { brightness, sourceStep, fedStep } = sim;
  let furthest = MIN_FADE_DISTANCE;
  for (let j = 0; j < lineCells.length; j++) {
    const i = lineCells[j];
    fade.startBrightness[i] = brightness[i];
    if (brightness[i] > DARK_BELOW) {
      const distance = sim.stepCount - lightStep(sourceStep, fedStep, i);
      if (distance > furthest) furthest = distance;
    }
  }
  fade.active = true;
  fade.step = sim.stepCount;
  fade.maxDistance = furthest;
  fade.startTime = sim.fadeStart;
  fade.sweepSeconds = Math.max(MIN_SWEEP_SECONDS, Math.min(options.sweep, furthest / SWEEP_RATE));
}

/**
 * Updates one node for this frame. Powered, it follows its wire but dims
 * slowly; otherwise it cools as the wires do, until its wire is lit again.
 *
 * @param {SceneNode} node
 * @param {NodeState} state - The node's entry in sim.nodes.
 * @param {number} shown - Its wire's drawn brightness.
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
  if (state.distance < 0 && fade.active) state.distance = fadeDistance(fade.step, fade.maxDistance, lightStep(sim.sourceStep, sim.fedStep, cell));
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
