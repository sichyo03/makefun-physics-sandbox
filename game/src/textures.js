// Procedural canvas textures: wood grain, stone speckle, brushed metal, rubber tread,
// balloon sheen. Each is painted once onto an offscreen canvas with a seeded generator,
// then tiled as a pattern inside body shapes so materials read with weight at a glance.

import { MATERIALS } from './config.js';
import { createRandom } from './random.js';

const SIZE = 128;
const cache = new Map();

function makeCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  return canvas;
}

function paintWood(ctx, mat, random) {
  ctx.fillStyle = mat.base;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // Broad light/dark bands first, so the grain survives the contact-sheet
  // shrink instead of averaging out to flat brown.
  for (let i = 0; i < 5; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? mat.light : mat.dark;
    ctx.globalAlpha = 0.16 + random() * 0.14;
    ctx.fillRect(0, random() * SIZE, SIZE, 10 + random() * 18);
  }
  for (let i = 0; i < 26; i += 1) {
    const y = random() * SIZE;
    ctx.strokeStyle = i % 3 === 0 ? mat.light : mat.grain;
    ctx.globalAlpha = 0.4 + random() * 0.45;
    ctx.lineWidth = 1.4 + random() * 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= SIZE; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.08 + i) * 2.2 + (random() - 0.5) * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.75;
  for (let i = 0; i < 3; i += 1) {
    const x = random() * SIZE;
    const y = random() * SIZE;
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + random() * 5, 3 + random() * 3.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y, 1.8 + random() * 2, 1.4 + random() * 1.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintStone(ctx, mat, random) {
  ctx.fillStyle = mat.base;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // Larger, stronger speckle: fine 1px grain averages to flat grey when
  // the sheet shrinks, so the stone needs chunky contrast to read heavy.
  for (let i = 0; i < 420; i += 1) {
    ctx.fillStyle = random() < 0.5 ? mat.dark : mat.light;
    ctx.globalAlpha = 0.22 + random() * 0.38;
    const s = 2 + random() * 4;
    ctx.fillRect(random() * SIZE, random() * SIZE, s, s * (0.6 + random() * 0.6));
  }
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = mat.dark;
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i += 1) {
    let x = random() * SIZE;
    let y = random() * SIZE;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s += 1) {
      x += (random() - 0.5) * 34;
      y += (random() - 0.5) * 34;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintMetal(ctx, mat, random) {
  ctx.fillStyle = mat.base;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // A diagonal sheen band, so metal catches the light differently from
  // stone at a glance instead of reading as blue-grey stone.
  const sheen = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  sheen.addColorStop(0, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.62, 'rgba(0,0,0,0.14)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.10)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 140; i += 1) {
    const y = random() * SIZE;
    ctx.strokeStyle = random() < 0.5 ? mat.light : mat.grain;
    ctx.globalAlpha = 0.2 + random() * 0.32;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(SIZE, y + (random() - 0.5) * 3);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.95;
  for (const [x, y] of [[11, 11], [SIZE - 11, 11], [11, SIZE - 11], [SIZE - 11, SIZE - 11]]) {
    ctx.fillStyle = mat.dark;
    ctx.beginPath();
    ctx.arc(x, y, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = mat.light;
    ctx.beginPath();
    ctx.arc(x - 1.3, y - 1.3, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function paintRubber(ctx, random) {
  ctx.fillStyle = '#2c2f36';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = '#3d4149';
  for (let x = -SIZE; x < SIZE * 2; x += 14) {
    ctx.save();
    ctx.translate(x, 0);
    ctx.rotate(0.5);
    ctx.fillRect(0, -SIZE, 6, SIZE * 3);
    ctx.restore();
  }
  ctx.globalAlpha = 0.25;
  ctx.fillStyle = '#171a1f';
  for (let i = 0; i < 200; i += 1) ctx.fillRect(random() * SIZE, random() * SIZE, 2, 2);
  ctx.globalAlpha = 1;
}

function paintBalloon(ctx, random) {
  const grad = ctx.createRadialGradient(SIZE * 0.38, SIZE * 0.32, 8, SIZE / 2, SIZE / 2, SIZE * 0.62);
  grad.addColorStop(0, '#ffd9d2');
  grad.addColorStop(0.35, '#ff7a66');
  grad.addColorStop(1, '#c93a2a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.ellipse(SIZE / 2, SIZE / 2, Math.abs(i) * 16 + 6, SIZE * 0.52, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  void random;
}

const PAINTERS = { wood: paintWood, stone: paintStone, metal: paintMetal };

/** A repeating pattern for a material, created once per material+seed bucket. */
export function materialPattern(ctx, materialId, seed) {
  const key = `${materialId}:${seed % 4}`;
  if (!cache.has(key)) {
    const canvas = makeCanvas();
    const random = createRandom(1000 + seed * 7919 + materialId.length * 131);
    const painter = PAINTERS[materialId] || paintWood;
    painter(canvas.getContext('2d'), MATERIALS[materialId] || MATERIALS.wood, random);
    cache.set(key, ctx.createPattern(canvas, 'repeat'));
  }
  return cache.get(key);
}

/** A repeating pattern for special part kinds (rubber wheels, balloons). */
export function specialPattern(ctx, kind) {
  const key = `special:${kind}`;
  if (!cache.has(key)) {
    const canvas = makeCanvas();
    const random = createRandom(kind === 'balloon' ? 4242 : 777);
    if (kind === 'balloon') paintBalloon(canvas.getContext('2d'), random);
    else paintRubber(canvas.getContext('2d'), random);
    cache.set(key, ctx.createPattern(canvas, 'repeat'));
  }
  return cache.get(key);
}
