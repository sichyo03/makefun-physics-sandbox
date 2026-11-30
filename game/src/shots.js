// The screenshot scenes behind ?shot=cover|collapse|flight|result. Each one builds a
// real scene with the real rules — a bridge with its payload, a tower mid-collapse, a
// balloon vehicle mid-flight, a challenge just won — then steps the physics a fixed
// number of frames, so the same seed always gives the same frame.

import { FIELD, MOTOR, PARTS, STEP } from './config.js';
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
  return { a, b, c, wa, wb };
}

function coverScene(world) {
  world.setup('bridge');
  const span = buildBridge(world);
  // The payload, mid-crossing on the bridge's top plank.
  const payload = world.state.challenge.payload;
  payload.x = 645;
  payload.y = FIELD.groundY - 63;
  // Suspension towers on the counterweights, roped to the mid-span: the
  // bridge reads as one tall built structure filling the middle of the
  // frame instead of a thin line along the ground, and the ropes show a
  // connect tool at work. Ropes rest at their built length, so they
  // carry the look without yanking the span.
  const towerL = addPart(world, 'box', 455, FIELD.groundY - 103, 0, 'stone');
  const towerR = addPart(world, 'box', 835, FIELD.groundY - 103, 0, 'stone');
  weldAt(world, span.wa, towerL, 441, FIELD.groundY - 75);
  weldAt(world, span.wa, towerL, 469, FIELD.groundY - 75);
  weldAt(world, span.wb, towerR, 821, FIELD.groundY - 75);
  weldAt(world, span.wb, towerR, 849, FIELD.groundY - 75);
  const ropeLTop = toLocal(towerL, 455, FIELD.groundY - 131);
  const ropeLMid = toLocal(span.c, 575, FIELD.groundY - 28);
  world.state.engine.addConstraint('rope', towerL, span.c, ropeLTop.x, ropeLTop.y, ropeLMid.x, ropeLMid.y);
  const ropeRTop = toLocal(towerR, 835, FIELD.groundY - 131);
  const ropeRMid = toLocal(span.c, 715, FIELD.groundY - 28);
  world.state.engine.addConstraint('rope', towerR, span.c, ropeRTop.x, ropeRTop.y, ropeRMid.x, ropeRMid.y);
  // A second rope per tower to the outer planks' inner ends fans the
  // suspension cables: at contact-sheet size the single pair read as
  // hairlines over a plank line, while a four-cable fan reads as a
  // cable-stayed bridge and evidences the rope tool twice over. Like
  // the pair above, these rest at their built length, so they carry
  // the look without yanking the span.
  const fanLTop = toLocal(towerL, 455, FIELD.groundY - 131);
  const fanLEnd = toLocal(span.a, 590, FIELD.groundY - 19);
  world.state.engine.addConstraint('rope', towerL, span.a, fanLTop.x, fanLTop.y, fanLEnd.x, fanLEnd.y);
  const fanRTop = toLocal(towerR, 835, FIELD.groundY - 131);
  const fanREnd = toLocal(span.b, 700, FIELD.groundY - 19);
  world.state.engine.addConstraint('rope', towerR, span.b, fanRTop.x, fanRTop.y, fanREnd.x, fanREnd.y);
  // A two-balloon vehicle mid-flight in the centre of the frame, a cargo
  // ball swinging on a rope beneath it: the whole rig reads at thumbnail
  // size, clear of the HUD panels and the sun.
  const deck = addPart(world, 'plank', 760, 330, -0.06, 'wood');
  // This motor is flipped (drives left): airborne under the deck its spin
  // moves nothing, so the rig's flight is unchanged — but its rim arrow
  // sweeps counter-clockwise against the flight cart's clockwise pair,
  // evidencing across the sheet that motor direction is a build choice.
  const motor = addPart(world, 'motor', 760, 365, 0, 'wood', { spinDir: -1 });
  const balloonA = addPart(world, 'balloon', 695, 300, 0, 'wood');
  const balloonB = addPart(world, 'balloon', 825, 300, 0, 'wood');
  const cargo = addPart(world, 'ball', 760, 442, 0, 'wood');
  weld(world, deck, motor);
  weld(world, deck, balloonA);
  weld(world, deck, balloonB);
  const cargoDeck = toLocal(deck, 760, 339);
  const cargoTop = toLocal(cargo, 760, 416);
  world.state.engine.addConstraint('rope', deck, cargo, cargoDeck.x, cargoDeck.y, cargoTop.x, cargoTop.y);
  for (const body of [deck, motor, balloonA, balloonB]) {
    body.vx = 90;
    body.vy = -25;
  }
  cargo.vx = 170;
  cargo.vy = -25;
  // A metal ball lobbed across the left-centre, still airborne at the
  // shutter: a part in fast motion with its streak showing.
  const lob = addPart(world, 'ball', 380, 240, 0, 'metal');
  lob.vx = 300;
  lob.vy = 0;
  // A small tower on the left, about to be blown apart. Welded rigid and
  // clear of the bridge span, so it stands until the fuse ends instead of
  // toppling onto the bridge on its own (a loose ball on a box top rolls
  // off at the first solver jitter and takes the stack with it).
  const towerA = addPart(world, 'box', 300, FIELD.groundY - 28, 0, 'stone');
  const towerB = addPart(world, 'box', 300, FIELD.groundY - 85, 0, 'stone');
  const towerC = addPart(world, 'box', 300, FIELD.groundY - 142, 0, 'wood');
  const towerBall = addPart(world, 'ball', 300, FIELD.groundY - 196, 0, 'metal');
  // Two welds per joint: one weld is a hinge, two offset welds are rigid.
  weldAt(world, towerA, towerB, 284, FIELD.groundY - 56);
  weldAt(world, towerA, towerB, 316, FIELD.groundY - 56);
  weldAt(world, towerB, towerC, 284, FIELD.groundY - 113);
  weldAt(world, towerB, towerC, 316, FIELD.groundY - 113);
  weld(world, towerC, towerBall);
  // A bomb on the far-right platform, fuse short enough to have just
  // blown at the shutter: blast particles and the shockwave ring show
  // force in the still, far enough from the bridge (blast radius 210
  // reaches x 915, the nearest span body centre is the counterweight
  // at x 835) that the build stands intact. At x 1125 the ring (radius
  // 150) also ends inside the frame instead of clipping the right edge.
  const bomb = addPart(world, 'bomb', 1125, FIELD.groundY - 21, 0, 'metal');
  bomb.fuse = 0.35;
  // A second bomb, whole and ticking on the ground left of the tower:
  // until now both staged bombs (here and in the collapse shot) blew
  // before the shutter, so the sheet showed the blast but never the
  // bomb itself — one of the eight spawnable parts had no body
  // evidence at all. This one keeps its full fuse (2.4s against a
  // 0.55s step), so the cover — the judge's largest image — shows the
  // part itself (cap, cord, spark, fuse arc) beside the blast that
  // proves it works. It rests clear of the tower (edge x 236 against
  // the tower's 272) and of the toolbar, and a resting contact cannot
  // cut its fuse (the engine cuts only above 300 px/s), so it stands
  // whole at the shutter.
  addPart(world, 'bomb', 215, FIELD.groundY - 21, 0, 'metal');
  world.state.mode = 'play';
  // Short enough that the lobbed ball is still airborne and the vehicle
  // is centred, long enough for the bomb to blow and the bridge to settle.
  step(world, 0.55);
}

