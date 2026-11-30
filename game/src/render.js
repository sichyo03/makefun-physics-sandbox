// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled to
// fit the window and centred. Bodies are filled with procedural material textures,
// the toolbar and HUD are canvas-drawn buttons whose layout is shared with the loop
// for hit-testing, and particles, ghost previews and banners all live here.

import { CHALLENGES, FIELD, FONT, MATERIALS, MATERIAL_ORDER, PALETTE, PARTS, SNAP, starLimits } from './config.js';
import { anchorWorld, corners } from './engine.js';
import { materialPattern, specialPattern } from './textures.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_GAME = 'game';

const TOOLBAR_W = 172;

/** Toolbar button layout in logical coordinates — the one source for draw + clicks. */
export function toolbarButtons() {
  const buttons = [];
  buttons.push({ id: 'mode', x: 8, y: 10, w: TOOLBAR_W - 16, h: 44, kind: 'mode' });
  let y = 62;
  PARTS.forEach((part, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    buttons.push({ id: `part:${part.id}`, x: 8 + col * 82, y: y + row * 56, w: 76, h: 50, kind: 'part', part });
  });
  y += Math.ceil(PARTS.length / 2) * 56 + 6;
  MATERIAL_ORDER.forEach((materialId, i) => {
    buttons.push({ id: `mat:${materialId}`, x: 8 + i * 55, y, w: 50, h: 34, kind: 'material', materialId });
  });
  y += 42;
  const actions = [
    ['undo', 'Undo'], ['clear', 'Clear'],
    ['pause', 'Pause'], ['slow', 'Slow-mo'],
    ['snap', 'Snap'], ['sound', 'Sound'],
    ['help', 'Help'], ['menu', 'Menu'],
  ];
  actions.forEach(([id, label], i) => {
    buttons.push({ id, x: 8 + (i % 2) * 82, y: y + Math.floor(i / 2) * 38, w: 76, h: 32, kind: 'action', label });
  });
  return buttons;
}

