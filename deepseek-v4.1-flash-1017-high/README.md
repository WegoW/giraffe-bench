# Giraffe — Three.js

A procedurally built, walking giraffe on a savanna at golden hour. Everything is
generated in code: no models, no textures, no build step.

## Run it

Double-click `index.html` (or open it in any modern browser). That's it — no
server, no bundler, no install. `three.min.js` is vendored next to the page so it
works offline.

Works on Chrome, Safari, Firefox and Edge. WebGL is required.

## Controls

| Action | Input |
| --- | --- |
| Orbit | drag (mouse or one finger) |
| Zoom | scroll / pinch |
| Pause / resume | `space` |

If you leave it alone the camera slowly orbits by itself.

## How it is put together

**The animal**

* Body, neck, head, jaw, legs and tail are lofted tube surfaces swept along
  poly-lines (`sweepGeometry`), with super-elliptical cross sections. Each part is
  a separate rigid mesh so joints can bend cleanly.
* The four legs use analytic two-bone IK driven by a four-beat lateral-sequence
  walk cycle. The hooves follow a stance/swing footfall in root space so they stay
  planted while the body travels forward (no foot sliding). The hind legs get an
  extra hock joint, so the cannon slopes forward from the hock like a real
  giraffe.
* The torso bobs, rolls and yaws slightly; the neck counter-sways, the head bobs,
  the ears flick and the tail swishes.
* The coat pattern is a 3D Voronoi (cellular) shader evaluated in *rest-pose*
  object space. Each coat vertex carries an `aRest` attribute, so the patchwork
  is continuous across body, neck, legs and head and rides with the skin as it
  deforms. Patch size and colour change with body region: large on the barrel,
  finer on the neck and face, fading to cream on the lower legs and muzzle.

**The place**

* Golden-hour sky shader with a sun disc, warm horizon and high cirrus.
* Procedural ground texture, ~15k instanced grass tufts with wind sway and
  patchy density, acacia trees, low scrub, distant hills, haze and floating dust.
* Directional sun with soft shadows that follow the giraffe, plus sky/ground
  hemisphere light and a cool fill.

## Files

* `index.html` — the whole scene (markup, styles, and the app).
* `three.min.js` — Three.js r149 (UMD build, vendored so file:// works).

## Speed

46 min (108 token/s)
