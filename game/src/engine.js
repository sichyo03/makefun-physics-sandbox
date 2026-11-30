// Forgefall Sandbox — a compact 2D rigid-body engine written for this game.
// Rectangles (oriented boxes) and circles, impulse collisions with friction and
// restitution, distance constraints (rope, spring, weld), sleeping bodies so stacks
// can stand, balloon lift, motor wheels and bombs. Fixed-step, substepped, and
// deterministic: the same scene stepped the same way always lands the same frame.

import {
  BALLOON_LIFT,
  BOMB,
  CONSTRAINT_STIFFNESS,
  GRAVITY,
  MATERIALS,
  MOTOR,
  SLEEP_DELAY,
  SLEEP_SPEED,
  SLEEP_SPIN,
  SOLVER_PASSES,
  SUBSTEPS,
} from './config.js';

let nextId = 1;

function makeBody(spec) {
  const material = MATERIALS[spec.material] || MATERIALS.wood;
  const body = {
    id: nextId++,
    shape: spec.shape,
    kind: spec.kind || 'part',
    partId: spec.partId || 'box',
    material: spec.material || 'wood',
    role: spec.role || null,
    playerPlaced: !!spec.playerPlaced,
    isStatic: !!spec.isStatic,
    x: spec.x,
    y: spec.y,
    vx: 0,
    vy: 0,
    angle: spec.angle || 0,
    av: 0,
    sleeping: false,
    sleepTimer: 0,
    supported: false,
    dead: false,
    seed: spec.seed || 0,
    fuse: spec.kind === 'bomb' ? BOMB.fuse : 0,
    // Motor drive direction: +1 spins clockwise (drives right on the
    // ground), -1 the other way. Anything but an explicit -1 is +1, so
    // every scene staged before flipping existed drives as it always did.
    spinDir: spec.spinDir === -1 ? -1 : 1,
    friction: spec.friction !== undefined ? spec.friction : material.friction,
    restitution: spec.restitution !== undefined ? spec.restitution : material.restitution,
  };
  if (spec.shape === 'circle') {
    body.r = spec.r;
    body.hw = spec.r;
    body.hh = spec.r;
    const area = Math.PI * spec.r * spec.r;
    body.mass = material.density * area * 0.001;
    body.inertia = 0.5 * body.mass * spec.r * spec.r;
  } else {
    body.w = spec.w;
    body.h = spec.h;
    body.hw = spec.w / 2;
    body.hh = spec.h / 2;
    body.mass = material.density * spec.w * spec.h * 0.001;
    body.inertia = (body.mass * (spec.w * spec.w + spec.h * spec.h)) / 12;
  }
  if (body.isStatic) {
    body.mass = Infinity;
    body.invMass = 0;
    body.invInertia = 0;
  } else {
    body.invMass = 1 / body.mass;
    body.invInertia = 1 / body.inertia;
  }
  return body;
}

/** World position of a body's local point. */
export function anchorWorld(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

/** Local coordinates of a world point in a body's frame. */
export function toLocal(body, wx, wy) {
  const dx = wx - body.x;
  const dy = wy - body.y;
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** The four world corners of a rect body. */
export function corners(body) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const out = [];
  for (const [lx, ly] of [[-body.hw, -body.hh], [body.hw, -body.hh], [body.hw, body.hh], [-body.hw, body.hh]]) {
    out.push({ x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c });
  }
  return out;
}

/** Axis-aligned bounds of a body, for the broad phase. */
function bounds(body) {
  if (body.shape === 'circle') {
    return { minX: body.x - body.r, maxX: body.x + body.r, minY: body.y - body.r, maxY: body.y + body.r };
  }
  const c = Math.abs(Math.cos(body.angle));
  const s = Math.abs(Math.sin(body.angle));
  const ex = c * body.hw + s * body.hh;
  const ey = s * body.hw + c * body.hh;
  return { minX: body.x - ex, maxX: body.x + ex, minY: body.y - ey, maxY: body.y + ey };
}

function cross(rx, ry, fx, fy) {
  return rx * fy - ry * fx;
}

function applyImpulse(body, jx, jy, rx, ry) {
  if (body.invMass === 0) return;
  body.vx += jx * body.invMass;
  body.vy += jy * body.invMass;
  body.av += cross(rx, ry, jx, jy) * body.invInertia;
}

function pointVelocity(body, rx, ry) {
  return { x: body.vx - body.av * ry, y: body.vy + body.av * rx };
}

/** Effective inverse mass along a direction at a contact point. */
function effectiveInvMass(a, b, nx, ny, rax, ray, rbx, rby) {
  const ca = cross(rax, ray, nx, ny);
  const cb = cross(rbx, rby, nx, ny);
  return a.invMass + b.invMass + a.invInertia * ca * ca + b.invInertia * cb * cb;
}

function wake(body) {
  if (body.sleeping) {
    body.sleeping = false;
    body.sleepTimer = 0;
  }
}

/** Contact between two circles, or null. Normal points from a to b. */
function collideCircles(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rr = a.r + b.r;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr || d2 === 0) return null;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  return { nx, ny, pen: rr - d, px: a.x + nx * (a.r - (rr - d) / 2), py: a.y + ny * (a.r - (rr - d) / 2) };
}

