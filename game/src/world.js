// The sandbox itself: build and play modes, the four challenge scenes, editing
// (spawn, drag, rotate, connect, delete, undo), particles, screen shake and the
// win/fail rules. It owns an engine and a particle list; drawing lives in render.js.

import { CHALLENGES, FIELD, MATERIALS, MAX_PARTS, PARTS, UNDO_DEPTH } from './config.js';
import { anchorWorld, createEngine, toLocal } from './engine.js';
import { range } from './random.js';

const SKY_LINE_Y = 150;
const HOLD_SECONDS = 2;
const REST_SPEED = 55;

export function createWorld(random) {
  const engine = createEngine();
  const state = {
    engine,
    mode: 'build',
    challengeId: 'free',
    challenge: null,
    particles: [],
    shake: 0,
    time: 0,
    tool: { partId: 'plank', material: 'wood', connectFrom: null },
    selected: null,
    snap: false,
    message: '',
    messageTimer: 0,
  };
  const undoStack = [];
  let seedCounter = 1;

  function partDef(partId) {
    return PARTS.find((p) => p.id === partId) || PARTS[0];
  }

  function challengeDef(id) {
    return CHALLENGES.find((c) => c.id === id) || null;
  }

  function partsUsed() {
    return engine.bodies.filter((b) => b.playerPlaced && !b.dead).length;
  }

  function budget() {
    const def = challengeDef(state.challengeId);
    return def ? def.budget : MAX_PARTS;
  }

  function say(text) {
    state.message = text;
    state.messageTimer = 3.2;
  }

  // ---- scene construction -------------------------------------------------

  function addStatic(x, y, w, h, angle = 0) {
    return engine.addBody({
      shape: 'rect', x, y, w, h, angle, material: 'stone', kind: 'static', partId: 'static', isStatic: true, seed: 3,
    });
  }

  function groundSpan(x0, x1) {
    addStatic((x0 + x1) / 2, FIELD.groundY + 42, x1 - x0, 84);
  }

  function walls() {
    addStatic(-24, FIELD.height / 2, 48, FIELD.height * 2);
    addStatic(FIELD.width + 24, FIELD.height / 2, 48, FIELD.height * 2);
  }

  function goldenBox(x, y, role) {
    return engine.addBody({
      shape: 'rect', x, y, w: 52, h: 52, material: 'metal', kind: 'part', partId: 'box', role, seed: 9,
    });
  }

  function goldenOrb(x, y) {
    return engine.addBody({
      shape: 'circle', x, y, r: 23, material: 'metal', kind: 'part', partId: 'ball', role: 'orb', seed: 11,
    });
  }

  function setup(id) {
    engine.clear();
    undoStack.length = 0;
    state.particles.length = 0;
    state.selected = null;
    state.tool.connectFrom = null;
    state.mode = 'build';
    state.challengeId = id;
    state.time = 0;
    state.shake = 0;
    const challenge = { won: false, failed: false, holdTimer: 0, target: null, skyLine: 0, payload: null, orb: null, orbStartY: 0 };
    state.challenge = challenge;
    walls();

    if (id === 'bridge') {
      groundSpan(-40, 520);
      groundSpan(770, FIELD.width + 40);
      challenge.payload = goldenBox(320, FIELD.groundY - 26, 'payload');
      challenge.target = { x: 930, y: FIELD.groundY - 96, w: 170, h: 96 };
    } else if (id === 'topple') {
      groundSpan(-40, FIELD.width + 40);
      const baseX = 900;
      for (let row = 0; row < 4; row += 1) {
        for (let col = 0; col < 2; col += 1) {
          engine.addBody({
            shape: 'rect',
            x: baseX + col * 58 - 29,
            y: FIELD.groundY - 28 - row * 57,
            w: 56, h: 56, material: 'stone', kind: 'part', partId: 'box', role: 'tower', seed: row * 2 + col,
          });
        }
      }
      challenge.orb = goldenOrb(baseX, FIELD.groundY - 28 - 4 * 57 - 12);
      challenge.orbStartY = challenge.orb.y;
    } else if (id === 'sky') {
      groundSpan(-40, FIELD.width + 40);
      challenge.skyLine = SKY_LINE_Y;
    } else if (id === 'deliver') {
      groundSpan(-40, FIELD.width + 40);
      addStatic(330, 300, 460, 22, -0.3);
      addStatic(118, 228, 18, 64, 0);
      challenge.orb = goldenOrb(150, 212);
      challenge.orbStartY = challenge.orb.y;
      // The basket: two short walls on the ground at the right.
      addStatic(1006, FIELD.groundY - 26, 16, 52);
      addStatic(1126, FIELD.groundY - 26, 16, 52);
      challenge.target = { x: 1014, y: FIELD.groundY - 70, w: 104, h: 70 };
    } else {
      groundSpan(-40, FIELD.width + 40);
    }
    return challenge;
  }

  // ---- undo ---------------------------------------------------------------

  function snapshot() {
    const bodies = engine.bodies.map((b) => ({
      shape: b.shape, kind: b.kind, partId: b.partId, material: b.material, role: b.role,
      playerPlaced: b.playerPlaced, isStatic: b.isStatic, x: b.x, y: b.y, angle: b.angle,
      w: b.w, h: b.h, r: b.r, seed: b.seed,
    }));
    const index = new Map(engine.bodies.map((b, i) => [b, i]));
    const constraints = engine.constraints.map((c) => ({
      kind: c.kind, a: index.get(c.a), b: index.get(c.b), ax: c.ax, ay: c.ay, bx: c.bx, by: c.by, rest: c.rest,
    }));
    return JSON.stringify({ bodies, constraints });
  }

  function pushUndo() {
    undoStack.push(snapshot());
    if (undoStack.length > UNDO_DEPTH) undoStack.shift();
  }

  function undo() {
    const snap = undoStack.pop();
    if (!snap) {
      say('Nothing to undo.');
      return;
    }
    const data = JSON.parse(snap);
    engine.clear();
    const made = data.bodies.map((spec) => engine.addBody(spec));
    for (const c of data.constraints) {
      const con = engine.addConstraint(c.kind, made[c.a], made[c.b], c.ax, c.ay, c.bx, c.by);
      con.rest = c.rest;
    }
    state.selected = null;
    state.tool.connectFrom = null;
    const ch = state.challenge;
    if (ch) {
      ch.payload = made.find((b) => b.role === 'payload') || null;
      ch.orb = made.find((b) => b.role === 'orb') || null;
    }
    say('Undone.');
  }

  // ---- editing ------------------------------------------------------------

  function spawnAt(partId, x, y, angle) {
    if (partsUsed() >= budget()) {
      say(`Parts budget reached (${budget()}). Delete something first.`);
      return null;
    }
    const def = partDef(partId);
    if (def.kind === 'tool') return null;
    pushUndo();
    const spec = {
      shape: def.shape, x, y, angle: angle || 0, material: state.tool.material,
      kind: def.kind, partId: def.id, playerPlaced: true, seed: seedCounter++,
    };
    if (def.shape === 'circle') spec.r = def.r;
    else {
      spec.w = def.w;
      spec.h = def.h;
    }
    const body = engine.addBody(spec);
    // Wheels, motors and balloons dropped onto another part weld themselves to it.
    // A circle welds by its centre (the axle), so a spinning wheel cannot crank
    // the body it carries.
    if (def.kind === 'wheel' || def.kind === 'motor' || def.kind === 'balloon') {
      const other = engine.overlapping(body);
      if (other) {
        const theirs = toLocal(other, body.x, body.y);
        engine.addConstraint('weld', body, other, 0, 0, theirs.x, theirs.y);
        say(`${def.label} welded on.`);
      }
    }
    state.selected = body;
    return body;
  }

  function moveBody(body, x, y) {
    body.x = x;
    body.y = y;
    body.vx = 0;
    body.vy = 0;
    body.av = 0;
    engine.wake(body);
  }

  function rotateBody(body, delta) {
    body.angle += delta;
    engine.wake(body);
  }

  function deleteBody(body) {
    if (!body || body.isStatic) return;
    pushUndo();
    engine.removeBody(body);
    if (state.selected === body) state.selected = null;
    say('Part removed.');
  }

  function setMaterial(body, materialId) {
    const mat = MATERIALS[materialId];
    if (!body || !mat || body.isStatic) return;
    pushUndo();
    body.material = materialId;
    body.friction = mat.friction;
    body.restitution = mat.restitution;
    const area = body.shape === 'circle' ? Math.PI * body.r * body.r : body.w * body.h;
    body.mass = mat.density * area * 0.001;
    body.inertia = body.shape === 'circle'
      ? 0.5 * body.mass * body.r * body.r
      : (body.mass * (body.w * body.w + body.h * body.h)) / 12;
    body.invMass = 1 / body.mass;
    body.invInertia = 1 / body.inertia;
    engine.wake(body);
  }

  /** Anchor for a connect click: near a circle's centre it snaps to the axle. */
  function anchorFor(body, wx, wy) {
    if (body.shape === 'circle' && Math.hypot(wx - body.x, wy - body.y) < body.r * 0.65) return { x: 0, y: 0 };
    return toLocal(body, wx, wy);
  }

  function beginConnect(body, wx, wy) {
    if (!body) return;
    state.tool.connectFrom = { body, local: anchorFor(body, wx, wy) };
    say('Now click the second part to connect.');
  }

  function finishConnect(body, wx, wy) {
    const from = state.tool.connectFrom;
    state.tool.connectFrom = null;
    if (!from || !body || body === from.body) return;
    const def = partDef(state.tool.partId);
    if (def.kind !== 'tool') return;
    pushUndo();
    const local = anchorFor(body, wx, wy);
    engine.addConstraint(def.tool, from.body, body, from.local.x, from.local.y, local.x, local.y);
    say(`${def.label} connected.`);
  }

  function clearPlayerParts() {
    pushUndo();
    for (const body of [...engine.bodies]) {
      if (body.playerPlaced) engine.removeBody(body);
    }
    state.selected = null;
    say('Your parts are cleared. Undo brings them back.');
  }

  // ---- particles ------------------------------------------------------------

  function burst(x, y, count, colors, speed, life, gravity, size) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * Math.PI * 2;
      const v = range(random, speed * 0.25, speed);
      state.particles.push({
        x, y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v - speed * 0.25,
        life: 0,
        maxLife: range(random, life * 0.5, life),
        size: range(random, size * 0.5, size),
        color: colors[Math.floor(random() * colors.length)],
        gravity,
      });
    }
    if (state.particles.length > 700) state.particles.splice(0, state.particles.length - 700);
  }

  function stepParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        state.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.vx *= 1 - 1.6 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  // ---- challenge rules ------------------------------------------------------

  function insideTarget(body, target) {
    return body.x > target.x && body.x < target.x + target.w && body.y > target.y && body.y < target.y + target.h;
  }

  function evaluate(dt, events) {
    const ch = state.challenge;
    if (!ch || ch.won) return;
    const id = state.challengeId;
    if (id === 'bridge') {
      const payload = ch.payload;
      if (!payload || payload.dead) return;
      if (payload.y > FIELD.groundY + 160 && !ch.failed) {
        ch.failed = true;
        events.failedNow = true;
        say('The payload fell into the chasm. Press R to reset the challenge.');
      }
      if (insideTarget(payload, ch.target) && Math.hypot(payload.vx, payload.vy) < REST_SPEED) {
        ch.holdTimer += dt;
        if (ch.holdTimer >= 1.2) win(events);
      } else {
        ch.holdTimer = 0;
      }
    } else if (id === 'topple') {
      const orb = ch.orb;
      if (orb && !orb.dead && orb.y > FIELD.groundY - 40 && orb.y - ch.orbStartY > 120) win(events);
    } else if (id === 'sky') {
      let above = false;
      for (const body of engine.bodies) {
        if (!body.playerPlaced || body.dead) continue;
        const top = body.shape === 'circle'
          ? body.y - body.r
          : body.y - (Math.abs(Math.cos(body.angle)) * body.hh + Math.abs(Math.sin(body.angle)) * body.hw);
        if (top < ch.skyLine) {
          above = true;
          break;
        }
      }
      if (above) {
        ch.holdTimer += dt;
        if (ch.holdTimer >= HOLD_SECONDS) win(events);
      } else {
        ch.holdTimer = 0;
      }
    } else if (id === 'deliver') {
      const orb = ch.orb;
      if (!orb || orb.dead) return;
      if (insideTarget(orb, ch.target) && Math.hypot(orb.vx, orb.vy) < REST_SPEED) {
        ch.holdTimer += dt;
        if (ch.holdTimer >= 1.2) win(events);
      } else {
        ch.holdTimer = 0;
      }
    }
  }

  function win(events) {
    state.challenge.won = true;
    events.wonNow = true;
    burst(FIELD.width / 2, 220, 130, ['#ffb03a', '#5ee08a', '#6ec3ff', '#ff7a66', '#eef3fa'], 420, 1.6, 500, 5);
    say('Challenge complete! Press Esc for the menu, or keep building.');
  }

  // ---- stepping -------------------------------------------------------------

  function step(dt) {
    const events = { impacts: [], explosions: [], pops: [], wonNow: false, failedNow: false };
    state.time += dt;
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (state.mode === 'play') {
      engine.step(dt, events);
      for (const impact of events.impacts) {
        const metal = impact.a.material === 'metal' || impact.b.material === 'metal';
        burst(
          impact.x, impact.y,
          Math.min(14, 3 + Math.floor(impact.strength)),
          metal ? ['#ffd166', '#ffb03a'] : ['#c9b896', '#a08c68'],
          60 + impact.strength * 14, 0.55, 300, 3.4,
        );
        state.shake = Math.min(9, state.shake + impact.strength * 0.16);
      }
      for (const boom of events.explosions) {
        burst(boom.x, boom.y, 60, ['#ff8c42', '#ff5e3a', '#ffd166', '#5a4a3a'], 520, 0.9, 200, 5);
        state.shake = Math.min(16, state.shake + 10);
      }
      for (const pop of events.pops) {
        burst(pop.x, pop.y, 16, ['#ff7a66', '#ffd9d2'], 240, 0.5, 120, 3.6);
      }
      evaluate(dt, events);
    }
    stepParticles(dt);
    state.shake *= Math.max(0, 1 - 5 * dt);
    if (state.shake < 0.05) state.shake = 0;
    return events;
  }

  function setMode(mode) {
    state.mode = mode;
    if (mode === 'play') {
      for (const body of engine.bodies) engine.wake(body);
      say('Physics running. Space returns to build mode.');
    } else {
      say('Build mode. Space runs the physics.');
    }
  }

  return {
    state,
    setup,
    beginEdit: pushUndo,
    spawnAt,
    moveBody,
    rotateBody,
    deleteBody,
    setMaterial,
    beginConnect,
    finishConnect,
    clearPlayerParts,
    undo,
    step,
    setMode,
    partsUsed,
    budget,
    partDef,
    challengeDef,
    anchorWorld,
  };
}
