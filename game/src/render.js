// Drawing only: the world's state in, pixels out. The 1280x720 playfield is scaled to
// fit the window and centred. Bodies are filled with procedural material textures,
// the toolbar and HUD are canvas-drawn buttons whose layout is shared with the loop
// for hit-testing, and particles, ghost previews and banners all live here.

import { CHALLENGES, FIELD, FONT, MATERIALS, MATERIAL_ORDER, PALETTE, PARTS } from './config.js';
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
    grad.addColorStop(0.7, PALETTE.skyBottom);
    grad.addColorStop(1, '#54749c');
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Sun.
    context.fillStyle = 'rgba(255, 214, 130, 0.9)';
    context.beginPath();
    context.arc(1150, 92, 34, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255, 214, 130, 0.18)';
    context.beginPath();
    context.arc(1150, 92, 58, 0, Math.PI * 2);
    context.fill();
    // Clouds drift slowly with world time.
    context.fillStyle = 'rgba(238, 243, 250, 0.75)';
    for (const cloud of clouds) {
      const cx = ((cloud.x + state.time * 6) % (FIELD.width + 240)) - 120;
      context.beginPath();
      context.ellipse(cx, cloud.y, 52 * cloud.s, 17 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx + 34 * cloud.s, cloud.y + 4, 38 * cloud.s, 13 * cloud.s, 0, 0, Math.PI * 2);
      context.ellipse(cx - 36 * cloud.s, cloud.y + 5, 34 * cloud.s, 12 * cloud.s, 0, 0, Math.PI * 2);
      context.fill();
    }
    // Hills.
    context.fillStyle = PALETTE.hill;
    context.beginPath();
    context.moveTo(0, FIELD.groundY);
    context.quadraticCurveTo(240, FIELD.groundY - 120, 520, FIELD.groundY - 40);
    context.quadraticCurveTo(760, FIELD.groundY - 110, 1020, FIELD.groundY - 30);
    context.quadraticCurveTo(1180, FIELD.groundY - 80, FIELD.width, FIELD.groundY - 46);
    context.lineTo(FIELD.width, FIELD.groundY);
    context.closePath();
    context.fill();
    // Chasm darkness under the ground line (visible where no ground span covers it).
    const pit = context.createLinearGradient(0, FIELD.groundY, 0, FIELD.height);
    pit.addColorStop(0, '#241d16');
    pit.addColorStop(1, '#0a0806');
    context.fillStyle = pit;
    context.fillRect(0, FIELD.groundY, FIELD.width, FIELD.height - FIELD.groundY);
  }

  function drawStatic(body) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    context.fillStyle = PALETTE.ground;
    context.fillRect(-body.hw, -body.hh, body.w, body.h);
    context.fillStyle = PALETTE.groundDark;
    context.fillRect(-body.hw, -body.hh + body.h * 0.55, body.w, body.h * 0.45);
    // Grass lip on long flat spans.
    if (body.w > 200 && Math.abs(body.angle) < 0.01) {
      context.fillStyle = '#5d7d43';
      context.fillRect(-body.hw, -body.hh, body.w, 7);
    }
    context.strokeStyle = 'rgba(0,0,0,0.35)';
    context.lineWidth = 2;
    context.strokeRect(-body.hw, -body.hh, body.w, body.h);
    context.restore();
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
    context.strokeStyle = 'rgba(10, 12, 18, 0.55)';
    context.lineWidth = 2;
    context.stroke();
    // Top light so flat fills read as solid.
    context.fillStyle = 'rgba(255,255,255,0.10)';
    if (body.shape === 'rect') context.fillRect(-body.hw, -body.hh, body.w, Math.min(6, body.h * 0.3));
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
    } else if (body.kind === 'balloon') {
      context.fillStyle = '#8a2f22';
      context.beginPath();
      context.moveTo(-5, body.r - 2);
      context.lineTo(5, body.r - 2);
      context.lineTo(0, body.r + 7);
      context.closePath();
      context.fill();
    } else if (body.kind === 'bomb') {
      context.fillStyle = '#3a3f4a';
      context.fillRect(-6, -body.r - 6, 12, 8);
      // Fuse spark flickers as the fuse burns down.
      const spark = 2.4 + Math.sin(state.time * 31 + body.id) * 1.4;
      context.fillStyle = '#ffd166';
      context.beginPath();
      context.arc(6, -body.r - 10, spark, 0, Math.PI * 2);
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
      context.strokeStyle = '#c8a165';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      const sag = Math.min(26, Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.08);
      context.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
      context.stroke();
    } else if (con.kind === 'spring') {
      const dx = pb.x - pa.x;
      const dy = pb.y - pa.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const coils = 9;
      context.strokeStyle = '#8fb0cc';
      context.lineWidth = 2.6;
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      for (let i = 1; i < coils; i += 1) {
        const t = i / coils;
        const off = (i % 2 === 0 ? 1 : -1) * 7;
        context.lineTo(pa.x + dx * t + nx * off, pa.y + dy * t + ny * off);
      }
      context.lineTo(pb.x, pb.y);
      context.stroke();
    } else {
      context.fillStyle = '#d7dee9';
      context.beginPath();
      context.arc((pa.x + pb.x) / 2, (pa.y + pb.y) / 2, 5, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#5b6b82';
      context.lineWidth = 1.6;
      context.stroke();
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
        label = state.mode === 'play' ? 'PLAYING — build' : 'BUILD — play';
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
    const used = ui.partsUsed;
    const budget = ui.budget;
    context.fillStyle = PALETTE.panel;
    roundRect(FIELD.width - 216, 10, 206, 56, 10);
    context.fill();
    context.stroke();
    text(`Parts ${used} / ${budget}`, FIELD.width - 113, 30, 18, used >= budget ? PALETTE.bad : PALETTE.text, 'center', '700');
    const modeLabel = state.mode === 'play' ? (ui.paused ? 'PAUSED' : ui.slowmo ? 'PLAY · SLOW-MO' : 'PLAY') : 'BUILD';
    text(modeLabel, FIELD.width - 113, 53, 13.5, state.mode === 'play' ? PALETTE.good : PALETTE.accent, 'center', '700');
    if (state.challenge && state.challenge.holdTimer > 0 && !state.challenge.won) {
      const frac = Math.min(1, state.challenge.holdTimer / 2);
      context.fillStyle = 'rgba(94,224,138,0.25)';
      roundRect(FIELD.width / 2 - 130, 76, 260, 12, 6);
      context.fill();
      context.fillStyle = PALETTE.good;
      roundRect(FIELD.width / 2 - 130, 76, 260 * frac, 12, 6);
      context.fill();
    }
    if (state.messageTimer > 0 && state.message) {
      context.globalAlpha = Math.min(1, state.messageTimer);
      context.fillStyle = PALETTE.panel;
      const w = Math.min(760, 40 + state.message.length * 8.4);
      roundRect(FIELD.width / 2 - w / 2 + 60, FIELD.height - 46, w, 34, 9);
      context.fill();
      text(state.message, FIELD.width / 2 + 60, FIELD.height - 29, 15.5, PALETTE.text, 'center');
      context.globalAlpha = 1;
    }
    text('Drag parts · Q/E or wheel rotates · Space = build/play · R = reset · H = help', FIELD.width - 14, FIELD.height - 14, 12.5, 'rgba(238,243,250,0.55)', 'right');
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

  function drawWinBanner(state) {
    if (!state.challenge || !state.challenge.won) return;
    const w = 560;
    const h = 130;
    const x = FIELD.width / 2 - w / 2 + 60;
    const y = 120;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, w, h, 14);
    context.fill();
    context.strokeStyle = PALETTE.good;
    context.lineWidth = 3;
    context.stroke();
    text('CHALLENGE COMPLETE!', x + w / 2, y + 44, 34, PALETTE.good, 'center', '800');
    text('Your build did it. Esc for the menu — or keep tinkering.', x + w / 2, y + 86, 17, PALETTE.text, 'center');
  }

  function drawHelp() {
    const w = 640;
    const h = 420;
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
      'Rope / Spring / Weld tools: click two parts to connect them.',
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
      const done = ui.progress && ui.progress[button.challengeId];
      context.fillStyle = ui.hover === button.id ? PALETTE.buttonHot : PALETTE.button;
      roundRect(button.x, button.y, button.w, button.h, 11);
      context.fill();
      context.strokeStyle = done ? PALETTE.good : 'rgba(238,243,250,0.25)';
      context.lineWidth = done ? 2.5 : 1.5;
      context.stroke();
      text(button.label, button.x + button.w / 2, button.y + button.h / 2, 22, PALETTE.text, 'center', '700');
      if (done) text('✓ done', button.x + button.w - 52, button.y + button.h / 2, 16, PALETTE.good, 'center', '700');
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
    drawChallengeMarks(state);
    for (const body of state.engine.bodies) {
      if (body.isStatic) drawStatic(body);
    }
    for (const con of state.engine.constraints) drawConstraint(con);
    for (const body of state.engine.bodies) {
      if (!body.isStatic && !body.dead) drawBody(body, state);
    }
    drawParticles(state);
    drawGhost(state, ui);
    drawConnectLine(state, ui);
    context.restore();
    drawToolbar(state, ui);
    drawHud(state, ui);
    drawWinBanner(state);
    if (ui.paused && state.mode === 'play') {
      text('PAUSED', FIELD.width / 2 + 60, 120, 30, PALETTE.text, 'center', '800');
    }
    if (ui.help) drawHelp();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toWorld, view };
}