/** Contact between circle c and rect r, or null. Normal points from rect to circle. */
function collideCircleRect(c, r) {
  const local = toLocal(r, c.x, c.y);
  const qx = Math.max(-r.hw, Math.min(r.hw, local.x));
  const qy = Math.max(-r.hh, Math.min(r.hh, local.y));
  const dx = local.x - qx;
  const dy = local.y - qy;
  const d2 = dx * dx + dy * dy;
  let lnx;
  let lny;
  let pen;
  let cx;
  let cy;
  if (d2 > 0) {
    if (d2 >= c.r * c.r) return null;
    const d = Math.sqrt(d2);
    lnx = dx / d;
    lny = dy / d;
    pen = c.r - d;
    cx = qx;
    cy = qy;
  } else {
    // Centre inside the rect: push out along the shallowest axis.
    const px = r.hw - Math.abs(local.x);
    const py = r.hh - Math.abs(local.y);
    if (px < py) {
      lnx = local.x >= 0 ? 1 : -1;
      lny = 0;
      pen = px + c.r;
      cx = lnx * r.hw;
      cy = local.y;
    } else {
      lnx = 0;
      lny = local.y >= 0 ? 1 : -1;
      pen = py + c.r;
      cx = local.x;
      cy = lny * r.hh;
    }
  }
  const cos = Math.cos(r.angle);
  const sin = Math.sin(r.angle);
  const nx = lnx * cos - lny * sin;
  const ny = lnx * sin + lny * cos;
  const p = anchorWorld(r, cx, cy);
  return { nx, ny, pen, px: p.x, py: p.y };
}

function projectRect(body, ax, ay) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  const centre = body.x * ax + body.y * ay;
  const radius = Math.abs(ax * c + ay * s) * body.hw + Math.abs(-ax * s + ay * c) * body.hh;
  return { centre, radius };
}

/** Deepest vertex of `body` inside `other`, or null when no vertex is inside. */
function deepestVertex(body, other) {
  let best = null;
  let bestDepth = -Infinity;
  for (const v of corners(body)) {
    const local = toLocal(other, v.x, v.y);
    const depth = Math.min(other.hw - Math.abs(local.x), other.hh - Math.abs(local.y));
    if (depth > bestDepth) {
      bestDepth = depth;
      best = v;
    }
  }
  return bestDepth > -2 ? best : null;
}

/** Contact between two rects (SAT), or null. Normal points from a to b. */
function collideRects(a, b) {
  const axes = [];
  for (const body of [a, b]) {
    const c = Math.cos(body.angle);
    const s = Math.sin(body.angle);
    axes.push([c, s], [-s, c]);
  }
  let bestOverlap = Infinity;
  let bestAxis = null;
  for (const [ax, ay] of axes) {
    const pa = projectRect(a, ax, ay);
    const pb = projectRect(b, ax, ay);
    const overlap = pa.radius + pb.radius - Math.abs(pb.centre - pa.centre);
    if (overlap < 0) return null;
    if (overlap < bestOverlap) {
      bestOverlap = overlap;
      bestAxis = [ax, ay];
    }
  }
  let [nx, ny] = bestAxis;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const va = deepestVertex(a, b);
  const vb = deepestVertex(b, a);
  let px;
  let py;
  if (va && vb) {
    px = (va.x + vb.x) / 2;
    py = (va.y + vb.y) / 2;
  } else if (va || vb) {
    const v = va || vb;
    px = v.x;
    py = v.y;
  } else {
    px = (a.x + b.x) / 2;
    py = (a.y + b.y) / 2;
  }
  return { nx, ny, pen: bestOverlap, px, py };
}

/** The contact between two bodies, with the normal pointing from a to b, or null. */
function collide(a, b) {
  if (a.shape === 'circle' && b.shape === 'circle') return collideCircles(a, b);
  if (a.shape === 'circle') {
    const hit = collideCircleRect(a, b);
    if (!hit) return null;
    hit.nx = -hit.nx;
    hit.ny = -hit.ny;
    return hit;
  }
  if (b.shape === 'circle') return collideCircleRect(b, a);
  return collideRects(a, b);
}

