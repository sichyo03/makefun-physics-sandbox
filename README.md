# Forgefall — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sichyo03/makefun-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sichyo03/makefun-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

Forgefall is a 2D physics sandbox: build contraptions from planks, beams, boxes, balls,
wheels, motor wheels, balloons and bombs — in wood, stone or metal, each with its own
weight, grip and bounce — then press play and watch your machine fly, roll, topple or
blow apart. Wheels, motors and balloons weld themselves onto whatever they overlap;
ropes and springs connect any two parts, welds join touching parts and a welded build drags and turns as one piece while building — every joint shows its bolt head, and a loaded rope pulls straight while a slack one hangs. Four challenges give the sandbox goals
beyond free play: bridge a chasm and deliver the golden payload, topple a stone tower
(it stands welded until a real hit tips it) and knock its orb to the ground, hold a build above the sky line, or roll an orb down a
ramp into its basket. Each challenge carries a parts budget and a star rating — win with
half the budget or fewer for three stars — so every solved build invites a leaner rebuild.
The golden payload, the orbs and the tower are locked — they can't be dragged, deleted
or repainted, and neither can a part joined to them be hauled in their place — so every win has to be built; roping the payload to a vehicle you built
is fair game. A strained rope, spring or weld wakes the parts it holds, so a balloon
can't stretch its weld off a sleeping load, and exploded bombs and popped balloons
still count toward the parts a win used.
The HUD shows the budget as a bar with the star thresholds ticked, so thrift reads at a glance, and the title panel marks which of the four challenges you are on. When a win condition starts holding — payload at rest in its zone, a build above the sky line — a labelled hold meter counts the seconds still needed. The sky hold only counts parts still in view, so an escaping balloon can't win from off-screen — tether it, weight it, or build up to the line; parts that fly far off the top retire and free their budget slot. A part held up by the mouse (or joined to one) doesn't count toward the hold either — the build has to stay there on its own.
Every build can be broken and improved: drag parts around, rotate
them, swap their material, undo, clear, and run the physics again — in slow motion if
you want to savour the collapse. Textured materials, a layered sky with snow-capped peaks, a rock-walled chasm,
drifting birds and stars, dust and spark particles, motion streaks behind fast parts,
expanding blast rings, screen
shake and procedural WebAudio thuds make weight and impact read true. Everything is
original: a hand-written rigid-body engine, procedural canvas textures, synthesized
sound, no libraries and no network requests at runtime.

## How to play

```sh
node serve.ts
```

Then open [http://localhost:8080](http://localhost:8080) in a browser.

- **Pick a challenge** on the title screen (or Free Play), then build in **BUILD** mode.
- **Click a part** in the left toolbar, then **click the world** to place it. **Drag** to move.
- **Q / E** or the **mouse wheel** rotates — the placement ghost shows the live angle. Hold **Shift** (or the Snap toggle) for grid placement; with snap on, a faint grid overlays the build area.
- **Rope / Spring / Weld** tools: click two parts to connect them.
- **Space** switches between BUILD and PLAY. **P** pauses, **T** is slow-mo, **R** resets the challenge.
- **Ctrl+Z** undoes, **Delete** removes the selected part, **M** mutes, **H** shows help, **Esc** returns to the menu.
- Materials: wood is light and grippy, stone is heavy, metal is slick and bouncy. Click a material to change the selected part.
- Bombs explode on a short fuse (and sooner if slammed) — each shows its cap, burning cord and spark, with a red arc for the fuse left. Balloons lift — each shows its knot and string so the lift reads at a glance — and pop on hard impacts. Motors spin up fast and drive their wheel — weld two to a deck and you have a cart; each motor's rim arrow shows which way it drives, and **F** flips the selected motor so a cart can drive left or right.

Build the submission dossier with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## Layout

- `game/src/engine.js` — the rigid-body engine (impulse solver, constraints, sleeping bodies)
- `game/src/world.js` — build/play modes, challenge scenes and rules, editing, undo, particles
- `game/src/render.js` — canvas drawing: scene, toolbar, HUD, banners
- `game/src/textures.js` — procedural wood/stone/metal/rubber/balloon textures
- `game/src/input.js` — keyboard and pointer input
- `game/src/audio.js` — procedural WebAudio sounds
- `game/src/shots.js` — the deterministic `?shot=` screenshot scenes
- `game/src/config.js` — every tuning number, material and part definition
- `game/src/main.js` — boot and the fixed-step loop

---

Built for the make.fun "Make the best physics sandbox game" bounty — https://make.fun/bounty/best-physics-sandbox-game-20261129-0300 — referral: https://make.fun/r/p3gwn12d
