// Forgefall Sandbox — every tuning number, material and part definition in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 656 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Gravity in logical pixels per second squared — heavy enough that stone feels like stone. */
export const GRAVITY = 1500;

/** Substeps per fixed step and constraint passes per substep: the solver's quality knobs. */
export const SUBSTEPS = 2;
export const SOLVER_PASSES = 4;

/** Bodies slower than this (px/s, rad/s) for a while fall asleep so towers can stand. */
export const SLEEP_SPEED = 14;
export const SLEEP_SPIN = 0.35;
export const SLEEP_DELAY = 0.45;

/** Grid snap size for precise placement (hold Shift or toggle with G). */
export const SNAP = 10;

/** Rotate step for Q/E and the mouse wheel, in radians. */
export const ROTATE_STEP = Math.PI / 24;

/** How many player-placed parts one scene may hold. */
export const MAX_PARTS = 90;

/** Undo history depth (full scene snapshots). */
export const UNDO_DEPTH = 40;

/**
 * The three build materials. density scales mass, friction grips, restitution bounces,
 * and the palette drives the procedural texture painter.
 */
export const MATERIALS = {
  wood: {
    label: 'Wood',
    density: 0.55,
    friction: 0.62,
    restitution: 0.12,
    base: '#a4713b',
    dark: '#7c5227',
    light: '#c68f52',
    grain: '#8a5f30',
  },
  stone: {
    label: 'Stone',
    density: 1.55,
    friction: 0.85,
    restitution: 0.04,
    base: '#8d929c',
    dark: '#646a75',
    light: '#aeb4bf',
    grain: '#767d89',
  },
  metal: {
    label: 'Metal',
    density: 2.3,
    friction: 0.32,
    restitution: 0.28,
    base: '#5f7d99',
    dark: '#3f576e',
    light: '#8fb0cc',
    grain: '#4d6a84',
  },
};

export const MATERIAL_ORDER = ['wood', 'stone', 'metal'];

/**
 * The spawn toolbar's parts. shape is rect (w x h) or circle (r). Special kinds:
 * wheel (rolls free), motor (a wheel that drives itself), balloon (lifts), bomb (explodes).
 * Tools (rope, spring, weld) connect two bodies instead of spawning one.
 */
export const PARTS = [
  { id: 'plank', label: 'Plank', shape: 'rect', w: 176, h: 18, kind: 'part' },
  { id: 'beam', label: 'Beam', shape: 'rect', w: 96, h: 34, kind: 'part' },
  { id: 'box', label: 'Box', shape: 'rect', w: 56, h: 56, kind: 'part' },
  { id: 'ball', label: 'Ball', shape: 'circle', r: 26, kind: 'part' },
  { id: 'wheel', label: 'Wheel', shape: 'circle', r: 30, kind: 'wheel' },
  { id: 'motor', label: 'Motor', shape: 'circle', r: 30, kind: 'motor' },
  { id: 'balloon', label: 'Balloon', shape: 'circle', r: 25, kind: 'balloon' },
  { id: 'bomb', label: 'Bomb', shape: 'circle', r: 21, kind: 'bomb' },
  { id: 'rope', label: 'Rope', kind: 'tool', tool: 'rope' },
  { id: 'spring', label: 'Spring', kind: 'tool', tool: 'spring' },
  { id: 'weld', label: 'Weld', kind: 'tool', tool: 'weld' },
];

/** Balloon lift: upward acceleration applied to the balloon (and whatever it carries). */
export const BALLOON_LIFT = 6000;

/** Bomb: fuse seconds after play starts, blast radius and impulse strength. */
export const BOMB = { fuse: 2.4, radius: 210, power: 950 };

/** Motor wheel drive: target spin magnitude (rad/s) and how hard it pushes toward it.
 * Each motor carries its own direction (body.spinDir, +1 clockwise = drives right
 * on the ground, -1 the other way; F flips the selected motor in build mode), so a
 * cart can be built to drive either way and its rim arrow shows which. The push
 * is strong enough that a loaded cart reaches driving speed in well under a second —
 * at the old gentler push a two-motor cart still crawled at a third of its top speed
 * after a full second, so motors read as decoration instead of drive. */
export const MOTOR = { spin: 7.5, torque: 6.0 };

/** Constraint stiffness per kind (0 = slack, 1 = rigid). Ropes only pull, never push. */
export const CONSTRAINT_STIFFNESS = { rope: 0.92, spring: 0.16, weld: 0.96 };

/** The four challenges plus free play. goal text is what the HUD shows. */
export const CHALLENGES = [
  {
    id: 'bridge',
    name: 'Bridge the Chasm',
    goal: 'Get the golden payload across the chasm into the target zone.',
    budget: 24,
  },
  {
    id: 'topple',
    name: 'Topple the Tower',
    goal: 'Knock the golden orb off the tower and onto the ground.',
    budget: 16,
  },
  {
    id: 'sky',
    name: 'Reach the Sky',
    goal: 'Hold any part of your build above the sky line for 2 seconds.',
    budget: 26,
  },
  {
    id: 'deliver',
    name: 'Deliver the Orb',
    goal: 'Roll the orb down into the basket and let it come to rest.',
    budget: 18,
  },
];

export const PALETTE = {
  backdrop: '#0d1017',
  skyTop: '#1c2b45',
  skyBottom: '#3d5a7d',
  hill: '#2c4258',
  ground: '#4a4238',
  groundDark: '#38312a',
  panel: 'rgba(16, 22, 34, 0.92)',
  panelEdge: '#5b7ba6',
  text: '#eef3fa',
  muted: '#9db2cc',
  accent: '#ffb03a',
  good: '#5ee08a',
  bad: '#ff6b5e',
  target: 'rgba(94, 224, 138, 0.25)',
  targetEdge: '#5ee08a',
  skyline: '#ffd166',
  toolbar: 'rgba(13, 19, 30, 0.94)',
  button: '#22334d',
  buttonHot: '#31517d',
  buttonOn: '#b97a1e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * Star rating for a won challenge: the leaner the build, the more stars.
 * Three stars at half the parts budget or fewer, two at three quarters,
 * one for any win inside the budget — so every solved challenge invites
 * a leaner rebuild.
 */
export function starLimits(budget) {
  return { three: Math.ceil(budget * 0.5), two: Math.ceil(budget * 0.75) };
}

export function starsForParts(used, budget) {
  if (!budget || budget <= 0) return 1;
  const limits = starLimits(budget);
  if (used <= limits.three) return 3;
  if (used <= limits.two) return 2;
  return 1;
}

/** Where challenge progress is kept between visits (this browser only). */
export const PROGRESS_KEY = 'forgefall.progress';
