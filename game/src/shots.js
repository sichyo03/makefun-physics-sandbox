// The screenshot scenes behind ?shot=cover|collapse|flight|result. Each one builds a
// real scene with the real rules — a bridge with its payload, a tower mid-collapse, a
// balloon vehicle mid-flight, a challenge just won — then steps the physics a fixed
// number of frames, so the same seed always gives the same frame.

import { FIELD, PARTS, STEP } from './config.js';
import { toLocal } from './engine.js';
import { SCREEN_GAME } from './render.js';

function partDef(partId) {
  return PARTS.find((p) => p.id === partId);
}

function addPart(world, partId, x, y, angle, material, extra = {}) {
  const def = partDef(partId);
  const spec = {
    shape: def.shape, x, y, angle: angle || 0, material: material || 'wood',
    kind: def.kind, partId: def.id, playerPlaced: true, seed: 5 + Math.floor(x) % 7,
    ...extra,
  };
  if (def.shape === 'circle') spec.r = def.r;
  else {
    spec.w = def.w;
    spec.h = def.h;
  }
  return world.state.engine.addBody(spec);
}

function weld(world, a, b) {
  // Circles weld by their centre (the axle) so a spinning wheel cannot crank its load.
  if (a.shape === 'circle' && b.shape !== 'circle') {
    const theirs = toLocal(b, a.x, a.y);
    world.state.engine.addConstraint('weld', a, b, 0, 0, theirs.x, theirs.y);
    return;
  }
  if (b.shape === 'circle' && a.shape !== 'circle') {
    const theirs = toLocal(a, b.x, b.y);
    world.state.engine.addConstraint('weld', a, b, theirs.x, theirs.y, 0, 0);
    return;
  }
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  world.state.engine.addConstraint('weld', a, b, toLocal(a, mx, my).x, toLocal(a, mx, my).y, toLocal(b, mx, my).x, toLocal(b, mx, my).y);
}

function step(world, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) world.step(STEP);
}

/** Weld two bodies at an explicit world point (two such welds make a rigid joint). */
function weldAt(world, a, b, wx, wy) {
  world.state.engine.addConstraint('weld', a, b, toLocal(a, wx, wy).x, toLocal(a, wx, wy).y, toLocal(b, wx, wy).x, toLocal(b, wx, wy).y);
}

function buildBridge(world) {
  // Three planks welded rigid into one span: two rest well onto the platforms, the
  // third lies across their inner ends, stone counterweights welded on the outer ends.
  const a = addPart(world, 'plank', 520, FIELD.groundY - 10, 0, 'wood');
  const b = addPart(world, 'plank', 770, FIELD.groundY - 10, 0, 'wood');
  const c = addPart(world, 'plank', 645, FIELD.groundY - 28, 0, 'wood');
  const wa = addPart(world, 'box', 455, FIELD.groundY - 47, 0, 'stone');
  const wb = addPart(world, 'box', 835, FIELD.groundY - 47, 0, 'stone');
  weldAt(world, a, c, 575, FIELD.groundY - 19);
  weldAt(world, a, c, 600, FIELD.groundY - 19);
  weldAt(world, b, c, 690, FIELD.groundY - 19);
  weldAt(world, b, c, 715, FIELD.groundY - 19);
  weldAt(world, a, wa, 450, FIELD.groundY - 19);
  weldAt(world, a, wa, 475, FIELD.groundY - 19);
  weldAt(world, b, wb, 815, FIELD.groundY - 19);
  weldAt(world, b, wb, 840, FIELD.groundY - 19);
}

function coverScene(world) {
  world.setup('bridge');
  buildBridge(world);
  // The payload, mid-crossing on the bridge's top plank.
  const payload = world.state.challenge.payload;
  payload.x = 645;
  payload.y = FIELD.groundY - 63;
  // A two-balloon vehicle mid-flight on the right (balloons touching the deck).
  const deck = addPart(world, 'plank', 1020, 330, -0.1, 'wood');
  const wheelA = addPart(world, 'motor', 965, 365, 0, 'wood');
  const wheelB = addPart(world, 'wheel', 1075, 365, 0, 'wood');
  const balloonA = addPart(world, 'balloon', 975, 300, 0, 'wood');
  const balloonB = addPart(world, 'balloon', 1065, 300, 0, 'wood');
  weld(world, deck, wheelA);
  weld(world, deck, wheelB);
  weld(world, deck, balloonA);
  weld(world, deck, balloonB);
  for (const body of [deck, wheelA, wheelB, balloonA, balloonB]) {
    body.vx = 170;
    body.vy = -30;
  }
  // A small tower on the left, about to be blown apart.
  addPart(world, 'box', 340, FIELD.groundY - 28, 0, 'stone');
  addPart(world, 'box', 340, FIELD.groundY - 85, 0.04, 'stone');
  addPart(world, 'box', 346, FIELD.groundY - 142, -0.05, 'wood');
  addPart(world, 'ball', 344, FIELD.groundY - 196, 0, 'metal');
  const bomb = addPart(world, 'bomb', 288, FIELD.groundY - 21, 0, 'metal');
  bomb.fuse = 0.5;
  world.state.mode = 'play';
  step(world, 0.78);
}