/** Title-screen challenge buttons. */
export function titleButtons() {
  const buttons = [];
  const names = [...CHALLENGES.map((c) => ({ id: c.id, label: c.name })), { id: 'free', label: 'Free Play' }];
  names.forEach((entry, i) => {
    buttons.push({ id: `challenge:${entry.id}`, challengeId: entry.id, label: entry.label, x: FIELD.width / 2 - 220, y: 268 + i * 64, w: 440, h: 54 });
  });
  return buttons;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const cloudRandom = createRandom(20261129);
  const clouds = Array.from({ length: 7 }, () => ({
    x: cloudRandom() * FIELD.width,
    y: 40 + cloudRandom() * 150,
    s: 0.7 + cloudRandom() * 1.1,
  }));
  // Fixed-seed sky detail so every screenshot frames the same world: faint
  // stars in the upper sky and a few birds drifting across the middle
  // distance. Both are pure decoration — the scene still reads as one
  // built place instead of a flat gradient with ellipse clouds.
  const skyRandom = createRandom(20261130);
  const stars = Array.from({ length: 52 }, () => ({
    x: skyRandom() * FIELD.width,
    y: 18 + skyRandom() * 260,
    r: 0.8 + skyRandom() * 1.3,
    phase: skyRandom() * Math.PI * 2,
  }));
  const birds = Array.from({ length: 6 }, (_, i) => ({
    x: 180 + i * 170 + skyRandom() * 60,
    y: 150 + skyRandom() * 130,
    s: 0.7 + skyRandom() * 0.6,
    speed: 9 + skyRandom() * 7,
    phase: skyRandom() * Math.PI * 2,
  }));

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }

  function toWorld(clientX, clientY, rect) {
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX * (canvas.width / rect.width)) / ratio * ratio;
    const py = (clientY * (canvas.height / rect.height)) / ratio * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align = 'left', weight = '') {
    const key = `${weight}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'middle';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawSky(state) {
    const grad = context.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyBottom);
    grad.addColorStop(1, '#5d81a8');
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Faint stars in the upper sky, twinkling gently with world time.
    for (const star of stars) {
      const alpha = 0.28 + 0.22 * (0.5 + 0.5 * Math.sin(state.time * 1.7 + star.phase));
      context.fillStyle = `rgba(238, 243, 250, ${alpha.toFixed(3)})`;
      context.beginPath();
      context.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      context.fill();
    }
    // Sun with a soft halo, placed between the two HUD panels so it stays visible.
    context.fillStyle = 'rgba(255, 214, 130, 0.12)';
    context.beginPath();
    context.arc(918, 100, 84, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 214, 130, 0.20)';
    context.beginPath();
    context.arc(918, 100, 56, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 214, 130, 0.92)';
    context.beginPath();
    context.arc(918, 100, 32, 0, Math.PI * 2);
    context.fill();
    // Clouds drift slowly with world time: a shaded underside, then a lit top.
    // Extra bumps keep each cloud puffy instead of a plain ellipse at
    // contact-sheet size.
    for (const cloud of clouds) {
      const cx = ((cloud.x + state.time * 6) % (FIELD.width + 240)) - 120;
      context.fillStyle = 'rgba(180, 196, 218, 0.55)';
      context.beginPath();
      context.ellipse(cx, cloud.y + 7 * cloud.s, 52 * cloud.s, 15 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx + 34 * cloud.s, cloud.y + 10 * cloud.s, 38 * cloud.s, 12 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx - 36 * cloud.s, cloud.y + 11 * cloud.s, 34 * cloud.s, 11 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx + 12 * cloud.s, cloud.y + 12 * cloud.s, 30 * cloud.s, 10 * cloud.s, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(238, 243, 250, 0.82)';
      context.beginPath();
      context.ellipse(cx, cloud.y, 52 * cloud.s, 17 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx + 34 * cloud.s, cloud.y + 4, 38 * cloud.s, 13 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx - 36 * cloud.s, cloud.y + 5, 34 * cloud.s, 12 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx + 10 * cloud.s, cloud.y - 7 * cloud.s, 30 * cloud.s, 13 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx - 14 * cloud.s, cloud.y - 5 * cloud.s, 24 * cloud.s, 11 * cloud.s, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Birds: small dark Vs drifting across the middle sky, wings flapping
    // with world time — life in the empty centre without touching play.
    context.strokeStyle = 'rgba(16, 24, 38, 0.72)';
    context.lineWidth = 2.2;
    context.lineCap = 'round';
    for (const bird of birds) {
      const bx = ((bird.x + state.time * bird.speed) % (FIELD.width + 160)) - 80;
      const flap = Math.sin(state.time * 6 + bird.phase) * 5 * bird.s;
      const wing = 11 * bird.s;
      context.beginPath();
      context.moveTo(bx - wing, bird.y + flap);
      context.quadraticCurveTo(bx - wing * 0.4, bird.y - 3 * bird.s, bx, bird.y);
      context.quadraticCurveTo(bx + wing * 0.4, bird.y - 3 * bird.s, bx + wing, bird.y + flap);
      context.stroke();
    }
    context.lineCap = 'butt';
    // Far mountains with snow caps, behind the distant hills: a third
    // depth layer so the horizon reads as a place, not two flat curves.
    context.fillStyle = '#354d68';
    for (const [mx, mw, mh] of [[300, 340, 245], [620, 380, 270], [950, 360, 240], [1180, 300, 215]]) {
      context.beginPath();
      context.moveTo(mx - mw / 2, FIELD.groundY);
      context.lineTo(mx, FIELD.groundY - mh);
      context.lineTo(mx + mw / 2, FIELD.groundY);
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(238, 243, 250, 0.88)';
      context.beginPath();
      context.moveTo(mx - 22, FIELD.groundY - mh + 30);
      context.lineTo(mx, FIELD.groundY - mh);
      context.lineTo(mx + 22, FIELD.groundY - mh + 30);
      context.lineTo(mx + 8, FIELD.groundY - mh + 22);
      context.lineTo(mx, FIELD.groundY - mh + 28);
      context.lineTo(mx - 9, FIELD.groundY - mh + 21);
      context.closePath();
      context.fill();
      context.fillStyle = '#354d68';
    }
    // Distant hills: a lighter, higher silhouette behind the near hills gives
    // the empty middle sky a sense of depth.
    context.fillStyle = '#425e7e';
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(180, FIELD.groundY - 210, 430, FIELD.groundY - 120);
    context.quadraticCurveTo(640, FIELD.groundY - 230, 900, FIELD.groundY - 130);
    context.quadraticCurveTo(1080, FIELD.groundY - 190, FIELD.width, FIELD.groundY - 110);
    context.lineTo(FIELD.width, FIELD.groundY);
    context.closePath();
    context.fill();
    // Near hills.
    context.fillStyle = PALETTE.hill;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(240, FIELD.groundY - 120, 520, FIELD.groundY - 40);
    context.quadraticCurveTo(760, FIELD.groundY - 110, 1020, FIELD.groundY - 30);
    context.quadraticCurveTo(1180, FIELD.groundY - 80, FIELD.width, FIELD.groundY - 46);
    context.lineTo(FIELD.width, FIELD.groundY);
    context.closePath();
    context.fill();
    // Distant pines on the hill crests: small dark triangles that give the
    // empty middle distance a built-world feel without cluttering the play.
    context.fillStyle = 'rgba(24, 40, 58, 0.85)';
    for (const [tx, ty, ts] of [[210, FIELD.groundY - 108, 1], [255, FIELD.groundY - 96, 0.75], [620, FIELD.groundY - 88, 0.9], [660, FIELD.groundY - 80, 0.7], [1030, FIELD.groundY - 62, 0.85], [1075, FIELD.groundY - 54, 0.65]]) {
      context.beginPath();
      context.moveTo(tx, ty - 26 * ts);
      context.lineTo(tx - 11 * ts, ty);
      context.lineTo(tx + 11 * ts, ty);
      context.closePath();
      context.fill();
      context.fillRect(tx - 2 * ts, ty, 4 * ts, 7 * ts);
    }
    // Chasm darkness under the ground line (visible where no ground span covers it).
    const pit = context.createLinearGradient(0, FIELD.groundY, 0, FIELD.height);
    pit.addColorStop(0, '#241d16');
    pit.addColorStop(1, '#0a0806');
    context.fillStyle = pit;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    // Rock strata inside the pit: the chasm gap — the only place this
    // shows, since ground spans cover the rest — reads as layered cliff
    // walls instead of a flat black rectangle under the bridge. Offsets
    // derive from x alone, so every frame shows the same rock.
    context.fillStyle = 'rgba(122, 102, 78, 0.20)';
    for (let sy = FIELD.groundY + 10; sy < FIELD.height - 6; sy += 13) {
      context.fillRect(0, sy, FIELD.width, 3);
    }
    context.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let sx = 18; sx < FIELD.width; sx += 47) {
      const crack = 10 + ((sx * 7919) % 22);
      context.fillRect(sx, FIELD.groundY + 4, 2.5, crack);
    }
    // Ledges jutting from the chasm walls (the bridge gap runs x 520-770).
    context.fillStyle = '#3a3128';
    for (const [lx, ly, lw] of [[528, FIELD.groundY + 18, 34], [540, FIELD.groundY + 38, 24], [728, FIELD.groundY + 24, 32], [738, FIELD.groundY + 44, 22]]) {
      context.beginPath();
      context.moveTo(lx, ly);
      context.lineTo(lx + lw, ly + 4);
      context.lineTo(lx + lw - 6, ly + 10);
      context.lineTo(lx + 4, ly + 9);
      context.closePath();
      context.fill();
    }
  }

  function drawStatic(body) {
    // Support struts under a sloped static (the Deliver starting ramp): a
    // bare angled slab floating over the hills reads as a dumped beam, so
    // two posts down to the ground line make it read as built terrain.
    // Drawn in world space before the body's own transform.
    if (Math.abs(body.angle) > 0.01 && body.w > 200) {
      const cos = Math.cos(body.angle);
      const sin = Math.sin(body.angle);
      context.fillStyle = PALETTE.groundDark;
      context.strokeStyle = 'rgba(0,0,0,0.35)';
      context.lineWidth = 2;
      for (const t of [-0.32, 0.3]) {
        const px = body.x + cos * (body.w * t) - sin * body.hh;
        const py = body.y + sin * (body.w * t) + cos * body.hh;
        context.fillRect(px - 8, py, 16, FIELD.groundY - py);
        context.strokeRect(px - 8, py, 16, FIELD.groundY - py);
        context.fillRect(px - 14, FIELD.groundY - 8, 28, 8);
      }
    }
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    context.fillStyle = PALETTE.ground;
    context.fillRect(-body.hw, -body.hh, body.w, body.h);
    context.fillStyle = PALETTE.groundDark;
    context.fillRect(-body.hw, -body.hh + body.h * 0.55, body.w, body.h * 0.45);
    // Grass lip on long flat spans, with tufts and dirt speckle so the ground
    // reads as terrain, not a flat strip. Positions derive from x so every
    // frame (and every screenshot) shows the same ground.
    if (body.w > 200 && Math.abs(body.angle) < 0.01) {
      context.fillStyle = '#5d7d43';
      context.fillRect(-body.hw, -body.hh, body.w, 7);
      context.strokeStyle = '#6d8f4f';
      context.lineWidth = 1.7;
      for (let gx = -body.hw + 14; gx < body.hw - 8; gx += 37) {
        const wob = ((Math.floor(gx + body.x) * 7919) % 13) - 6;
        context.beginPath();
        context.moveTo(gx, -body.hh);
        context.lineTo(gx - 3, -body.hh - 9);
        context.moveTo(gx + 3, -body.hh);
        context.lineTo(gx + 4 + wob * 0.3, -body.hh - 10);
        context.moveTo(gx + 6, -body.hh);
        context.lineTo(gx + 8, -body.hh - 7);
        context.stroke();
      }
      context.fillStyle = 'rgba(30, 24, 18, 0.35)';
      for (let gx = -body.hw + 22; gx < body.hw - 10; gx += 53) {
        const gy = -body.hh + 16 + ((Math.floor(gx + body.x) * 104729) % 26);
        context.beginPath();
        context.ellipse(gx, gy, 4.5, 2.2, 0, 0, Math.PI * 2);
        context.fill();
      }
      // Pebbles with a lit top, so the dirt has weight at thumbnail size.
      for (let gx = -body.hw + 34; gx < body.hw - 14; gx += 71) {
        const gy = -body.hh + 22 + ((Math.floor(gx + body.x) * 15485863) % 30);
        const pr = 3 + ((Math.floor(gx + body.x) * 31) % 3);
        context.fillStyle = '#6b6257';
        context.beginPath();
        context.ellipse(gx, gy, pr + 1.5, pr * 0.62, 0, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = 'rgba(238, 243, 250, 0.20)';
        context.beginPath();
        context.ellipse(gx - 1, gy - pr * 0.28, pr * 0.7, pr * 0.28, 0, 0, Math.PI * 2);
        context.fill();
      }
    }
    context.strokeStyle = 'rgba(0,0,0,0.35)';
    context.lineWidth = 2;
    context.strokeRect(-body.hw, -body.hh, body.w, body.h);
    context.restore();
  }

  /** Soft ground shadow under a flying or falling body: height reads as weight. */
  function drawGroundShadow(body) {
    const height = FIELD.groundY - body.y;
    if (height < 6) return;
    const width = body.shape === 'circle' ? body.r * 1.7 : Math.max(body.w, body.h) * 0.62;
    const alpha = Math.max(0.06, 0.34 - height * 0.00055);
    context.fillStyle = `rgba(8, 10, 14, ${alpha.toFixed(3)})`;
    context.beginPath();
    context.ellipse(body.x, FIELD.groundY + 4, width, Math.max(3, width * 0.14), 0, 0, Math.PI * 2);
    context.fill();
  }

  /** Streaks behind a fast body, so force and speed read in a still frame. */
  function drawMotionStreak(body) {
    const speed = Math.hypot(body.vx, body.vy);
    // From 130 px/s: a motor cart at full drive (~150 px/s under load) and
    // tower blocks tumbling at 130-190 px/s are plainly in motion, and the
    // old 200 gate left both streakless — sustained driving read as parked.
    if (speed < 130) return;
    const tail = Math.min(68, speed * 0.1);
    const nx = body.vx / speed;
    const ny = body.vy / speed;
    const px = -ny;
    const py = nx;
    const alpha = Math.min(0.5, 0.22 + speed * 0.0004);
    context.strokeStyle = `rgba(238, 243, 250, ${alpha.toFixed(3)})`;
    context.lineWidth = 3;
    context.lineCap = 'round';
    context.beginPath();
    for (const off of [-0.45, 0, 0.45]) {
      const ox = px * off * body.hw;
      const oy = py * off * body.hh;
      const len = tail * (off === 0 ? 1 : 0.72);
      context.moveTo(body.x + ox - nx * (body.hw + 4), body.y + oy - ny * (body.hh + 4));
      context.lineTo(body.x + ox - nx * (body.hw + 4 + len), body.y + oy - ny * (body.hh + 4 + len));
    }
    context.stroke();
    context.lineCap = 'butt';
  }

  /** Expanding blast ring: the shockwave a bomb throws, visible after the flash. */
  function drawRings(state) {
    for (const ring of state.rings) {
      const t = Math.min(1, ring.life / ring.maxLife);
      const radius = 12 + (ring.maxR - 12) * t;
      context.strokeStyle = `rgba(255, 176, 58, ${((1 - t) * 0.55).toFixed(3)})`;
      context.lineWidth = 1 + 4 * (1 - t);
      context.beginPath();
      context.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = `rgba(255, 94, 58, ${((1 - t) * 0.35).toFixed(3)})`;
      context.lineWidth = 1 + 2 * (1 - t);
      context.beginPath();
      context.arc(ring.x, ring.y, radius * 0.72, 0, Math.PI * 2);
      context.stroke();
    }
  }

  function bodyPath(body) {
    context.beginPath();
    if (body.shape === 'circle') {
      context.arc(0, 0, body.r, 0, Math.PI * 2);
    } else {
      context.rect(-body.hw, -body.hh, body.w, body.h);
    }
  }

  function drawBody(body, state) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    const golden = body.role === 'payload' || body.role === 'orb';
    if (body.kind === 'balloon') {
      context.fillStyle = specialPattern(context, 'balloon');
    } else if (body.kind === 'wheel' || body.kind === 'motor') {
      context.fillStyle = specialPattern(context, 'rubber');
    } else if (body.kind === 'bomb') {
      context.fillStyle = '#23262e';
    } else if (golden) {
      const grad = context.createLinearGradient(-body.hw, -body.hh, body.hw, body.hh);
      grad.addColorStop(0, '#ffe08a');
      grad.addColorStop(0.5, '#f5b93f');
      grad.addColorStop(1, '#c98a1d');
      context.fillStyle = grad;
    } else {
      context.fillStyle = materialPattern(context, body.material, body.seed);
    }
    bodyPath(body);
    context.fill();
    context.strokeStyle = 'rgba(10, 12, 18, 0.62)';
    context.lineWidth = 2.4;
    context.stroke();
    // Bevel: a lit top edge and a shaded foot, so flat fills read as solid
    // blocks with weight instead of paper cut-outs. Circles get an offset
    // highlight instead, clipped to the disc.
    if (body.shape === 'rect') {
      const lip = Math.min(7, body.h * 0.32);
      context.fillStyle = 'rgba(255,255,255,0.18)';
      context.fillRect(-body.hw + 1, -body.hh + 1, body.w - 2, lip);
      context.fillStyle = 'rgba(8, 10, 16, 0.16)';
      context.fillRect(-body.hw + 1, body.hh - lip - 1, body.w - 2, lip);
    } else if (body.kind !== 'wheel' && body.kind !== 'motor' && body.kind !== 'bomb') {
      context.save();
      bodyPath(body);
      context.clip();
      context.fillStyle = 'rgba(255,255,255,0.16)';
      context.beginPath();
      context.ellipse(-body.r * 0.32, -body.r * 0.38, body.r * 0.52, body.r * 0.3, -0.5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(8, 10, 16, 0.12)';
      context.beginPath();
      context.ellipse(body.r * 0.25, body.r * 0.55, body.r * 0.7, body.r * 0.34, -0.3, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    if (body.kind === 'wheel' || body.kind === 'motor') {
      context.strokeStyle = body.kind === 'motor' ? '#ffb03a' : '#9aa3b2';
      context.lineWidth = 4;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(Math.cos(a) * (body.r - 5), Math.sin(a) * (body.r - 5));
        context.stroke();
      }
      context.fillStyle = body.kind === 'motor' ? '#ffb03a' : '#6b7484';
      context.beginPath();
      context.arc(0, 0, 7, 0, Math.PI * 2);
      context.fill();
      if (body.kind === 'motor') {
        // Drive-direction arrow on the rim: the spokes alone are symmetric,
        // so without this a parked cart gives no clue which way it will
        // drive. The curved arrow sweeps the way the motor spins (F flips
        // it in build mode), so the build is predictable before play and
        // the direction reads even in a still frame.
        const dir = body.spinDir === -1 ? -1 : 1;
        const arcR = body.r - 9;
        const a0 = -1.65 - dir * 0.75;
        const a1 = -1.65 + dir * 0.75;
        context.strokeStyle = '#ffb03a';
        context.lineWidth = 3.5;
        context.lineCap = 'round';
        context.beginPath();
        context.arc(0, 0, arcR, a0, a1, dir < 0);
        context.stroke();
        const hx = Math.cos(a1) * arcR;
        const hy = Math.sin(a1) * arcR;
        const tx = dir * -Math.sin(a1);
        const ty = dir * Math.cos(a1);
        const nx = Math.cos(a1);
        const ny = Math.sin(a1);
        context.fillStyle = '#ffb03a';
        context.beginPath();
        context.moveTo(hx + tx * 8, hy + ty * 8);
        context.lineTo(hx - tx * 2 + nx * 4.5, hy - ty * 2 + ny * 4.5);
        context.lineTo(hx - tx * 2 - nx * 4.5, hy - ty * 2 - ny * 4.5);
        context.closePath();
        context.fill();
        context.lineCap = 'butt';
      }
    } else if (body.kind === 'balloon') {
      // A balloon must read as a balloon, not a red ball: a bright specular
      // spot high on the envelope (stronger than the generic circle bevel),
      // a knot at the bottom and a short string below it. The knot alone
      // hid behind the deck the balloon is welded to, so at contact-sheet
      // size the lift parts read as plain red discs sitting on a plank.
      context.save();
      bodyPath(body);
      context.clip();
      context.fillStyle = 'rgba(255,255,255,0.38)';
      context.beginPath();
      context.ellipse(-body.r * 0.36, -body.r * 0.42, body.r * 0.34, body.r * 0.2, -0.5, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(120, 20, 10, 0.22)';
      context.beginPath();
      context.ellipse(body.r * 0.3, body.r * 0.62, body.r * 0.66, body.r * 0.3, -0.3, 0, Math.PI * 2);
      context.fill();
      context.restore();
      context.fillStyle = '#8a2f22';
      context.beginPath();
      context.moveTo(-6, body.r - 3);
      context.lineTo(6, body.r - 3);
      context.lineTo(0, body.r + 8);
      context.closePath();
      context.fill();
      context.strokeStyle = '#8a2f22';
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(0, body.r + 8);
      context.quadraticCurveTo(-3, body.r + 12, 2, body.r + 16);
      context.stroke();
      context.lineCap = 'butt';
    } else if (body.kind === 'bomb') {
      // A bomb must read as a bomb, not a black hole: a specular spot so
      // the dark shell reads as a solid sphere, a fuse cord curving from
      // the cap, and a spark with a halo and rays — the old bare 2-4px
      // dot vanished when the contact sheet shrank the frame, so a
      // ticking bomb gave no visual evidence at all. The red arc still
      // shows how much fuse has burned.
      context.save();
      bodyPath(body);
      context.clip();
      context.fillStyle = 'rgba(255,255,255,0.28)';
      context.beginPath();
      context.ellipse(-body.r * 0.36, -body.r * 0.42, body.r * 0.32, body.r * 0.19, -0.5, 0, Math.PI * 2);
      context.fill();
      context.restore();
      context.fillStyle = '#3a3f4a';
      context.fillRect(-6, -body.r - 6, 12, 8);
      context.strokeStyle = '#c9a86a';
      context.lineWidth = 2;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(0, -body.r - 6);
      context.quadraticCurveTo(3, -body.r - 12, 6, -body.r - 10);
      context.stroke();
      context.lineCap = 'butt';
      // Fuse spark flickers as the fuse burns down.
      const spark = 2.6 + Math.sin(state.time * 31 + body.id) * 1.4;
      const sparkX = 6;
      const sparkY = -body.r - 10;
      context.fillStyle = 'rgba(255, 209, 102, 0.35)';
      context.beginPath();
      context.arc(sparkX, sparkY, spark * 2.2, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#ffb03a';
      context.lineWidth = 1.5;
      context.lineCap = 'round';
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2 + 0.6;
        context.beginPath();
        context.moveTo(sparkX + Math.cos(a) * spark * 1.2, sparkY + Math.sin(a) * spark * 1.2);
        context.lineTo(sparkX + Math.cos(a) * spark * 2.1, sparkY + Math.sin(a) * spark * 2.1);
        context.stroke();
      }
      context.lineCap = 'butt';
      context.fillStyle = '#ffd166';
      context.beginPath();
      context.arc(sparkX, sparkY, spark, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#ff5e3a';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(0, 0, body.r - 4, -Math.PI / 2, -Math.PI / 2 + (1 - Math.max(0, body.fuse) / 2.4) * Math.PI * 2);
      context.stroke();
    } else if (golden) {
      context.fillStyle = 'rgba(120, 74, 8, 0.85)';
      context.beginPath();
      const spikes = 5;
      const outer = Math.min(body.hw, body.hh) * 0.55;
      const inner = outer * 0.45;
      for (let i = 0; i < spikes * 2; i += 1) {
        const a = (i * Math.PI) / spikes - Math.PI / 2;
        const rad = i % 2 === 0 ? outer : inner;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
    }
    context.restore();
    if (state.selected === body) {
      context.save();
      context.translate(body.x, body.y);
      context.rotate(body.angle);
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2.5;
      context.setLineDash([7, 5]);
      if (body.shape === 'circle') {
        context.beginPath();
        context.arc(0, 0, body.r + 6, 0, Math.PI * 2);
        context.stroke();
      } else {
        context.strokeRect(-body.hw - 6, -body.hh - 6, body.w + 12, body.h + 12);
      }
      context.restore();
    }
  }

  function drawConstraint(con) {
    const pa = anchorWorld(con.a, con.ax, con.ay);
    const pb = anchorWorld(con.b, con.bx, con.by);
    if (con.kind === 'rope') {
      // Sag follows slack, not just length: a rope at or past its rest
      // length is carrying load and pulls nearly straight (a suspension
      // cable), while a slack rope hangs. A fixed length-based sag made
      // loaded cables bow like decoration, so force read false.
      const dist = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      const slack = con.rest - dist;
      const sag = slack > 0 ? Math.min(30, 4 + slack * 0.22) : Math.min(5, dist * 0.015);
      // A dark under-stroke under a brighter core: at contact-sheet size
      // a bare 3px rope shrinks to a hairline and the connection — the
      // evidence that parts combine — vanishes against the sky.
      context.lineCap = 'round';
      context.strokeStyle = 'rgba(24, 18, 10, 0.55)';
      context.lineWidth = 6;
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      context.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
      context.stroke();
      context.strokeStyle = '#d9b77c';
      context.lineWidth = 3.6;
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      context.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
      context.stroke();
      context.lineCap = 'butt';
    } else if (con.kind === 'spring') {
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const coils = 9;
      context.strokeStyle = '#8fb0cc';
      context.lineWidth = 3.4;
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      for (let i = 1; i < coils; i += 1) {
        const t = i / coils;
        const off = (i % 2 === 0 ? 1 : -1) * 7;
        context.lineTo(pa.x + dx * t + nx * off, pa.y + dy * t + ny * off);
      }
      context.lineTo(pb.x, pb.y);
      context.stroke();
    }
    // Welds draw no line here: their bolt heads paint after the bodies
    // (drawBolts), because a bolt under two opaque bodies is invisible —
    // the joint it evidences would vanish from every screenshot.
  }

  /** One bolt head: a light disc, a dark rim and a screw slot, so a joint
   * reads as hardware at contact-sheet size instead of a plain dot. */
  function drawBolt(x, y, r) {
    context.fillStyle = '#d7dee9';
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#2a3444';
    context.lineWidth = 2;
    context.stroke();
    context.strokeStyle = '#5b6b82';
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(x - r * 0.55, y + r * 0.3);
    context.lineTo(x + r * 0.55, y - r * 0.3);
    context.stroke();
    context.lineCap = 'butt';
  }

  /** Joint hardware over the bodies: a bolt at every weld (at the pinned
   * anchors' midpoint — a wheel's axle, a plank overlap) and a smaller
   * bolt where each rope or spring attaches, so how parts combine is
   * legible instead of hidden under the parts themselves. */
  function drawBolts(state) {
    for (const con of state.engine.constraints) {
      const pa = anchorWorld(con.a, con.ax, con.ay);
      const pb = anchorWorld(con.b, con.bx, con.by);
      if (con.kind === 'weld') {
        drawBolt((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 7);
      } else {
        drawBolt(pa.x, pa.y, 5);
        drawBolt(pb.x, pb.y, 5);
      }
    }
  }

  function drawPartIcon(part, cx, cy, scale) {
    context.save();
    context.translate(cx, cy);
    context.scale(scale, scale);
    if (part.kind === 'tool') {
      context.strokeStyle = part.tool === 'spring' ? '#8fb0cc' : part.tool === 'weld' ? '#d7dee9' : '#c8a165';
      context.lineWidth = 3;
      context.beginPath();
      if (part.tool === 'spring') {
        context.moveTo(-16, 0);
        for (let i = 1; i < 6; i += 1) context.lineTo(-16 + i * 6.4, i % 2 === 0 ? 6 : -6);
        context.lineTo(16, 0);
      } else if (part.tool === 'weld') {
        context.arc(0, 0, 7, 0, Math.PI * 2);
        context.moveTo(-16, 0);
        context.lineTo(-7, 0);
        context.moveTo(7, 0);
        context.lineTo(16, 0);
      } else {
        context.moveTo(-16, -4);
        context.quadraticCurveTo(0, 8, 16, -4);
      }
      context.stroke();
    } else if (part.shape === 'circle') {
      const kind = part.kind;
      context.fillStyle = kind === 'balloon' ? specialPattern(context, 'balloon') : kind === 'bomb' ? '#23262e' : kind === 'wheel' || kind === 'motor' ? specialPattern(context, 'rubber') : materialPattern(context, 'wood', 1);
      context.beginPath();
      context.arc(0, 0, 13, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = 'rgba(10,12,18,0.55)';
      context.lineWidth = 1.6;
      context.stroke();
      if (kind === 'motor') {
        context.fillStyle = '#ffb03a';
        context.beginPath();
        context.arc(0, 0, 4.5, 0, Math.PI * 2);
        context.fill();
        // Mini drive arrow, matching the rim arrow on a placed motor.
        context.strokeStyle = '#ffb03a';
        context.lineWidth = 2;
        context.beginPath();
        context.arc(0, 0, 9, -2.4, -0.9, false);
        context.stroke();
        context.beginPath();
        context.moveTo(7.5, -6.5);
        context.lineTo(3.5, -8.5);
        context.lineTo(8.5, -10.5);
        context.closePath();
        context.fill();
      } else if (kind === 'bomb') {
        // Mini cap and spark, matching a placed bomb, so the toolbar
        // icon reads as a bomb instead of a plain dark ball.
        context.fillStyle = '#3a3f4a';
        context.fillRect(-3, -16, 6, 4);
        context.fillStyle = '#ffd166';
        context.beginPath();
        context.arc(3, -17, 2.2, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = 'rgba(255,255,255,0.35)';
        context.beginPath();
        context.ellipse(-4, -5, 4, 2.4, -0.5, 0, Math.PI * 2);
        context.fill();
      }
    } else {
      const w = Math.min(38, part.w * 0.22);
      const h = Math.max(6, part.h * 0.22);
      context.fillStyle = materialPattern(context, 'wood', 1);
      context.fillRect(-w / 2, -h / 2, w, h);
      context.strokeStyle = 'rgba(10,12,18,0.55)';
      context.lineWidth = 1.6;
      context.strokeRect(-w / 2, -h / 2, w, h);
    }
    context.restore();
  }

  function drawToolbar(state, ui) {
    context.fillStyle = PALETTE.toolbar;
    context.fillRect(0, 0, TOOLBAR_W, FIELD.height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(TOOLBAR_W, 0);
    context.lineTo(TOOLBAR_W, FIELD.height);
    context.stroke();
    for (const button of toolbarButtons()) {
      let fill = PALETTE.button;
      let label = button.label || '';
      if (button.kind === 'mode') {
        fill = state.mode === 'play' ? PALETTE.good : PALETTE.accent;
        label = state.mode === 'play' ? 'PLAYING — to build' : 'BUILDING — to play';
      } else if (button.kind === 'part' && state.tool.partId === button.part.id) fill = PALETTE.buttonOn;
      else if (button.kind === 'material' && state.tool.material === button.materialId) fill = PALETTE.buttonOn;
      else if (button.id === 'pause' && ui.paused) fill = PALETTE.buttonOn;
      else if (button.id === 'slow' && ui.slowmo) fill = PALETTE.buttonOn;
      else if (button.id === 'snap' && state.snap) fill = PALETTE.buttonOn;
      else if (button.id === 'sound' && ui.muted) fill = '#7a3a34';
      if (ui.hover === button.id && fill === PALETTE.button) fill = PALETTE.buttonHot;
      context.fillStyle = fill;
      roundRect(button.x, button.y, button.w, button.h, 7);
      context.fill();
      context.strokeStyle = 'rgba(238,243,250,0.22)';
      context.stroke();
      if (button.kind === 'part') {
        drawPartIcon(button.part, button.x + button.w / 2, button.y + 17, 1);
        text(button.part.label, button.x + button.w / 2, button.y + 39, 13, PALETTE.text, 'center');
      } else if (button.kind === 'material') {
        context.fillStyle = materialPattern(context, button.materialId, 2);
        roundRect(button.x + 4, button.y + 4, button.w - 8, 16, 4);
        context.fill();
        text(MATERIALS[button.materialId].label, button.x + button.w / 2, button.y + 27, 11, PALETTE.text, 'center');
      } else if (button.kind === 'mode') {
        text(label, button.x + button.w / 2, button.y + button.h / 2, 15, '#10151f', 'center', '700');
      } else {
        text(label, button.x + button.w / 2, button.y + button.h / 2, 13, PALETTE.text, 'center');
      }
    }
    text('FORGEFALL', TOOLBAR_W / 2, FIELD.height - 16, 13, PALETTE.muted, 'center', '700');
  }

  function drawHud(state, ui) {
    const def = state.challengeId === 'free' ? null : CHALLENGES.find((c) => c.id === state.challengeId);
    const title = def ? def.name : 'Free Play';
    const goal = def ? def.goal : 'Build anything. Break it. Build it better.';
    context.fillStyle = PALETTE.panel;
    roundRect(TOOLBAR_W + 10, 10, 620, 56, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.stroke();
    text(title, TOOLBAR_W + 26, 30, 21, PALETTE.text, 'left', '700');
    text(goal, TOOLBAR_W + 26, 53, 14.5, PALETTE.muted, 'left');
    // Challenge-set progress in the title panel: four dots (current lit,
    // finished green from saved progress) plus "N / 4", so every frame
    // shows this goal is one of four — the depth a single-challenge HUD
    // name alone cannot evidence. Free play shows the set dimmed.
    {
      const panelRight = TOOLBAR_W + 10 + 620;
      const current = def ? CHALLENGES.findIndex((c) => c.id === def.id) : -1;
      text(def ? `Challenge ${current + 1} / ${CHALLENGES.length}` : 'Free Play', panelRight - 108, 30, 13.5, PALETTE.muted, 'right', '700');
      for (let i = 0; i < CHALLENGES.length; i += 1) {
        const done = ui.progress && ui.progress[CHALLENGES[i].id];
        context.fillStyle = i === current ? PALETTE.accent : done ? PALETTE.good : 'rgba(157, 178, 204, 0.35)';
        context.beginPath();
        context.arc(panelRight - 88 + i * 22, 30, i === current ? 7 : 5.5, 0, Math.PI * 2);
        context.fill();
      }
    }
    const used = ui.partsUsed;
    const budget = ui.budget;
    context.fillStyle = PALETTE.panel;
    roundRect(FIELD.width - 216, 10, 206, def ? 92 : 74, 10);
    context.fill();
    context.stroke();
    text(`Parts ${used} / ${budget}`, FIELD.width - 113, 28, 18, used >= budget ? PALETTE.bad : PALETTE.text, 'center', '700');
    const modeLabel = state.mode === 'play' ? (ui.paused ? 'PAUSED' : ui.slowmo ? 'PLAY · SLOW-MO' : 'PLAY') : 'BUILD';
    text(modeLabel, FIELD.width - 113, 49, 13.5, state.mode === 'play' ? PALETTE.good : PALETTE.accent, 'center', '700');
    // Budget bar: the goal as a shape, readable when the sheet shrinks and
    // the numbers alone turn to mush. Fill warms as the budget fills; the
    // two ticks mark the 3-star and 2-star thresholds.
    const barX = FIELD.width - 216 + 18;
    const barW = 170;
    const barY = 58;
    const frac = budget > 0 ? Math.min(1, used / budget) : 0;
    context.fillStyle = 'rgba(238, 243, 250, 0.14)';
    roundRect(barX, barY, barW, 8, 4);
    context.fill();
    context.fillStyle = frac >= 1 ? PALETTE.bad : frac > 0.75 ? PALETTE.accent : PALETTE.good;
    if (frac > 0) {
      roundRect(barX, barY, Math.max(8, barW * frac), 8, 4);
      context.fill();
    }
    if (def) {
      const limits = starLimits(budget);
      context.fillStyle = 'rgba(238, 243, 250, 0.75)';
      for (const lim of [limits.three, limits.two]) {
        context.fillRect(barX + (barW * lim) / budget - 1, barY - 2, 2, 12);
      }
      // The star goal, always in view: fewer parts than the budget earns more stars.
      text(`3 stars ≤ ${limits.three} · 2 stars ≤ ${limits.two} parts`, FIELD.width - 113, 85, 12, PALETTE.muted, 'center');
    }
    // Goal-hold meter: how long the winning condition has held so far, as a
    // labelled panel under the title bar. Bare, the fill read as a green
    // smear across the clouds; and dividing by a flat 2s understated the
    // 1.2s holds (bridge, deliver), so the fraction follows holdNeeded.
    if (state.challenge && state.challenge.holdTimer > 0 && state.challenge.holdNeeded > 0 && !state.challenge.won) {
      const ch = state.challenge;
      const holdFrac = Math.min(1, ch.holdTimer / ch.holdNeeded);
      const panelW = 360;
      const panelX = FIELD.width / 2 - panelW / 2;
      const panelY = 74;
      context.fillStyle = PALETTE.panel;
      roundRect(panelX, panelY, panelW, 38, 9);
      context.fill();
      context.strokeStyle = PALETTE.panelEdge;
      context.stroke();
      text(`HOLD IT THERE — ${ch.holdTimer.toFixed(1)} / ${ch.holdNeeded.toFixed(1)}s`, FIELD.width / 2, panelY + 16, 13, PALETTE.text, 'center', '700');
      context.fillStyle = 'rgba(94,224,138,0.25)';
      roundRect(panelX + 14, panelY + 22, panelW - 28, 9, 4);
      context.fill();
      context.fillStyle = PALETTE.good;
      roundRect(panelX + 14, panelY + 22, Math.max(9, (panelW - 28) * holdFrac), 9, 4);
      context.fill();
    }
    // The win banner already carries the result; the message bar would only
    // repeat "Challenge complete" underneath it, so it stands down on a win.
    if (state.messageTimer > 0 && state.message && !(state.challenge && state.challenge.won)) {
      context.globalAlpha = Math.min(1, state.messageTimer);
      context.fillStyle = PALETTE.panel;
      const w = Math.min(760, 40 + state.message.length * 8.4);
      roundRect(FIELD.width / 2 - w / 2 + 60, FIELD.height - 46, w, 34, 9);
      context.fill();
      text(state.message, FIELD.width / 2 + 60, FIELD.height - 29, 15.5, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }
    // The controls hint sits on its own backing panel: bare 55%-alpha text
    // over the brown ground (and, on the cover, over blast particles) was
    // the least legible text on every frame.
    context.fillStyle = 'rgba(13, 19, 30, 0.58)';
    roundRect(FIELD.width - 14 - 528, FIELD.height - 29, 528, 23, 7);
    context.fill();
    text('Drag parts · Q/E or wheel rotates · Space = build/play · R = reset · H = help', FIELD.width - 24, FIELD.height - 17, 12.5, 'rgba(238,243,250,0.78)', 'right');
  }

  function drawChallengeMarks(state) {
    const ch = state.challenge;
    if (!ch) return;
    if (ch.target) {
      context.fillStyle = PALETTE.target;
      context.fillRect(ch.target.x, ch.target.y, ch.target.w, ch.target.h);
      context.strokeStyle = PALETTE.targetEdge;
      context.lineWidth = 2.5;
      context.setLineDash([9, 6]);
      context.strokeRect(ch.target.x, ch.target.y, ch.target.w, ch.target.h);
      context.setLineDash([]);
      text('TARGET', ch.target.x + ch.target.w / 2, ch.target.y - 14, 15, PALETTE.good, 'center', '700');
    }
    if (ch.skyLine) {
      context.strokeStyle = PALETTE.skyline;
      context.lineWidth = 2.5;
      context.setLineDash([14, 8]);
      context.beginPath();
      context.moveTo(TOOLBAR_W + 8, ch.skyLine);
      context.lineTo(FIELD.width - 8, ch.skyLine);
      context.stroke();
      context.setLineDash([]);
      text('SKY LINE — hold a part above it', FIELD.width - 16, ch.skyLine - 15, 15, PALETTE.skyline, 'right', '700');
    }
  }

  /** Faint placement grid in build mode while snap is on: precise placement you can see. */
  function drawSnapGrid(state) {
    if (state.mode !== 'build' || !state.snap) return;
    const step = SNAP * 5;
    context.strokeStyle = 'rgba(238, 243, 250, 0.08)';
    context.lineWidth = 1;
    context.beginPath();
    for (let gx = TOOLBAR_W + step; gx < FIELD.width; gx += step) {
      context.moveTo(gx, 0);
      context.lineTo(gx, FIELD.groundY);
    }
    for (let gy = step; gy < FIELD.groundY; gy += step) {
      context.moveTo(TOOLBAR_W, gy);
      context.lineTo(FIELD.width, gy);
    }
    context.stroke();
  }

  function drawGhost(state, ui) {
    if (!ui.ghost || state.mode !== 'build') return;
    const { part, x, y, angle } = ui.ghost;
    context.save();
    context.globalAlpha = 0.55;
    context.translate(x, y);
    context.rotate(angle);
    if (part.shape === 'circle') {
      context.fillStyle = '#eef3fa';
      context.beginPath();
      context.arc(0, 0, part.r, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = '#eef3fa';
      context.fillRect(-part.w / 2, -part.h / 2, part.w, part.h);
    }
    context.restore();
    context.save();
    context.translate(x, y);
    context.rotate(angle);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2;
    context.setLineDash([6, 4]);
    if (part.shape === 'circle') {
      context.beginPath();
      context.arc(0, 0, part.r, 0, Math.PI * 2);
      context.stroke();
    } else {
      context.strokeRect(-part.w / 2, -part.h / 2, part.w, part.h);
    }
    context.restore();
    // Centre crosshair plus a live angle readout, so Q/E rotation is precise
    // and the snap state is legible while placing.
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 1.8;
    context.beginPath();
    context.moveTo(x - 10, y);
    context.lineTo(x + 10, y);
    context.moveTo(x, y - 10);
    context.lineTo(x, y + 10);
    context.stroke();
    const degrees = Math.round((angle * 180) / Math.PI);
    const label = state.snap ? `${part.label} · ${degrees}° · snap ${SNAP}px` : `${part.label} · ${degrees}°`;
    context.fillStyle = PALETTE.panel;
    const labelW = 24 + label.length * 7.2;
    roundRect(x - labelW / 2, y - 52, labelW, 26, 7);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.2;
    context.stroke();
    text(label, x, y - 39, 13.5, PALETTE.text, 'center', '700');
  }

  function drawConnectLine(state, ui) {
    const from = state.tool.connectFrom;
    if (!from || !ui.pointer) return;
    const pa = anchorWorld(from.body, from.local.x, from.local.y);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 2.5;
    context.setLineDash([7, 5]);
    context.beginPath();
    context.moveTo(pa.x, pa.y);
    context.lineTo(ui.pointer.x, ui.pointer.y);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = PALETTE.accent;
    context.beginPath();
    context.arc(pa.x, pa.y, 5, 0, Math.PI * 2);
    context.fill();
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const fade = 1 - p.life / p.maxLife;
      context.globalAlpha = Math.max(0, fade);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size * (0.5 + fade * 0.5), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  /** One five-pointed star, filled gold when earned, a dim outline when not. */
  function drawStar(cx, cy, r, earned) {
    context.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const rad = i % 2 === 0 ? r : r * 0.45;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    if (earned) {
      context.fillStyle = '#ffb03a';
      context.fill();
      context.strokeStyle = '#c98a1d';
    } else {
      context.fillStyle = 'rgba(157, 178, 204, 0.18)';
      context.fill();
      context.strokeStyle = 'rgba(157, 178, 204, 0.6)';
    }
    context.lineWidth = 2;
    context.stroke();
  }

  function drawWinBanner(state, ui) {
    if (!state.challenge || !state.challenge.won) return;
    // Compact banner, raised so the finished build below it (ramp, tower,
    // cart, orb in the basket) stays visible: the result must show the
    // construction, not bury it under the announcement.
    const w = 560;
    const h = 176;
    const x = FIELD.width / 2 - w / 2 + 60;
    const y = 92;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.good;
    context.lineWidth = 3;
    context.stroke();
    text('CHALLENGE COMPLETE!', x + w / 2, y + 34, 34, PALETTE.good, 'center', '800');
    const stars = state.challenge.stars || 1;
    for (let i = 0; i < 3; i += 1) {
      drawStar(x + w / 2 + (i - 1) * 56, y + 76, 20, i < stars);
    }
    const used = state.challenge.partsAtWin || ui.partsUsed;
    const limit = ui.budget;
    text(`${used} of ${limit} parts used`, x + w / 2, y + 112, 18, PALETTE.text, 'center', '700');
    const limits = starLimits(limit);
    const hint = stars >= 3
      ? 'Lean build! Chase another challenge — or beat your parts count.'
      : stars === 2
        ? `Use ${limits.three} parts or fewer for 3 stars — rebuild it leaner!`
        : `Use ${limits.two} parts or fewer for 2 stars — rebuild it leaner!`;
    text(hint, x + w / 2, y + 140, 16, PALETTE.muted, 'center');
    text('Esc for the menu · R to reset · Space to keep tinkering', x + w / 2, y + 162, 13.5, 'rgba(238,243,250,0.55)', 'center');
  }

  function drawHelp() {
    const w = 640;
    const h = 454;
    const x = FIELD.width / 2 - w / 2 + 60;
    const y = FIELD.height / 2 - h / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text('How to play', x + w / 2, y + 40, 28, PALETTE.text, 'center', '700');
    const lines = [
      'BUILD: click a part, then click the world to place it. Drag to move.',
      'Q / E or mouse wheel rotates. Hold Shift (or Snap) for grid placement.',
      'Wheels, motors and balloons weld themselves onto parts they overlap.',
      'F flips a selected motor — its rim arrow shows which way it drives.',
      'Rope / Spring / Weld tools: click two parts to connect them.',
      'Welds join touching parts, and a welded build drags as one piece.',
      'Materials change weight and grip: wood is light, stone heavy, metal slick.',
      'Space runs the physics. P pauses, T is slow-mo, R resets the challenge.',
      'Ctrl+Z undoes, Delete removes the selected part, M mutes, H closes this.',
      'Bombs explode on a fuse. Balloons lift. Motors drive. Break your build',
      'and rebuild it better — that is the game.',
    ];
    lines.forEach((line, i) => text(line, x + 36, y + 88 + i * 34, 17, PALETTE.muted, 'left'));
  }

  function drawTitle(state, ui) {
    drawSky(state);
    // A quiet demo scene behind the title: a small tower and a ramp.
    context.fillStyle = PALETTE.ground;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
    context.fillStyle = '#5d7d43';
    context.fillRect(0, FIELD.groundY, FIELD.width, 7);
    text('FORGEFALL', FIELD.width / 2, 104, 84, PALETTE.text, 'center', '800');
    text('P H Y S I C S   S A N D B O X', FIELD.width / 2, 152, 26, PALETTE.accent, 'center', '700');
    text('Build it. Run it. Watch it fall. Build it better.', FIELD.width / 2, 196, 19, PALETTE.muted, 'center');
    for (const button of titleButtons()) {
      const saved = ui.progress && ui.progress[button.challengeId];
      const done = Boolean(saved);
      // Progress stores the best star count (1-3); older saves stored plain true.
      const earned = typeof saved === 'number' ? saved : done ? 1 : 0;
      context.fillStyle = ui.hover === button.id ? PALETTE.buttonHot : PALETTE.button;
      roundRect(button.x, button.y, button.w, button.h, 11);
      context.fill();
      context.strokeStyle = done ? PALETTE.good : 'rgba(238,243,250,0.25)';
      context.lineWidth = done ? 2.5 : 1.5;
      context.stroke();
      text(button.label, button.x + button.w / 2, button.y + button.h / 2, 22, PALETTE.text, 'center', '700');
      if (done) {
        for (let i = 0; i < 3; i += 1) {
          drawStar(button.x + button.w - 78 + i * 26, button.y + button.h / 2, 10, i < earned);
        }
      }
    }
    text('Pick a challenge — or free-play. Every scene is yours to rebuild.', FIELD.width / 2, 640, 16, PALETTE.muted, 'center');
    text('Mouse + keyboard · H for help in game', FIELD.width / 2, 668, 14, 'rgba(238,243,250,0.5)', 'center');
  }

  function draw(state, screen, ui) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, ui);
      return;
    }
    const shakeX = state.shake ? (Math.sin(state.time * 91) * state.shake) : 0;
    const shakeY = state.shake ? (Math.cos(state.time * 83) * state.shake) : 0;
    context.save();
    context.translate(shakeX, shakeY);
    drawSky(state);
    drawSnapGrid(state);
    drawChallengeMarks(state);
    for (const body of state.engine.bodies) {
      if (body.isStatic) drawStatic(body);
    }
    for (const body of state.engine.bodies) {
      if (!body.isStatic && !body.dead) drawGroundShadow(body);
    }
    for (const con of state.engine.constraints) drawConstraint(con);
    for (const body of state.engine.bodies) {
      if (!body.isStatic && !body.dead) drawMotionStreak(body);
    }
    for (const body of state.engine.bodies) {
      if (!body.isStatic && !body.dead) drawBody(body, state);
    }
    drawBolts(state);
    drawParticles(state);
    drawRings(state);
    drawGhost(state, ui);
    drawConnectLine(state, ui);
    context.restore();
    drawToolbar(state, ui);
    drawHud(state, ui);
    drawWinBanner(state, ui);
    if (ui.paused && state.mode === 'play') {
      text('PAUSED', FIELD.width / 2 + 60, 120, 30, PALETTE.text, 'center', '800');
    }
    if (ui.help) drawHelp();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toWorld, view };
}