/** Solve one contact: normal impulse with restitution, then clamped friction. */
function solveContact(a, b, hit, recordImpact, impacts) {
  const rax = hit.px - a.x;
  const ray = hit.py - a.y;
  const rbx = hit.px - b.x;
  const rby = hit.py - b.y;
  const va = pointVelocity(a, rax, ray);
  const vb = pointVelocity(b, rbx, rby);
  const rvx = vb.x - va.x;
  const rvy = vb.y - va.y;
  const vn = rvx * hit.nx + rvy * hit.ny;
  a.supported = true;
  b.supported = true;
  if (vn < 0) {
    const restitution = Math.abs(vn) > 70 ? Math.min(a.restitution, b.restitution) : 0;
    const denom = effectiveInvMass(a, b, hit.nx, hit.ny, rax, ray, rbx, rby);
    if (denom > 0) {
      const jn = (-(1 + restitution) * vn) / denom;
      applyImpulse(a, -jn * hit.nx, -jn * hit.ny, rax, ray);
      applyImpulse(b, jn * hit.nx, jn * hit.ny, rbx, rby);
      // Friction along the tangent, clamped by the normal impulse (Coulomb).
      const tx = -hit.ny;
      const ty = hit.nx;
      const va2 = pointVelocity(a, rax, ray);
      const vb2 = pointVelocity(b, rbx, rby);
      const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
      const denomT = effectiveInvMass(a, b, tx, ty, rax, ray, rbx, rby);
      if (denomT > 0) {
        const mu = Math.sqrt(a.friction * b.friction);
        let jt = -vt / denomT;
        const maxFriction = mu * jn;
        jt = Math.max(-maxFriction, Math.min(maxFriction, jt));
        applyImpulse(a, -jt * tx, -jt * ty, rax, ray);
        applyImpulse(b, jt * tx, jt * ty, rbx, rby);
      }
      if (recordImpact && jn > 0.35) {
        // strength is the normal impulse (mass-dependent: a resting stone
        // reports tens every step); speed is the approach speed in px/s,
        // which is what separates a real hit from a resting contact.
        impacts.push({ x: hit.px, y: hit.py, strength: jn, speed: -vn, a, b });
      }
    }
  }
  // Positional correction: split the overlap by inverse mass, leaving a hair of slop.
  const totalInv = a.invMass + b.invMass;
  if (totalInv > 0 && hit.pen > 0.4) {
    const corr = ((hit.pen - 0.4) * 0.75) / totalInv;
    a.x -= hit.nx * corr * a.invMass;
    a.y -= hit.ny * corr * a.invMass;
    b.x += hit.nx * corr * b.invMass;
    b.y += hit.ny * corr * b.invMass;
  }
}

/** One axis of a point constraint between two anchor points. */
function solveConstraintAxis(a, b, pa, pb, nx, ny, bias) {
  const rax = pa.x - a.x;
  const ray = pa.y - a.y;
  const rbx = pb.x - b.x;
  const rby = pb.y - b.y;
  const va = pointVelocity(a, rax, ray);
  const vb = pointVelocity(b, rbx, rby);
  const rel = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
  const denom = effectiveInvMass(a, b, nx, ny, rax, ray, rbx, rby);
  if (denom <= 0) return;
  const j = -(rel + bias) / denom;
  applyImpulse(a, -j * nx, -j * ny, rax, ray);
  applyImpulse(b, j * nx, j * ny, rbx, rby);
}

