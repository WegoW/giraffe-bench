# Giraffa camelopardalis — Savanna Walk

A procedural reticulated giraffe walking through a golden-hour savanna, built with Three.js.
Everything from the coat pattern and muscles to the acacias, grass and distant ridges is generated in code.

**Just double-click `index.html`.** No server, no build step and no network connection is needed;
Three.js is vendored locally in `vendor/three.min.js`.

## Controls

| Input | Action |
| --- | --- |
| Drag / one-finger drag | Orbit the camera (switches to free camera) |
| Scroll / pinch | Zoom |
| Space | Pause / resume the walk |
| `1` `2` `3` `4` | Cinematic, Profile, Portrait, Wide |
| `C` | Cycle camera views |
| `R` | Return to the cinematic view |
| `H` | Hide / show the interface |

## Notes

- The gait is a lateral-sequence pacing walk, as real giraffes use: the two legs on one side move almost together.
  Each foot is placed with a two-bone IK solver and is pinned to the world during stance, so it does not skate.
- Neck, mane and tail are deformed procedurally every frame. The walk includes weight shift, body roll, head
  stabilisation, ear flicks, tail swishes, occasional blinks and little puffs of dust as each hoof lands.
- The coat is a seamless procedural Voronoi reticulation sampled triplanar in the animal's rest space, with a
  fine procedural fur bump, so the pattern flows across the body, neck, head and legs without UV seams.
- The environment recycles in 42 m chunks, giving an endless walk. Grass, acacias and the scattered savanna props
  are deterministic per chunk. The directional shadow camera follows the giraffe.
- Optional URL parameters for deep links or testing: `?view=cinematic|profile|portrait|wide`, `?t=12.5`,
  `?paused=1`, `?ui=0`, `?exp=1.1`, `?sun=x,y,z`.

Built as a self-contained piece. All imagery is procedural and original.

## Speed
126 min (161 token/s)