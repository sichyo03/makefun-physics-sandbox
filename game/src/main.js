// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. Two screens — the title
// (challenge picker) and the game (build and play modes inside it).
//
// ?seed=N fixes the random stream. ?shot=cover|collapse|flight|result (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { CHALLENGES, PARTS, PROGRESS_KEY, ROTATE_STEP, SNAP, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_GAME, SCREEN_TITLE, titleButtons, toolbarButtons } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const TOOLBAR_W = 172;
const PART_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus'];

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function announce(message) {
  status.textContent = message;
}

function loadProgress() {
  try {
    return JSON.parse(window.localStorage.getItem(PROGRESS_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function saveProgress(progress) {
  try {
    window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Storage can be off (private windows): progress then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.ui);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y, rect) => renderer.toWorld(x, y, rect));
  let screen = SCREEN_TITLE;
  let paused = false;
  let slowmo = false;
  let help = false;
  let ghostAngle = 0;
  let dragBody = null;
  let dragOffset = { x: 0, y: 0 };
  let accumulator = 0;
  let last = performance.now();
  const progress = loadProgress();

  world.setup('free');

  function startChallenge(id) {
    world.setup(id);
    screen = SCREEN_GAME;
    paused = false;
    help = false;
    const def = CHALLENGES.find((c) => c.id === id);
    announce(def ? `${def.name}. ${def.goal}` : 'Free play. Build anything.');
  }

  function snapped(value) {
    const useSnap = world.state.snap || input.isHeld('ShiftLeft') || input.isHeld('ShiftRight');
    return useSnap ? Math.round(value / SNAP) * SNAP : value;
  }

  function buttonAt(buttons, x, y) {
    for (const button of buttons) {
      if (x >= button.x && x <= button.x + button.w && y >= button.y && y <= button.y + button.h) return button;
    }
    return null;
  }

  function handleToolbar(button) {
    audio.click();
    const state = world.state;
    if (button.kind === 'mode') {
      world.setMode(state.mode === 'build' ? 'play' : 'build');
    } else if (button.kind === 'part') {
      state.tool.partId = button.part.id;
      state.tool.connectFrom = null;
      if (state.mode !== 'build') world.setMode('build');
    } else if (button.kind === 'material') {
      state.tool.material = button.materialId;
      if (state.selected) world.setMaterial(state.selected, button.materialId);
    } else if (button.id === 'undo') world.undo();
    else if (button.id === 'clear') world.clearPlayerParts();
    else if (button.id === 'pause') paused = !paused;
    else if (button.id === 'slow') slowmo = !slowmo;
    else if (button.id === 'snap') state.snap = !state.snap;
    else if (button.id === 'sound') audio.toggleMute();
    else if (button.id === 'help') help = !help;
    else if (button.id === 'menu') {
      screen = SCREEN_TITLE;
      announce('Forgefall Sandbox. Pick a challenge.');
    }
  }

  function handlePointer(edges) {
    const state = world.state;
    const pointer = input.pointer;
    if (screen === SCREEN_TITLE) {
      if (edges.justDown) {
        const button = buttonAt(titleButtons(), pointer.x, pointer.y);
        if (button) {
          audio.unlock();
          audio.click();
          startChallenge(button.challengeId);
        }
      }
      return;
    }
    if (edges.justDown) {
      audio.unlock();
      if (pointer.x < TOOLBAR_W) {
        const button = buttonAt(toolbarButtons(), pointer.x, pointer.y);
        if (button) handleToolbar(button);
        return;
      }
      const body = state.engine.queryPoint(pointer.x, pointer.y);
      const def = world.partDef(state.tool.partId);
      if (state.mode === 'build' && def.kind === 'tool') {
        if (body) {
          if (state.tool.connectFrom) world.finishConnect(body, pointer.x, pointer.y);
          else world.beginConnect(body, pointer.x, pointer.y);
        } else {
          state.tool.connectFrom = null;
        }
        return;
      }
      if (body) {
        state.selected = body;
        const lock = world.goalLockFor(body);
        if (lock) {
          // Locked challenge furniture: selectable so the click reads,
          // but never dragged in either mode — hauling the payload or
          // orb to its goal by hand (teleport in build mode, mouse
          // force in play mode) would win with no build at all. The
          // lock also covers parts joined to the goal body: hauling
          // its welded or roped partner by hand is the same haul one
          // step removed, so the drag never starts for them either.
          if (lock === body) world.explainGoalLock(body);
          else world.explainJoinedLock(lock);
        } else {
          dragBody = body;
          state.heldBody = body;
          dragOffset = { x: body.x - pointer.x, y: body.y - pointer.y };
          if (state.mode === 'build') world.beginEdit();
          state.engine.wake(body);
        }
      } else if (state.mode === 'build') {
        world.spawnAt(state.tool.partId, snapped(pointer.x), snapped(pointer.y), ghostAngle);
      }
    }
    if (edges.rightJustDown && pointer.x >= TOOLBAR_W && state.mode === 'build') {
      const body = state.engine.queryPoint(pointer.x, pointer.y);
      if (body) world.deleteBody(body);
    }
    if (edges.justUp) {
      dragBody = null;
      state.heldBody = null;
    }
    if (dragBody && pointer.down) {
      if (state.mode === 'build') {
        world.moveBody(dragBody, snapped(pointer.x + dragOffset.x), snapped(pointer.y + dragOffset.y));
      } else {
        // In play mode a drag pulls the body toward the pointer.
        const tx = pointer.x + dragOffset.x;
        const ty = pointer.y + dragOffset.y;
        dragBody.vx = Math.max(-900, Math.min(900, (tx - dragBody.x) * 14));
        dragBody.vy = Math.max(-900, Math.min(900, (ty - dragBody.y) * 14));
        state.engine.wake(dragBody);
      }
    }
    if (edges.wheel !== 0) {
      if (state.mode === 'build') {
        if (state.selected && !dragBody) {
          world.beginEdit();
          world.rotateBody(state.selected, edges.wheel * ROTATE_STEP);
        } else {
          ghostAngle += edges.wheel * ROTATE_STEP;
        }
      }
    }
  }

  function handleKeys(pressed) {
    const state = world.state;
    if (screen === SCREEN_TITLE) {
      const ids = [...CHALLENGES.map((c) => c.id), 'free'];
      PART_KEYS.forEach((code, i) => {
        if (pressed.has(code) && ids[i]) startChallenge(ids[i]);
      });
      if (pressed.has('Enter')) startChallenge('free');
      return;
    }
    if (pressed.has('Escape')) {
      screen = SCREEN_TITLE;
      announce('Forgefall Sandbox. Pick a challenge.');
      return;
    }
    if (pressed.has('Space')) world.setMode(state.mode === 'build' ? 'play' : 'build');
    if (pressed.has('KeyP')) paused = !paused;
    if (pressed.has('KeyT')) slowmo = !slowmo;
    if (pressed.has('KeyH')) help = !help;
    if (pressed.has('KeyM')) audio.toggleMute();
    if (pressed.has('KeyG')) state.snap = !state.snap;
    if (pressed.has('KeyR')) {
      world.setup(state.challengeId);
      paused = false;
      announce('Challenge reset.');
    }
    if (state.mode === 'build') {
      PART_KEYS.forEach((code, i) => {
        if (pressed.has(code) && PARTS[i]) {
          state.tool.partId = PARTS[i].id;
          state.tool.connectFrom = null;
        }
      });
      if (pressed.has('KeyQ') || pressed.has('KeyE')) {
        const delta = (pressed.has('KeyE') ? 1 : -1) * ROTATE_STEP;
        if (state.selected) {
          world.beginEdit();
          world.rotateBody(state.selected, delta);
        } else {
          ghostAngle += delta;
        }
      }
      if (pressed.has('KeyF') && state.selected && state.selected.kind === 'motor') {
        world.flipMotor(state.selected);
      }
      if ((pressed.has('KeyZ') && (input.isHeld('ControlLeft') || input.isHeld('ControlRight'))) || pressed.has('KeyU')) world.undo();
      if (pressed.has('KeyC')) world.clearPlayerParts();
      if ((pressed.has('Delete') || pressed.has('Backspace')) && state.selected) world.deleteBody(state.selected);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const edges = input.takePointerEdges();
    handlePointer(edges);
    handleKeys(input.takePressed());
    if (screen === SCREEN_GAME && !paused) {
      accumulator += elapsed * (slowmo ? 0.35 : 1);
      let guard = 0;
      while (accumulator >= STEP && guard < 8) {
        const events = world.step(STEP);
        accumulator -= STEP;
        guard += 1;
        if (events.impacts.length) {
          // Loudness follows approach speed, like the dust: resting contacts
          // (20-40 px/s) stay silent, real hits thud.
          const loudest = events.impacts.reduce((m, i) => Math.max(m, i.speed), 0);
          if (loudest >= 70) audio.thud(loudest);
        }
        if (events.explosions.length) audio.explosion();
        if (events.pops.length) audio.pop();
        if (events.wonNow) {
          audio.jingle(true);
          // Keep the best star count per challenge; older saves stored plain true.
          const id = world.state.challengeId;
          const stars = world.state.challenge ? world.state.challenge.stars || 1 : 1;
          const previous = progress[id];
          const previousStars = typeof previous === 'number' ? previous : previous ? 1 : 0;
          progress[id] = Math.max(previousStars, stars);
          saveProgress(progress);
          announce(`Challenge complete! ${stars} star${stars === 1 ? '' : 's'} earned.`);
        }
        if (events.failedNow) {
          audio.jingle(false);
          announce('The payload was lost. Press R to reset.');
        }
      }
      if (guard >= 8) accumulator = 0;
    } else {
      accumulator = 0;
    }
    const pointer = input.pointer;
    const state = world.state;
    const def = world.partDef(state.tool.partId);
    const ghost = screen === SCREEN_GAME && state.mode === 'build' && def.kind !== 'tool' && pointer.x >= TOOLBAR_W
      ? { part: def, x: snapped(pointer.x), y: snapped(pointer.y), angle: ghostAngle }
      : null;
    const hoverButton = screen === SCREEN_TITLE
      ? buttonAt(titleButtons(), pointer.x, pointer.y)
      : pointer.x < TOOLBAR_W
        ? buttonAt(toolbarButtons(), pointer.x, pointer.y)
        : null;
    renderer.draw(state, screen, {
      hover: hoverButton ? hoverButton.id : null,
      paused,
      slowmo,
      muted: audio.isMuted(),
      help,
      ghost,
      pointer,
      partsUsed: world.partsUsed(),
      budget: world.budget(),
      progress,
    });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_GAME && world.state.mode === 'play') paused = true;
  });

  announce('Forgefall Sandbox. Pick a challenge to start building.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