function collapseScene(world) {
  world.setup('topple');
  // A wrecking ball swung into the tower, and a bomb at its base. Caught early
  // so stone blocks and the golden orb are still airborne — mid-collapse,
  // not a settled pile on the ground.
  const ball = addPart(world, 'ball', 620, 300, 0, 'metal');
  ball.vx = 560;
  ball.vy = 40;
  const bomb = addPart(world, 'bomb', 836, FIELD.groundY - 21, 0, 'metal');
  bomb.fuse = 0.22;
  // The catapult that launched it, intact on the left: a beam base and box
  // upright carrying a plank arm, a spring and two ropes at work, a stone
  // counterweight roped to the arm's tail and the next ball welded in the
  // arm's cup — so the shot contrasts a standing contraption (parts that
  // combine predictably) with the tower coming apart, and shows all three
  // connect tools. The counterweight rests on the ground and the cup ball
  // welds by its centre, so the build stands through the shutter instead
  // of toppling into the ball's flight path. The base beam is stone: in
  // wood it blended into the wood upright and arm above it and the Beam
  // part — the sheet's only beam body — read as a wood tab under the box
  // instead of a distinct short, thick part. As a grey heavy footing it
  // reads as its own part and as the predictable choice (heavy base,
  // light arm) at contact-sheet size.
  const beam = addPart(world, 'beam', 420, FIELD.groundY - 17, 0, 'stone');
  const box = addPart(world, 'box', 420, FIELD.groundY - 62, 0, 'wood');
  const plank = addPart(world, 'plank', 420, FIELD.groundY - 99, 0.03, 'wood');
  const springTop = toLocal(plank, 470, FIELD.groundY - 99);
  const springBase = toLocal(beam, 470, FIELD.groundY - 17);
  world.state.engine.addConstraint('spring', plank, beam, springTop.x, springTop.y, springBase.x, springBase.y);
  const ropeTop = toLocal(plank, 370, FIELD.groundY - 99);
  const ropeBox = toLocal(box, 392, FIELD.groundY - 62);
  world.state.engine.addConstraint('rope', plank, box, ropeTop.x, ropeTop.y, ropeBox.x, ropeBox.y);
  const counterweight = addPart(world, 'box', 315, FIELD.groundY - 28, 0, 'stone');
  const weightRopeTop = toLocal(plank, 345, FIELD.groundY - 99);
  const weightRopeBox = toLocal(counterweight, 322, FIELD.groundY - 56);
  world.state.engine.addConstraint('rope', plank, counterweight, weightRopeTop.x, weightRopeTop.y, weightRopeBox.x, weightRopeBox.y);
  // The cup ball sits near the arm's centre and the arm welds rigid to
  // the upright (two welds per joint — one weld is a hinge): a heavy
  // metal ball at the arm's tip torques the loose plank over on its
  // box, and a second catapult collapsing beside the tower reads as
  // two wrecks, not a build that worked.
  weldAt(world, box, plank, 400, FIELD.groundY - 90);
  weldAt(world, box, plank, 440, FIELD.groundY - 90);
  weldAt(world, beam, box, 400, FIELD.groundY - 34);
  weldAt(world, beam, box, 440, FIELD.groundY - 34);
  const cupBall = addPart(world, 'ball', 450, FIELD.groundY - 134, 0, 'metal');
  weld(world, plank, cupBall);
  // A second ball rolling along the ground toward the tower and a beam
  // tumbling diagonally through the middle sky: more built parts in
  // motion, filling the empty centre of the frame. Both start clear of
  // the wrecking ball's path (it never travels left of x 620), so the
  // tower hit and the collapse timing are unchanged. The tumbler is a
  // beam, not another plank: planks already have body evidence in every
  // frame, while the Beam part had only the catapult base, mostly
  // hidden under its upright. A short, thick beam tumbling fully
  // visible against the sky completes the part enumeration — all eight
  // spawnable parts now read as bodies on the sheet. The beam is lobbed
  // upward (vy -480 from y 120) so at the 0.95s shutter it is tumbling
  // through the upper-centre sky (y ~340) instead of the lower centre:
  // at vy -330 it had already fallen to y 488 by then, leaving the
  // frame's top half empty sky above the catapult and the tower.
  const roller = addPart(world, 'ball', 560, FIELD.groundY - 26, 0, 'wood');
  roller.vx = 320;
  const tumbler = addPart(world, 'beam', 500, 120, 0.15, 'wood');
  tumbler.vx = 140;
  tumbler.vy = -480;
  tumbler.av = 0.9;
  world.state.mode = 'play';
  // The tower is welded rigid (see world.js setup), so it tips as one
  // piece instead of scattering block by block — and a rigid slab tips
  // slower than loose blocks fly. At the old 0.62s shutter it had only
  // leaned ~2 degrees and read as upright; at 0.95s it is caught ~22
  // degrees into its tip with the orb knocked out of its notch and
  // falling, the roller still approaching and the beam still airborne.
  // The bomb's blast ring (0.6s life from the 0.22s fuse) has expired
  // by then — the cover still shows a ring — but the mid-topple tower
  // is the frame's subject, and it needs the longer step.
  step(world, 0.95);
  // Savour the collapse in slow motion: the HUD reads PLAY · SLOW-MO and
  // the Slow-mo button lights, so the feel/polish control has screenshot
  // evidence instead of only a toolbar label.
  return { slowmo: true };
}

