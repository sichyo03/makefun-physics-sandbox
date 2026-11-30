// The sandbox itself: build and play modes, the four challenge scenes, editing
// (spawn, drag, rotate, connect, delete, undo), particles, screen shake and the
// win/fail rules. It owns an engine and a particle list; drawing lives in render.js.

import { CHALLENGES, FIELD, MATERIALS, MAX_PARTS, PARTS, UNDO_DEPTH, starsForParts } from './config.js';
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
    rings: [],
    // Parts consumed by play (exploded bombs, popped balloons). They leave
    // the scene, so partsUsed() no longer counts them — but a win still
    // used them, so win() adds them back for the star rating.
    consumed: 0,
    shake: 0,
    time: 0,
    tool: { partId: 'plank', material: 'wood', connectFrom: null },
    selected: null,
    // The body the mouse is currently holding in a drag (main.js keeps
    // this in step with its dragBody). Sky's hold ignores it and
    // everything joined to it: a part held above the line by the
    // player's hand is not a build holding there (see evaluate).
    heldBody: null,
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

  /** Challenge furniture the player must work around, never edit directly:
   * the golden payload, the golden orbs and the Topple tower. Dragging any
   * of them straight to its goal (or deleting the tower box by box) would
   * win every challenge with zero parts built, so move, rotate, delete and
   * repaint refuse them with a pointer to the real job. Ropes, springs and
   * welds may still attach — carrying the payload on a vehicle you built
   * is the game. */
  function isGoalBody(body) {
    return !!body && (body.role === 'payload' || body.role === 'orb' || body.role === 'tower');
  }

  function explainGoalLock(body) {
    if (!body) return;
    if (body.role === 'payload') say("The payload can't be moved — build it a way across.");
    else if (body.role === 'orb') say("The orb can't be moved — build its way there.");
    else say("The tower is the target — knock it down, don't move it.");
  }

  /** Radius of the circle that bounds a body — a cheap proximity measure
   * for "are these two parts touching?" (see the weld rule in
   * finishConnect). */
  function boundingRadius(body) {
    return body.shape === 'circle' ? body.r : Math.hypot(body.hw, body.hh);
  }

  /** Every body rigidly welded to `body` (itself included): a welded cart,
   * scaffold or tower is one assembly, and the editor moves and rotates
   * it as one (see moveBody / rotateBody). Ropes and springs are flexible
   * and do not join an assembly. With `allKinds`, every constraint counts
   * — used for the mouse-held set in Sky's hold (see evaluate). */
  function weldAssembly(body, allKinds = false) {
    const seen = new Set([body]);
    const queue = [body];
    while (queue.length > 0) {
      const current = queue.pop();
      for (const con of engine.constraints) {
        if (!allKinds && con.kind !== 'weld') continue;
        const other = con.a === current ? con.b : con.b === current ? con.a : null;
        if (other && !other.dead && !seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    return seen;
  }

  /** The goal body that locks `body` against editor drags, or null. The
   * lock reaches past the goal body itself: dragging a plank welded to
   * the payload (or roped to it, then hauling the plank across the
   * chasm in build mode) stored the editor's teleport as constraint
   * stretch, and play mode released it as a tractor yank — a spring
   * stretched that way won Bridge with one plank and no bridge, and a
   * weld made across the whole field (a weld's rest length is zero, so
   * it pulls its anchors together from any distance) won Topple with
   * one box and no hit on the tower. So a body whose weld assembly
   * holds a goal body, or that is roped / sprung to such an assembly,
   * cannot be dragged or rotated in the editor either. Connecting to
   * the payload is still fair game, and so is carrying it in play
   * mode on a vehicle that drives or flies there under physics — only
   * the editor teleport is closed. Deleting your own joined part (or
   * undoing the join) frees the rest. */
  function goalLockFor(body) {
    if (!body) return null;
    const assembly = weldAssembly(body);
    for (const member of assembly) {
      if (isGoalBody(member)) return member;
    }
    for (const con of engine.constraints) {
      const aIn = assembly.has(con.a);
      const bIn = assembly.has(con.b);
      if (aIn === bIn) continue;
      const outside = aIn ? con.b : con.a;
      if (outside.dead) continue;
      for (const member of weldAssembly(outside)) {
        if (isGoalBody(member)) return member;
      }
    }
    return null;
  }

  function explainJoinedLock(lock) {
    if (!lock) return;
    const name = lock.role === 'payload' ? 'the payload' : lock.role === 'orb' ? 'the orb' : 'the tower';
    say(`That part is joined to ${name} — delete it or undo the join (Ctrl+Z) to move it.`);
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
    state.rings.length = 0;
    state.consumed = 0;
    state.selected = null;
    state.heldBody = null;
    state.tool.connectFrom = null;
    state.mode = 'build';
    state.challengeId = id;
    state.time = 0;
    state.shake = 0;
    const challenge = { won: false, failed: false, holdTimer: 0, holdNeeded: 0, target: null, skyLine: 0, payload: null, orb: null, orbStartY: 0, stars: 0, partsAtWin: 0 };
    state.challenge = challenge;
    walls();

    if (id === 'bridge') {
      groundSpan(-40, 520);
      groundSpan(770, FIELD.width + 40);
      challenge.holdNeeded = 1.2;
      challenge.payload = goldenBox(320, FIELD.groundY - 26, 'payload');
      challenge.target = { x: 930, y: FIELD.groundY - 96, w: 170, h: 96 };
    } else if (id === 'topple') {
      groundSpan(-40, FIELD.width + 40);
      // The tower is welded rigid, stacked exact (56px rows, no drop gaps),
      // with its top row spread into a notch that cradles the orb. As first
      // built — loose boxes at 57px spacing with the orb dropped 18px onto
      // the seam between the top pair — the tower toppled by itself: resting
      // solver jitter (~50 px/s, above the sleep speed) drifted the top boxes
      // apart, the orb wedged into the seam, and the whole stack fell at
      // ~3.4s with zero player parts, auto-winning the challenge for three
      // stars. Welded (two welds per joint — one weld is a hinge) the tower
      // stands until something actually hits it, then tips as one piece and
      // the orb rolls out of its notch onto the ground.
      const baseX = 900;
      const towerBoxes = [];
      for (let row = 0; row < 4; row += 1) {
        for (let col = 0; col < 2; col += 1) {
          const spread = row === 3 ? 32 : 29;
          towerBoxes.push(engine.addBody({
            shape: 'rect',
            x: baseX + (col === 0 ? -spread : spread),
            y: FIELD.groundY - 28 - row * 56,
            w: 56, h: 56, material: 'stone', kind: 'part', partId: 'box', role: 'tower', seed: row * 2 + col,
          }));
        }
      }
      const weldAt = (a, b, wx, wy) => {
        const la = toLocal(a, wx, wy);
        const lb = toLocal(b, wx, wy);
        engine.addConstraint('weld', a, b, la.x, la.y, lb.x, lb.y);
      };
      for (let row = 0; row < 3; row += 1) {
        for (let col = 0; col < 2; col += 1) {
          const a = towerBoxes[row * 2 + col];
          const b = towerBoxes[(row + 1) * 2 + col];
          const jointY = (a.y + b.y) / 2;
          weldAt(a, b, a.x - 14, jointY);
          weldAt(a, b, a.x + 14, jointY);
        }
      }
      for (let row = 0; row < 4; row += 1) {
        const a = towerBoxes[row * 2];
        const b = towerBoxes[row * 2 + 1];
        weldAt(a, b, baseX, a.y - 14);
        weldAt(a, b, baseX, a.y + 14);
      }
      // The orb rests in the top row's notch (top surface y 432, orb centre
      // 418) instead of dropping onto a flat seam it can wedge apart.
      challenge.orb = goldenOrb(baseX, FIELD.groundY - 28 - 3 * 56 - 42);
      challenge.orbStartY = challenge.orb.y;
    } else if (id === 'sky') {
      groundSpan(-40, FIELD.width + 40);
      challenge.holdNeeded = HOLD_SECONDS;
      challenge.skyLine = SKY_LINE_Y;
    } else if (id === 'deliver') {
      groundSpan(-40, FIELD.width + 40);
      challenge.holdNeeded = 1.2;
      // The starting ramp sits fully right of the 172px toolbar: at the old
      // centre (330) its high end and the orb spawn (x 150) hid behind the
      // toolbar, so the player could not see where the orb starts. Shifted
      // to 410 the whole ramp (x 190-630) and the orb (x 230) are in view.
      // The slope is +0.3 (high at the left, low at the right): at -0.3 the
      // orb spawned 110px above the low end, fell off the left, and ended
      // against the left wall — the challenge as written ("roll the orb
      // down into the basket") needs it rolling right, off the low end at
      // x 630, for the player's build to carry over the basket wall.
      addStatic(410, 300, 460, 22, 0.3);
      addStatic(198, 228, 18, 64, 0);
      challenge.orb = goldenOrb(230, 212);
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
      w: b.w, h: b.h, r: b.r, seed: b.seed, spinDir: b.spinDir,
    }));
    const index = new Map(engine.bodies.map((b, i) => [b, i]));
    const constraints = engine.constraints.map((c) => ({
      kind: c.kind, a: index.get(c.a), b: index.get(c.b), ax: c.ax, ay: c.ay, bx: c.bx, by: c.by, rest: c.rest,
    }));
    return JSON.stringify({ bodies, constraints, consumed: state.consumed });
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
    state.consumed = data.consumed || 0;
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
    if (isGoalBody(body)) {
      explainGoalLock(body);
      return;
    }
    const lock = goalLockFor(body);
    if (lock) {
      explainJoinedLock(lock);
      return;
    }
    // A welded assembly moves as one: dragging a cart's deck used to
    // leave its welded wheels behind, and play mode then snapped the
    // welds shut from wherever the editor had left them — the build
    // you placed was not the build that ran. Every member shifts by
    // the same delta, so the assembly keeps its built shape.
    const dx = x - body.x;
    const dy = y - body.y;
    for (const member of weldAssembly(body)) {
      member.x += dx;
      member.y += dy;
      member.vx = 0;
      member.vy = 0;
      member.av = 0;
      engine.wake(member);
    }
  }

  function rotateBody(body, delta) {
    if (isGoalBody(body)) {
      explainGoalLock(body);
      return;
    }
    const lock = goalLockFor(body);
    if (lock) {
      explainJoinedLock(lock);
      return;
    }
    // Rotate the whole welded assembly around the selected body, for
    // the same reason moveBody shifts it whole: turning one part of a
    // rigid build must not tear its welds apart in the editor.
    const cos = Math.cos(delta);
    const sin = Math.sin(delta);
    for (const member of weldAssembly(body)) {
      const rx = member.x - body.x;
      const ry = member.y - body.y;
      member.x = body.x + rx * cos - ry * sin;
      member.y = body.y + rx * sin + ry * cos;
      member.angle += delta;
      engine.wake(member);
    }
  }

  /** Flip a motor's drive direction, so a cart can be built to drive left
   * as well as right. The rim arrow (render.js) always shows the current
   * direction, which is what makes the build predictable before play. */
  function flipMotor(body) {
    if (!body || body.kind !== 'motor') return;
    pushUndo();
    body.spinDir = body.spinDir === -1 ? 1 : -1;
    engine.wake(body);
    say(body.spinDir === 1 ? 'Motor flipped — now drives right.' : 'Motor flipped — now drives left.');
  }

  function deleteBody(body) {
    if (!body || body.isStatic) return;
    if (isGoalBody(body)) {
      explainGoalLock(body);
      return;
    }
    pushUndo();
    engine.removeBody(body);
    if (state.selected === body) state.selected = null;
    say('Part removed.');
  }

  function setMaterial(body, materialId) {
    const mat = MATERIALS[materialId];
    if (!body || !mat || body.isStatic) return;
    if (isGoalBody(body)) {
      explainGoalLock(body);
      return;
    }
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
    // A weld pins its two anchors together (rest length zero), so a
    // weld made between distant parts is a tractor: play mode yanks
    // them together from across the field — welding the Topple orb to
    // a ground box won the challenge with one part and no hit on the
    // tower. Welds therefore join touching parts only, like the
    // auto-weld on spawn (which needs an overlap). Ropes and springs
    // rest at the distance they were made, so a long suspension cable
    // stores no yank and stays legal at any length.
    if (def.tool === 'weld') {
      const gap = Math.hypot(body.x - from.body.x, body.y - from.body.y)
        - boundingRadius(body) - boundingRadius(from.body);
      if (gap > 24) {
        say('Welds join touching parts — move them together first.');
        return;
      }
    }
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

  /** Blast rings expand and fade over 0.6s, so an explosion's force reads in a still frame. */
  function stepRings(dt) {
    for (let i = state.rings.length - 1; i >= 0; i -= 1) {
      const ring = state.rings[i];
      ring.life += dt;
      if (ring.life >= ring.maxLife) state.rings.splice(i, 1);
    }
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
        if (ch.holdTimer >= ch.holdNeeded) win(events);
      } else {
        ch.holdTimer = 0;
      }
    } else if (id === 'topple') {
      const orb = ch.orb;
      if (orb && !orb.dead && orb.y > FIELD.groundY - 40 && orb.y - ch.orbStartY > 120) win(events);
    } else if (id === 'sky') {
      // The mouse-held body and everything joined to it (weld, rope or
      // spring) do not count: play-mode drag servos the held body to
      // the pointer, so holding one box above the line for two seconds
      // won three stars with a single part and no build at all (probe:
      // won at 2.27s, partsAtWin 1). The hand is not a tether — a
      // balloon roped to a mouse-held deck is mouse-anchored too. A
      // separate build holding on its own still counts while the
      // player drags something else.
      const held = state.heldBody && !state.heldBody.dead ? weldAssembly(state.heldBody, true) : null;
      let above = false;
      for (const body of engine.bodies) {
        if (!body.playerPlaced || body.dead) continue;
        if (held && held.has(body)) continue;
        const top = body.shape === 'circle'
          ? body.y - body.r
          : body.y - (Math.abs(Math.cos(body.angle)) * body.hh + Math.abs(Math.sin(body.angle)) * body.hw);
        // The part must still be in view (centre above y -80, just past
        // the frame's top edge): a lone balloon crosses the line at
        // ~1.3s and leaves the frame at ~1.8s, so counting it wherever
        // it went won the challenge at 3.3s with the balloon 510px
        // above the frame — a three-star win for one part, decided
        // entirely off-screen. Holding means staying at the line where
        // the player can see it: a tethered airship, a weighted build
        // that hovers, or a scaffold that reaches.
        if (top < ch.skyLine && body.y > -80) {
          above = true;
          break;
        }
      }
      if (above) {
        ch.holdTimer += dt;
        if (ch.holdTimer >= ch.holdNeeded) win(events);
      } else {
        ch.holdTimer = 0;
      }
    } else if (id === 'deliver') {
      const orb = ch.orb;
      if (!orb || orb.dead) return;
      if (insideTarget(orb, ch.target) && Math.hypot(orb.vx, orb.vy) < REST_SPEED) {
        ch.holdTimer += dt;
        if (ch.holdTimer >= ch.holdNeeded) win(events);
      } else {
        ch.holdTimer = 0;
      }
    }
  }

  function win(events) {
    state.challenge.won = true;
    events.wonNow = true;
    // Score the win by thrift: parts used against the challenge budget.
    // Exploded bombs and popped balloons count too — without them a
    // one-bomb Topple win scored "0 of 16 parts used".
    const used = partsUsed() + state.consumed;
    const limit = budget();
    state.challenge.partsAtWin = used;
    state.challenge.stars = starsForParts(used, limit);
    burst(FIELD.width / 2, 220, 130, ['#ffb03a', '#5ee08a', '#6ec3ff', '#ff7a66', '#eef3fa'], 420, 1.6, 500, 5);
    say(`Challenge complete — ${used} of ${limit} parts used! Esc for the menu, or rebuild it leaner.`);
  }

  // ---- stepping -------------------------------------------------------------

  function step(dt) {
    const events = { impacts: [], explosions: [], pops: [], wonNow: false, failedNow: false };
    state.time += dt;
    if (state.messageTimer > 0) state.messageTimer -= dt;
    if (state.mode === 'play') {
      engine.step(dt, events);
      // Dust and shake are for real hits only. A resting contact reports an
      // approach speed of 20-40 px/s (gravity cancelled each substep), so
      // keying on impulse made every settled stack puff every step until
      // the particle cap fogged the scene. Speed 70 is the engine's own
      // bounce gate: at or above it, something actually arrived. Only the
      // four hardest hits per step puff, so a pile-up reads as impacts,
      // not fog.
      const hits = events.impacts
        .filter((impact) => impact.speed >= 70)
        .sort((a, b) => b.speed - a.speed)
        .slice(0, 4);
      for (const impact of hits) {
        const metal = impact.a.material === 'metal' || impact.b.material === 'metal';
        // Fewer, larger puffs: dust reads as weight at screenshot size instead
        // of uniform speckle.
        burst(
          impact.x, impact.y,
          Math.min(9, 2 + Math.floor(impact.speed / 60)),
          metal ? ['#ffd166', '#ffb03a'] : ['#c9b896', '#a08c68'],
          40 + impact.speed * 0.45, 0.7, 300, 4.4,
        );
        state.shake = Math.min(9, state.shake + impact.speed * 0.004);
      }
      for (const boom of events.explosions) {
        burst(boom.x, boom.y, 44, ['#ff8c42', '#ff5e3a', '#ffd166', '#5a4a3a'], 520, 0.9, 200, 6);
        state.rings.push({ x: boom.x, y: boom.y, life: 0, maxLife: 0.6, maxR: 150 });
        state.shake = Math.min(16, state.shake + 10);
      }
      for (const pop of events.pops) {
        burst(pop.x, pop.y, 14, ['#ff7a66', '#ffd9d2'], 240, 0.5, 120, 4);
      }
      state.consumed += events.explosions.length + events.pops.length;
      evaluate(dt, events);
    }
    stepParticles(dt);
    stepRings(dt);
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
    isGoalBody,
    explainGoalLock,
    goalLockFor,
    explainJoinedLock,
    spawnAt,
    moveBody,
    rotateBody,
    flipMotor,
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
