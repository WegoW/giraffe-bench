# Giraffa — Savanna Study

A self-contained Three.js scene of a procedurally modelled giraffe walking across a golden-hour savanna.

## Run it

Open `index.html` directly in a modern browser. There is no server, install step, or build step. Three.js is vendored locally as `three.min.js`, and all landscape and animal geometry, textures, and animation are generated at runtime.

## Controls

- **Drag** to orbit the camera.
- **Scroll** to move closer or farther away.
- Press **Space** to pause or resume the walk.
- The giraffe simply keeps walking; every foot is planted in world space during stance, with an IK-driven leg chain and a pacing walk based on a lateral-sequence gait.

## Technical notes

- Entirely procedural: lofted body, neck, and head surfaces; finite-detail eyes, ears, ossicones, mane cards, cloven hooves, and tail.
- A tiling Voronoi coat texture with ridged, warped seams, a separate faded face texture, and a custom lower-leg shader.
- Instanced 3D grass blades with wind, alpha-cut acacia foliage, atmospheric dust, hoof puffs, and oxpeckers.
- VSM shadow map, ACES filmic tone mapping, procedural sky and environment light.
- No external assets or network requests.

## Speed

91 min (87 token/s)