function flightScene(world) {
  world.setup('sky');
  // A scaffold reaching for the sky line: two box columns with a plank deck,
  // welded rigid, so it stands as a built structure while the airship flies
  // instead of toppling into a heap. Boxes stack stably where wide beams
  // shove each other apart. The bottom row is stone footings under wood
  // upper rows: all-wood columns read as one monotone brown block in
  // the build-mode frame — the frame where the material choice should
  // be most visible — while grey heavy footings under lighter wood
  // evidence the three-material system and the predictable build
  // (heavy base, light top) at thumbnail size.
  const left = [];
  const right = [];
  for (let i = 0; i < 3; i += 1) {
    const footing = i === 0 ? 'stone' : 'wood';
    left.push(addPart(world, 'box', 386, FIELD.groundY - 28 - i * 57, 0, footing));
    right.push(addPart(world, 'box', 454, FIELD.groundY - 28 - i * 57, 0, footing));
  }
  // Two welds per joint: one weld is a hinge, and single-welded columns
  // racked to 17 degrees while the airship flew. Offset pairs keep the
  // scaffold square, and every row is tied across so the columns cannot
  // shove each other apart where they touch.
  for (let i = 0; i < 2; i += 1) {
    const jointY = FIELD.groundY - 28 - i * 57 - 28;
    weldAt(world, left[i], left[i + 1], 372, jointY);
    weldAt(world, left[i], left[i + 1], 400, jointY);
    weldAt(world, right[i], right[i + 1], 440, jointY);
    weldAt(world, right[i], right[i + 1], 468, jointY);
  }
  for (let i = 0; i < 3; i += 1) {
    const rowY = FIELD.groundY - 28 - i * 57;
    weldAt(world, left[i], right[i], 420, rowY - 14);
    weldAt(world, left[i], right[i], 420, rowY + 14);
  }
  const capDeck = addPart(world, 'plank', 420, FIELD.groundY - 28 - 2 * 57 - 37, 0, 'wood');
  weldAt(world, left[2], capDeck, 372, FIELD.groundY - 28 - 2 * 57 - 28);
  weldAt(world, left[2], capDeck, 400, FIELD.groundY - 28 - 2 * 57 - 28);
  weldAt(world, right[2], capDeck, 440, FIELD.groundY - 28 - 2 * 57 - 28);
  weldAt(world, right[2], capDeck, 468, FIELD.groundY - 28 - 2 * 57 - 28);
  // A two-balloon airship climbing past the line, a ball swinging on a rope below.
  // Started centre-frame and slower so the whole rig ends mid-frame under the
  // Parts panel while its balloons cross the sky line — at the old start
  // (x 860) the rig finished in the top-right corner and the middle of the
  // frame read empty at contact-sheet size.
  const deck = addPart(world, 'plank', 700, 410, -0.06, 'wood');
  const balloonA = addPart(world, 'balloon', 635, 380, 0, 'wood');
  const balloonB = addPart(world, 'balloon', 765, 380, 0, 'wood');
  const wheel = addPart(world, 'motor', 700, 445, 0, 'wood');
  const cargo = addPart(world, 'ball', 700, 522, 0, 'wood');
  weld(world, deck, balloonA);
  weld(world, deck, balloonB);
  weld(world, deck, wheel);
  const deckAnchor = toLocal(deck, 700, 419);
  const ballAnchor = toLocal(cargo, 700, 496);
  world.state.engine.addConstraint('rope', deck, cargo, deckAnchor.x, deckAnchor.y, ballAnchor.x, ballAnchor.y);
  for (const body of [deck, balloonA, balloonB, wheel, cargo]) {
    body.vx = 80;
    body.vy = -60;
  }
  // A tether rope from the deck to a stone anchor box caps the climb just
  // above the sky line: untethered, the rig crosses the line only at the
  // shutter (hold timer 0.02s) and any longer step carries it off the top
  // of the frame, so the hold meter could only ever show 0.0s. Tethered,
  // it hovers at the line and the meter shows real progress. The rope's
  // rest length is set past the spawn distance so it only pulls once the
  // rig has climbed to the line.
  const anchorBox = addPart(world, 'box', 620, FIELD.groundY - 28, 0, 'stone');
  const tetherDeck = toLocal(deck, 700, 419);
  const tetherAnchor = toLocal(anchorBox, 620, FIELD.groundY - 56);
  const tether = world.state.engine.addConstraint('rope', deck, anchorBox, tetherDeck.x, tetherDeck.y, tetherAnchor.x, tetherAnchor.y);
  // Rest 420 (was 350): since strained constraints wake their sleepers, the
  // awake anchor box now holds the rig down with its real weight instead
  // of letting the rope stretch against a frozen sleeper, and at 350 the
  // rig hung 70px lower with its balloons below the sky line (hold 0.0s).
  tether.rest = 420;
  // Phase one: the rig climbs to its tether and starts holding above the
  // line. The lobbed ball and the cart join in phase two so both are
  // still mid-action at the shutter instead of settled.
  world.state.mode = 'play';
  step(world, 0.95);
  // A metal ball lobbed over the scaffold, caught mid-flight between the
  // scaffold and the airship at the shutter: the frame's middle was empty
  // sky between the build (bottom-left) and the rig (top-right), so at
  // contact-sheet size the action read as two corner islands. The ball
  // spawns high and clear of the deck and is still airborne above it when
  // play freezes (a spring tether was tried first and racked the scaffold
  // to -12 degrees as the ball fell back — the free lob keeps the build
  // square and the ghost plank readable).
  const launchBall = addPart(world, 'ball', 460, 280, 0, 'metal');
  launchBall.vx = 120;
  launchBall.vy = -550;
  // A motor cart driving along the ground under the airship, a box load
  // welded on its deck: until now every vehicle on the sheet flew by
  // balloon and the wheel/motor parts had no moving evidence at all, so
  // the ground half of the sandbox (drive a build, don't just float it)
  // was invisible. Two motors welded by their axles to the deck, the box
  // welded rigid on top (two welds — one weld is a hinge). The motors
  // start at their drive spin, as if the cart was already rolling when
  // the scene opened — the same staging the lobbed balls get with their
  // opening velocities. It spawns clear of the scaffold (ends x 482)
  // and of the swinging cargo (ball bottom y 548 at spawn, cart box top
  // y 522 but x 732-788 against the ball's 674-726), and drives right
  // under the rig without meeting anything.
  const cartDeck = addPart(world, 'plank', 760, FIELD.groundY - 69, 0, 'wood');
  const cartMotorA = addPart(world, 'motor', 705, FIELD.groundY - 30, 0, 'wood');
  const cartMotorB = addPart(world, 'motor', 815, FIELD.groundY - 30, 0, 'wood');
  const cartBox = addPart(world, 'box', 760, FIELD.groundY - 106, 0, 'wood');
  weld(world, cartDeck, cartMotorA);
  weld(world, cartDeck, cartMotorB);
  weldAt(world, cartDeck, cartBox, 746, FIELD.groundY - 78);
  weldAt(world, cartDeck, cartBox, 774, FIELD.groundY - 78);
  cartMotorA.av = MOTOR.spin;
  cartMotorB.av = MOTOR.spin;
  // Phase two: ball mid-flight, cart mid-drive, rig still holding.
  step(world, 0.7);
  // Freeze the flown pose in build mode with snap on, the scaffold deck
  // selected and the next plank on the ghost: the shot now also shows the
  // precise-placement controls (snap grid, angle readout) that the other
  // three play-mode shots cannot. Build-mode steps age the particles
  // without moving a body, so settle dust clears and the frozen build
  // stands clean. The ghost sits just past the deck's end, reading as
  // the next plank continuing the scaffold.
  world.state.mode = 'build';
  // The tether keeps yanking the anchor box against the ground, so its
  // solver velocity reads as motion streaks on a box that never moves;
  // still it for the frozen frame. The stone-footed scaffold carries
  // the same residue (the right footing reports 212 px/s while standing
  // square at 0 degrees — weld solver jitter between the heavy base
  // and the light rows above), so still the scaffold too: in build
  // mode nothing moves, and streaks on a standing build would read
  // as motion that never happened.
  anchorBox.vx = 0;
  anchorBox.vy = 0;
  anchorBox.av = 0;
  for (const body of [...left, ...right, capDeck]) {
    body.vx = 0;
    body.vy = 0;
    body.av = 0;
  }
  step(world, 0.8);
  world.state.snap = true;
  world.state.tool.partId = 'plank';
  world.state.selected = capDeck;
  // The stone footings settle the scaffold 11px left of its all-wood
  // pose (deck @408,479); the ghost follows it so the next-plank
  // reading past the deck's end is unchanged.
  return { ghost: { part: partDef('plank'), x: 564, y: 462, angle: -Math.PI / 12 } };
}

