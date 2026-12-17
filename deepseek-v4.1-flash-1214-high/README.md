# Giraffa camelopardalis — The Long Walk

An interactive, fully procedural Three.js study of a walking giraffe in a golden-hour savanna.

**Open `index.html` directly in a modern browser.** No server, network connection or build step is needed; everything (geometry, coat textures, environment, sky shader and UI) is generated at load time from the local files in this folder.

## Controls

| Action | Input |
| --- | --- |
| Orbit the camera | Drag / one-finger drag |
| Zoom | Scroll / pinch |
| Switch view | `Tracking`, `Profile`, `Portrait`, `Low angle` buttons or keys `1`–`4` |
| Reset current view | `R` |
| Pause / resume walking | `Space` or the round transport button |
| Change walking pace | The `Pace` slider (0.35× – 1.65×) |

## What is in the scene

- **Giraffe** — built from lofted organic surfaces and lathed bones, with a reticulated coat generated from a periodic Voronoi pattern, baked ambient occlusion, fur-grain bump, cloven hooves, leaf-shaped ears, ossicones with fuzzy tufts, a bristling dorsal mane, a spotted tail with a dark tuft and reflective eyes.
- **Paced walk** — giraffes walk with a lateral pacing gait: the front and hind legs on each side swing almost together. The gait is driven by a two-bone IK solver for every leg, with stance/support phases, swing lift, hoof pitch, body bob/roll, a counter-swaying neck and a stabilising head.
- **Savanna** — a real-time sky shader with layered clouds and a low sun, scrolling tiled ground with a detail shader, plentiful golden grass and seed heads, a dusty track, rocks, shrubs, umbrella-thorn acacias built from branches, leaf clusters and alpha-tested leaf sprays, distant mesas, circling birds, golden motes and footfall dust.
- **Interface** — a responsive editorial layout with four camera presets, keyboard shortcuts, a pace slider and pause control. Reduced-motion preferences disable camera drift and grain animation.

## Performance notes

- Draw calls: ~300; about 560k triangles including the shadow pass.
- Capped device pixel ratio (2×), 2048² soft shadow map, instanced grass, seed heads and tree foliage, and a pool of sprite-based dust puffs.
- The initial procedural build takes roughly a second; a short loading card hides it.

## Project layout

```
index.html          entry point — open this file
styles.css          interface, responsive layout, loader, film grain
vendor/three.min.js Three.js r160 (MIT), vendored for offline use
src/util.js         maths, seeded RNG, spline lofting, surface bump helper
src/textures.js     procedural canvas textures (coat, ground, dirt, dust, bark, leaves, IBL)
src/giraffe.js      giraffe model, materials and animation rig
src/world.js        sky, lighting, terrain, vegetation, dust and atmosphere
src/main.js         renderer, camera rig, input handling, UI and render loop
```

## Browser support

Tested in current Chromium browsers. Requires WebGL 2 and Pointer Events (current Chrome, Edge, Firefox and Safari). If WebGL cannot be created, a readable fallback message is shown.

## Speed
67 min (136 token/s)