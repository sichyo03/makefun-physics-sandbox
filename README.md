# Forgefall — Physics Sandbox

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sichyo03/makefun-physics-sandbox/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/sichyo03/makefun-physics-sandbox/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

Forgefall is a 2D physics sandbox: build contraptions from planks, beams, boxes, balls,
wheels, motor wheels, balloons and bombs — in wood, stone or metal, each with its own
weight, grip and bounce — then press play and watch your machine fly, roll, topple or
blow apart. Wheels, motors and balloons weld themselves onto whatever they overlap;
ropes, springs and welds connect any two parts. Four challenges give the sandbox goals
beyond free play: bridge a chasm and deliver the golden payload, topple a stone tower
and knock its orb to the ground, hold a build above the sky line, or roll an orb down a
ramp into its basket. Every build can be broken and improved: drag parts around, rotate
them, swap their material, undo, clear, and run the physics again — in slow motion if
you want to savour the collapse. Textured materials, dust and spark particles, screen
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
- **Q / E** or the **mouse wheel** rotates. Hold **Shift** (or the Snap toggle) for grid placement.
- **Rope / Spring / Weld** tools: click two parts to connect them.
- **Space** switches between BUILD and PLAY. **P** pauses, **T** is slow-mo, **R** resets the challenge.
- **Ctrl+Z** undoes, **Delete** removes the selected part, **M** mutes, **H** shows help, **Esc** returns to the menu.
- Materials: wood is light and grippy, stone is heavy, metal is slick and bouncy. Click a material to change the selected part.
- Bombs explode on a short fuse (and sooner if slammed). Balloons lift — and pop on hard impacts. Motors drive their wheel.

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