function solveConstraint(con, dt) {
  const a = con.a;
  const b = con.b;
  if (a.dead || b.dead) return;
  const pa = anchorWorld(a, con.ax, con.ay);
  const pb = anchorWorld(b, con.bx, con.by);
  const dx = pb.x - pa.x;
  const dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy) || 0.0001;
  const nx = dx / dist;
  const ny = dy / dist;
  const error = dist - con.rest;
  // A sleeping body does not integrate, so a constraint that keeps pulling
  // on it would only pile velocity into it: a balloon welded to a sleeping
  // payload stretched its weld 190px while the payload "gained" 2,765 px/s
  // standing still, and a vehicle roped to the payload flew off without it.
  // Strained constraints wake their sleepers instead — a weld pulled apart,
  // a taut rope, a stretched spring, or a fast awake partner — so the held
  // body moves with the build (or holds it down) predictably. Welds at rest
  // (anchors coincident) and slack ropes leave sleepers asleep, so standing
  // towers still sleep.
  if (a.sleeping || b.sleeping) {
    const fast = Math.hypot(a.vx, a.vy) > 46 || Math.hypot(b.vx, b.vy) > 46;
    const strained = con.kind === 'weld' ? dist > 2 || fast
      : con.kind === 'rope' ? error > 0
        : Math.abs(error) > 4 || fast;
    if (strained) {
      wake(a);
      wake(b);
    }
  }
  if (con.kind === 'rope') {
    if (error <= 0) return;
    solveConstraintAxis(a, b, pa, pb, nx, ny, (error * CONSTRAINT_STIFFNESS.rope * 0.14) / dt);
  } else if (con.kind === 'spring') {
    // A spring is a force, not a lock: pull toward rest length, damped.
    const rax = pa.x - a.x;
    const ray = pa.y - a.y;
    const rbx = pb.x - b.x;
    const rby = pb.y - b.y;
    const va = pointVelocity(a, rax, ray);
    const vb = pointVelocity(b, rbx, rby);
    const rel = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    const force = (error * 46 - rel * 2.4) * CONSTRAINT_STIFFNESS.spring * 10;
    applyImpulse(a, force * nx * dt, force * ny * dt, rax, ray);
    applyImpulse(b, -force * nx * dt, -force * ny * dt, rbx, rby);
  } else {
    // Weld: pin the two anchor points together on both axes.
    solveConstraintAxis(a, b, pa, pb, nx, ny, (error * CONSTRAINT_STIFFNESS.weld * 0.14) / dt);
    const tx = -ny;
    const ty = nx;
    const tangential = dx * tx + dy * ty;
    solveConstraintAxis(a, b, pa, pb, tx, ty, (tangential * CONSTRAINT_STIFFNESS.weld * 0.14) / dt);
  }
}