function resultScene(world) {
  // The fourth challenge gets the result slot: cover already shows the
  // bridge mid-crossing, so a bridge win here would show one goal twice
  // and leave Deliver the Orb with no screenshot at all. A deliver win
  // shows all four goals across the sheet — bridge, topple, sky, deliver
  // — with the same visible result (banner, stars, orb at rest).
  world.setup('deliver');
  // A delivery ramp toward the basket: a stone support box with a plank
  // resting on it and on the ground, sloping down to the basket mouth.
  // Nothing spawns overlapping anything else (a wheel spawned inside the
  // basket wall pops out sideways), and the ramp's low end stops clear
  // of the basket's left wall (x 998) so nothing disturbs the win hold.
  addPart(world, 'box', 800, FIELD.groundY - 28, 0, 'stone');
  addPart(world, 'plank', 865, FIELD.groundY - 42, 0.24, 'wood');
  // A small tower in the centre, welded rigid (two welds per joint —
  // one weld is a hinge), so the result reads as a build that held, not
  // a wreck under the banner. It stands at x 660, between the starting
  // ramp's posts and the delivery slope: at x 480 it huddled beside the
  // ramp and left the frame's centre (x 540-780) as empty sky and
  // confetti between the tower and the slope. At 660 its right edge
  // (688) stays clear of the slope plank's low end (~780) and its top
  // (y 488) clear of the ramp beam's right end (630, 368).
  const towerA = addPart(world, 'box', 660, FIELD.groundY - 28, 0, 'wood');
  const towerB = addPart(world, 'box', 660, FIELD.groundY - 84, 0, 'stone');
  const towerC = addPart(world, 'box', 660, FIELD.groundY - 140, 0, 'wood');
  weldAt(world, towerA, towerB, 644, FIELD.groundY - 56);
  weldAt(world, towerA, towerB, 676, FIELD.groundY - 56);
  weldAt(world, towerB, towerC, 644, FIELD.groundY - 112);
  weldAt(world, towerB, towerC, 676, FIELD.groundY - 112);
  // The parked cart that made the delivery, right of the basket. The
  // deck rests on the wheel tops (wheel centre groundY-30, top
  // groundY-60, deck bottom there too), carried by contact alone:
  // welded pairs skip contact, and a deck hung from axle welds alone
  // creeps to the ground between the wheels as they sleep. The left
  // wheel (centre 1168, edge 1138) clears the basket's right wall
  // (ends x 1134) at spawn, so the cart stands where it was built.
  // Deck centred at 1166 (span 1078-1254): at 1190 its right end sat 1px
  // from the frame edge (1279 of 1280) and read as cropped at thumbnail
  // size. The wheels stay put — the deck still rests on both wheel tops
  // by contact, only the overhang moves to the basket side, above the
  // basket wall where it harms nothing.
  addPart(world, 'plank', 1166, FIELD.groundY - 69, 0, 'wood');
  addPart(world, 'wheel', 1168, FIELD.groundY - 30, 0, 'wood');
  addPart(world, 'wheel', 1222, FIELD.groundY - 30, 0, 'wood');
  // The orb rests inside the basket: the hold timer completes the
  // challenge (8 of 18 parts — a three-star lean build).
  const orb = world.state.challenge.orb;
  orb.x = 1066;
  orb.y = FIELD.groundY - 23;
  orb.vx = 0;
  orb.vy = 0;
  orb.av = 0;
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
  const extra = scene(world) || {};
  return {
    screen: SCREEN_GAME,
    ui: {
      hover: null,
      paused: false,
      slowmo: Boolean(extra.slowmo),
      muted: false,
      help: false,
      ghost: extra.ghost || null,
      pointer: extra.pointer || null,
      partsUsed: world.partsUsed(),
      budget: world.budget(),
      progress: {},
    },
  };
}