function collapseScene(world) {
  world.setup('topple');
  // A wrecking ball swung into the tower, and a bomb at its base.
  const ball = addPart(world, 'ball', 660, 330, 0, 'metal');
  ball.vx = 520;
  ball.vy = 60;
  const bomb = addPart(world, 'bomb', 836, FIELD.groundY - 21, 0, 'metal');
  bomb.fuse = 0.35;
  addPart(world, 'beam', 420, FIELD.groundY - 17, 0, 'wood');
  addPart(world, 'box', 420, FIELD.groundY - 62, 0, 'wood');
  addPart(world, 'plank', 420, FIELD.groundY - 99, 0.03, 'wood');
  world.state.mode = 'play';
  step(world, 1.3);
}

function flightScene(world) {
  world.setup('sky');
  // A tall scaffold reaching for the sky line.
  for (let i = 0; i < 5; i += 1) {
    addPart(world, 'beam', 420, FIELD.groundY - 17 - i * 34.3, 0, 'wood');
  }
  addPart(world, 'plank', 420, FIELD.groundY - 17 - 5 * 34.3 - 9, 0.02, 'wood');
  // A two-balloon airship climbing past the line, a ball swinging on a rope below.
  const deck = addPart(world, 'plank', 880, 340, -0.06, 'wood');
  const balloonA = addPart(world, 'balloon', 815, 310, 0, 'wood');
  const balloonB = addPart(world, 'balloon', 945, 310, 0, 'wood');
  const wheel = addPart(world, 'motor', 880, 375, 0, 'wood');
  const cargo = addPart(world, 'ball', 880, 452, 0, 'wood');
  weld(world, deck, balloonA);
  weld(world, deck, balloonB);
  weld(world, deck, wheel);
  const deckAnchor = toLocal(deck, 880, 349);
  const ballAnchor = toLocal(cargo, 880, 426);
  world.state.engine.addConstraint('rope', deck, cargo, deckAnchor.x, deckAnchor.y, ballAnchor.x, ballAnchor.y);
  for (const body of [deck, balloonA, balloonB, wheel, cargo]) {
    body.vx = 120;
    body.vy = -110;
  }
  world.state.mode = 'play';
  step(world, 0.9);
}

function resultScene(world) {
  world.setup('bridge');
  buildBridge(world);
  addPart(world, 'beam', 1080, FIELD.groundY - 17, 0, 'metal');
  // A parked cart on the right platform and a small tower on the left: the scene
  // of a finished build, not an empty stage.
  const cart = addPart(world, 'plank', 1140, FIELD.groundY - 44, 0, 'wood');
  const cartWheelA = addPart(world, 'wheel', 1088, FIELD.groundY - 30, 0, 'wood');
  const cartWheelB = addPart(world, 'wheel', 1192, FIELD.groundY - 30, 0, 'wood');
  weld(world, cart, cartWheelA);
  weld(world, cart, cartWheelB);
  addPart(world, 'box', 300, FIELD.groundY - 28, 0, 'wood');
  addPart(world, 'box', 300, FIELD.groundY - 85, 0.03, 'stone');
  addPart(world, 'box', 306, FIELD.groundY - 142, -0.04, 'wood');
  const floater = addPart(world, 'box', 420, FIELD.groundY - 120, 0.1, 'wood');
  const floaterBalloon = addPart(world, 'balloon', 420, FIELD.groundY - 196, 0, 'wood');
  weld(world, floater, floaterBalloon);
  // The payload rests inside the target zone: the hold timer completes the challenge.
  const payload = world.state.challenge.payload;
  payload.x = 1012;
  payload.y = FIELD.groundY - 26;
  world.state.mode = 'play';
  step(world, 1.9);
}

const SCENES = {
  cover: coverScene,
  collapse: collapseScene,
  flight: flightScene,
  result: resultScene,
  start: coverScene,
  play: collapseScene,
  end: resultScene,
};

/** Stage the named scene on `world` and return what the renderer needs. */
export function stageShot(name, world) {
  const scene = SCENES[name] || coverScene;
  scene(world);
  return {
    screen: SCREEN_GAME,
    ui: {
      hover: null,
      paused: false,
      slowmo: false,
      muted: false,
      help: false,
      ghost: null,
      pointer: null,
      partsUsed: world.partsUsed(),
      budget: world.budget(),
      progress: {},
    },
  };
}