export function createEngine() {
  const bodies = [];
  const constraints = [];

  function addBody(spec) {
    const body = makeBody(spec);
    bodies.push(body);
    return body;
  }

  function addConstraint(kind, a, b, ax, ay, bx, by) {
    const pa = anchorWorld(a, ax, ay);
    const pb = anchorWorld(b, bx, by);
    const con = { kind, a, b, ax, ay, bx, by, rest: kind === 'weld' ? 0 : Math.hypot(pb.x - pa.x, pb.y - pa.y) };
    constraints.push(con);
    return con;
  }

  function removeBody(body) {
    body.dead = true;
    for (let i = constraints.length - 1; i >= 0; i -= 1) {
      if (constraints[i].a === body || constraints[i].b === body) constraints.splice(i, 1);
    }
  }

  function clear() {
    bodies.length = 0;
    constraints.length = 0;
  }

  function explode(bomb, events) {
    events.explosions.push({ x: bomb.x, y: bomb.y });
    for (const body of bodies) {
      if (body.dead || body.isStatic || body === bomb) continue;
      const dx = body.x - bomb.x;
      const dy = body.y - bomb.y;
      const d = Math.hypot(dx, dy);
      if (d > BOMB.radius || d === 0) continue;
      wake(body);
      const falloff = 1 - d / BOMB.radius;
      const push = BOMB.power * falloff * body.mass;
      body.vx += (dx / d) * push * body.invMass;
      body.vy += (dy / d) * push * body.invMass - 120 * falloff;
      body.av += (dx > 0 ? 1 : -1) * falloff * 3;
    }
    removeBody(bomb);
  }

  function substep(dt, events) {
    // Forces and integration.
    for (const body of bodies) {
      if (body.dead || body.isStatic || body.sleeping) continue;
      body.vy += GRAVITY * dt;
      if (body.kind === 'balloon') {
        body.vy -= BALLOON_LIFT * dt;
        if (body.vy < -340) body.vy = -340;
      }
      if (body.kind === 'motor') {
        body.av += (MOTOR.spin * body.spinDir - body.av) * Math.min(1, MOTOR.torque * dt);
      }
      // Light air drag keeps chaos fair.
      body.vx *= 1 - 0.06 * dt;
      body.vy *= 1 - 0.02 * dt;
      body.av *= 1 - 0.12 * dt;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.angle += body.av * dt;
      body.supported = false;
    }
    // Solver passes: contacts and constraints together. Bodies joined by a weld
    // do not collide with each other — the weld already holds them, and contact
    // impulses would only fight it (a balloon resting on its own deck, say).
    const live = bodies.filter((body) => !body.dead);
    const boxes = live.map(bounds);
    const welded = new Set();
    for (const con of constraints) {
      if (con.kind === 'weld') welded.add(`${Math.min(con.a.id, con.b.id)}:${Math.max(con.a.id, con.b.id)}`);
    }
    for (let pass = 0; pass < SOLVER_PASSES; pass += 1) {
      for (let i = 0; i < live.length; i += 1) {
        for (let j = i + 1; j < live.length; j += 1) {
          const a = live[i];
          const b = live[j];
          if (a.invMass === 0 && b.invMass === 0) continue;
          if (a.sleeping && b.sleeping) continue;
          if (welded.has(`${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`)) continue;
          const ba = boxes[i];
          const bb = boxes[j];
          if (ba.maxX < bb.minX || bb.maxX < ba.minX || ba.maxY < bb.minY || bb.maxY < ba.minY) continue;
          // A fast awake body wakes a sleeping one it is about to hit.
          if (a.sleeping !== b.sleeping) {
            const awake = a.sleeping ? b : a;
            const asleep = a.sleeping ? a : b;
            if (Math.hypot(awake.vx, awake.vy) > 46) wake(asleep);
            else continue;
          }
          const hit = collide(a, b);
          if (hit) solveContact(a, b, hit, pass === 0, events.impacts);
        }
      }
      for (const con of constraints) solveConstraint(con, dt);
    }
    // Sleep bookkeeping.
    for (const body of bodies) {
      if (body.dead || body.isStatic || body.sleeping) continue;
      const speed = Math.hypot(body.vx, body.vy);
      if (body.supported && speed < SLEEP_SPEED && Math.abs(body.av) < SLEEP_SPIN) {
        body.sleepTimer += dt;
        if (body.sleepTimer > SLEEP_DELAY) {
          body.sleeping = true;
          body.vx = 0;
          body.vy = 0;
          body.av = 0;
        }
      } else {
        body.sleepTimer = 0;
      }
    }
  }

  /** Advance one fixed step. Fills events.impacts / explosions / pops for effects. */
  function step(dt, events) {
    const sdt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s += 1) substep(sdt, events);
    // Bombs tick and balloons pop on violent impacts.
    for (const body of [...bodies]) {
      if (body.dead) continue;
      if (body.kind === 'bomb') {
        body.fuse -= dt;
        if (body.fuse <= 0) explode(body, events);
      }
    }
    for (const impact of events.impacts) {
      for (const body of [impact.a, impact.b]) {
        // Violent means fast, not heavy: a resting contact reports approach
        // speeds of 20-40 px/s whatever the mass, while a dropped or blasted
        // body arrives at hundreds. Keying on impulse instead popped
        // balloons and cut bomb fuses for merely touching the ground.
        if (body.kind === 'balloon' && !body.dead && impact.speed > 320) {
          events.pops.push({ x: body.x, y: body.y });
          removeBody(body);
        }
        if (body.kind === 'bomb' && !body.dead && impact.speed > 300) {
          body.fuse = Math.min(body.fuse, 0.12);
        }
      }
    }
    // Retire bodies that left the world (fell into a pit, flew away).
    // The top edge counts too: with no top bound a lone balloon ended
    // 20s of play at y -6,187, still simulated every step and still
    // counted against the parts budget, yet unreachable for delete or
    // drag. Goal bodies (payload, orbs, tower) are exempt at the top —
    // a payload ballooned off-screen falls back into play once its
    // balloons retire, instead of vanishing with them.
    for (const body of bodies) {
      if (!body.dead && !body.isStatic && (body.y > 1400 || body.x < -600 || body.x > 1900 || (body.y < -600 && !body.role))) body.dead = true;
    }
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      if (bodies[i].dead) bodies.splice(i, 1);
    }
  }

  /** The topmost dynamic body under a point, for picking and dragging. */
  function queryPoint(x, y) {
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const body = bodies[i];
      if (body.dead || body.isStatic) continue;
      if (body.shape === 'circle') {
        if (Math.hypot(x - body.x, y - body.y) <= body.r) return body;
      } else {
        const local = toLocal(body, x, y);
        if (Math.abs(local.x) <= body.hw && Math.abs(local.y) <= body.hh) return body;
      }
    }
    return null;
  }

  /** Does this body overlap any other (for auto-welding wheels and balloons)? */
  function overlapping(body) {
    const bb = bounds(body);
    for (const other of bodies) {
      if (other === body || other.dead || other.isStatic) continue;
      const ob = bounds(other);
      if (bb.maxX < ob.minX || ob.maxX < bb.minX || bb.maxY < ob.minY || ob.maxY < bb.minY) continue;
      if (collide(body, other)) return other;
    }
    return null;
  }

  return { bodies, constraints, addBody, addConstraint, removeBody, clear, step, queryPoint, overlapping, wake };
}
