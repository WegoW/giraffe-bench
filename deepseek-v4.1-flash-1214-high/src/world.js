/* Savanna world: golden-hour sky, scrolling terrain, acacias, grass, dust and atmosphere. */
(function (global) {
  'use strict';

  const U = global.GUtil;
  const TX = global.GTextures;

  const SKY_VERT = [
    'varying vec3 vDir;',
    'void main() {',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vDir = wp.xyz - cameraPosition;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  const SKY_FRAG = [
    'precision highp float;',
    'uniform vec3 sunDir;',
    'uniform vec3 topColor;',
    'uniform vec3 midColor;',
    'uniform vec3 horizonColor;',
    'uniform vec3 sunGlow;',
    'uniform vec3 sunColor;',
    'uniform vec3 cloudLit;',
    'uniform vec3 cloudShadow;',
    'uniform float time;',
    'varying vec3 vDir;',
    'float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);',
    '  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p + 11.7; a *= 0.5; }',
    '  return v;',
    '}',
    'void main() {',
    '  vec3 d = normalize(vDir);',
    '  float h = d.y;',
    '  float sd = max(dot(d, sunDir), 0.0);',
    '  float haze = exp(-max(h, 0.0) * 5.5);',
    '  vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.17, h));',
    '  col = mix(col, topColor, smoothstep(0.07, 0.62, h));',
    '  // golden glow around the sun and along the horizon',
    '  col += sunGlow * pow(sd, 3.0) * (0.16 + 0.55 * haze);',
    '  col += sunGlow * pow(sd, 12.0) * 0.48;',
    '  col += sunColor * (pow(sd, 70.0) * 0.45 + pow(sd, 700.0) * 1.15);',
    '  float disc = smoothstep(0.99945, 0.99980, sd);',
    '  col = mix(col, vec3(1.0, 0.91, 0.72), disc);',
    '  // layered clouds on a flattened dome',
    '  vec2 cuv = d.xz / (abs(h) + 0.2);',
    '  float t = time * 0.006;',
    '  vec2 w = vec2(t, t * 0.3);',
    '  float c1 = fbm(cuv * 0.8 + w + vec2(1.7, 4.2));',
    '  float c2 = fbm(cuv * 2.2 - w * 0.6 + vec2(-2.4, 1.1));',
    '  float c3 = fbm(vec2(cuv.x * 0.42 + cuv.y * 0.2, cuv.y * 1.7) + w * 0.4 + 8.0);',
    '  float dens = c1 * 0.5 + c2 * 0.26 + c3 * 0.24;',
    '  float bandMask = smoothstep(0.012, 0.11, h) * (1.0 - smoothstep(0.48, 0.92, h));',
    '  float cover = smoothstep(0.44, 0.61, dens) * bandMask;',
    '  float cirrus = smoothstep(0.47, 0.69, c3) * smoothstep(0.2, 0.44, h) * (1.0 - smoothstep(0.72, 0.95, h)) * 0.46;',
    '  cover = clamp(cover + cirrus, 0.0, 0.93);',
    '  float lit = smoothstep(0.36, 0.72, c2 * 0.7 + c1 * 0.25 + sd * 0.6 + (1.0 - h) * 0.22);',
    '  vec3 ccol = mix(cloudShadow, cloudLit, lit);',
    '  ccol = mix(ccol, mix(cloudLit, vec3(1.0, 0.80, 0.58), 0.55), pow(sd, 5.0) * 0.55);',
    '  float sunClear = 1.0 - pow(sd, 3.0) * 0.72;',
    '  col = mix(col, ccol, cover * 0.86 * sunClear);',
    '  // the sun and its aureole burn through the cloud deck',
    '  col += sunGlow * pow(sd, 9.0) * 0.46;',
    '  col += sunColor * pow(sd, 110.0) * 0.6;',
    '  float disc2 = smoothstep(0.99945, 0.99978, sd);',
    '  col = mix(col, vec3(5.0, 4.1, 2.9), disc2);',
    '  // pale luminous band above the horizon',
    '  float band = exp(-pow((h - 0.03) * 20.0, 2.0));',
    '  col = mix(col, mix(horizonColor, vec3(1.0, 0.86, 0.68), 0.3 + 0.35 * sd), band * 0.3);',
    '  col = mix(col, horizonColor * 0.86, smoothstep(0.0, -0.08, h));',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  function lin3(c) {
    return [U.srgbToLinear(c[0] / 255), U.srgbToLinear(c[1] / 255), U.srgbToLinear(c[2] / 255)];
  }

  // ------------------------------------------------------------------
  // FLORA GEOMETRY
  // ------------------------------------------------------------------
  function makeGrassTuftGeometry(seed) {
    const rng = U.mulberry32(seed);
    const positions = [];
    const colors = [];
    const uvs = [];
    const blades = 6;
    const base = U.hexToRgb('#77713d');
    const tipG = U.hexToRgb('#e2c782');
    const tipO = U.hexToRgb('#c6b06f');
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + U.rand(rng, -0.4, 0.4);
      const rootR = U.rand(rng, 0.0, 0.055);
      const bx = Math.cos(a) * rootR,
        bz = Math.sin(a) * rootR;
      const h = U.rand(rng, 0.30, 0.62);
      const lean = U.rand(rng, 0.10, 0.34);
      const lx = Math.cos(a) * lean,
        lz = Math.sin(a) * lean;
      const w0 = U.rand(rng, 0.012, 0.022);
      const segs = 5;
      const tip = rng() < 0.55 ? tipG : tipO;
      const faceA = -a + Math.PI / 2;
      const fx = Math.cos(faceA),
        fz = Math.sin(faceA);
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const cx = bx + lx * t * t + Math.sin(t * 2.4 + b) * 0.025 * t;
        const cz = bz + lz * t * t + Math.cos(t * 2.1 + b * 1.7) * 0.025 * t;
        const cy = h * (t - 0.14 * t * t * t);
        const w = w0 * (1 - t * 0.96);
        const col = U.mixRgb(base, tip, Math.pow(t, 0.85));
        const shade = 0.88 + 0.12 * b / blades;
        // two verts (left/right), normals computed; double-sided material
        positions.push(cx - fx * w, cy, cz - fz * w, cx + fx * w, cy, cz + fz * w);
        const lc = lin3(col);
        for (let k = 0; k < 2; k++) colors.push(lc[0] * shade, lc[1] * shade, lc[2] * shade);
        uvs.push(0, t, 1, t);
      }
      for (let s = 0; s < segs; s++) {
        const i = (b * (segs + 1) + s) * 2;
        positions.length; // no-op
        // indices handled below via index array built separately
      }
    }
    // Build index array
    const index = [];
    for (let b = 0; b < blades; b++) {
      for (let s = 0; s < 5; s++) {
        const i = (b * 6 + s) * 2;
        index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  function makeSeedHeadGeometry(seed) {
    // Tall golden grass stems with feathery heads (merged, vertex-coloured).
    const rng = U.mulberry32(seed);
    const positions = [], colors = [], index = [];
    const stemCol = U.hexToRgb('#8d814b'), headCol = U.hexToRgb('#d6b474'), headCol2 = U.hexToRgb('#b69762');
    let vo = 0;
    function quad(ax, ay, az, bx, by, bz, w, c) {
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const l = Math.hypot(dx, dz) || 1;
      const fx = -dz / l * w, fz = dx / l * w;
      positions.push(ax - fx, ay, az - fz, ax + fx, ay, az + fz, bx - fx * 0.5, by, bz - fz * 0.5, bx + fx * 0.5, by, bz + fz * 0.5);
      const lc = lin3(c);
      for (let k = 0; k < 4; k++) colors.push(lc[0], lc[1], lc[2]);
      index.push(vo, vo + 1, vo + 2, vo + 1, vo + 3, vo + 2);
      vo += 4;
    }
    for (let s = 0; s < 7; s++) {
      const a = rng() * 6.283, r = U.rand(rng, 0.02, 0.12);
      const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
      const h = U.rand(rng, 0.62, 1.12);
      const lean = U.rand(rng, -0.2, 0.2), leanZ = U.rand(rng, -0.16, 0.16);
      const segs = 5;
      for (let k = 0; k < segs; k++) {
        const t0 = k / segs, t1 = (k + 1) / segs;
        const x0 = bx + lean * t0 * t0, z0 = bz + leanZ * t0 * t0, y0 = h * t0;
        const x1 = bx + lean * t1 * t1, z1 = bz + leanZ * t1 * t1, y1 = h * t1;
        const c = U.mixRgb(stemCol, [180, 158, 100], t0);
        quad(x0, y0, z0, x1, y1, z1, 0.0075 * (1 - t0 * 0.4), c);
      }
      // feathery plume: several small quads drooping from the top
      for (let p = 0; p < 7; p++) {
        const u = p / 6;
        const px = bx + lean + u * 0.055 * Math.cos(a + p), pz = bz + leanZ + u * 0.055 * Math.sin(a + p * 2.0);
        const py = h * (0.9 + 0.12 * u);
        const droop = 0.045 + 0.07 * u;
        const dirx = Math.cos(a + p * 1.8), dirz = Math.sin(a + p * 1.8);
        const len = 0.055 + 0.05 * (1 - u);
        quad(px, py, pz, px + dirx * len, py + 0.035 - droop, pz + dirz * len, 0.017, U.mixRgb(headCol, headCol2, u * 0.7));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  function makeFoliagePadGeometry(seed) {
    const g = new THREE.SphereGeometry(1, 16, 10);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f =
        1.0 +
        0.15 * Math.sin(x * 6.1 + seed) +
        0.11 * Math.sin(y * 7.3 + z * 5.2 + seed * 2.0) +
        0.09 * Math.sin(z * 8.4 + x * 3.1 + seed * 0.7);
      p.setXYZ(i, x * f, y * f * 0.92, z * f);
    }
    g.computeVertexNormals();
    return g;
  }

  function makeMesaGeometry(seed) {
    const g = new THREE.SphereGeometry(1, 30, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const wob = 1 + 0.13 * Math.sin(a * 3 + seed) + 0.07 * Math.sin(a * 7 + seed * 2.3) + 0.04 * Math.sin(a * 13 + seed);
      x *= wob;
      z *= wob;
      if (y > 0.55) y = 0.55 + (y - 0.55) * 0.16;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }

  function tube(points, radius, radial, segs, mat) {
    const curve = new THREE.CatmullRomCurve3(points.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
    const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  function makeAcaciaPadGeometry(seed) {
    const g = new THREE.SphereGeometry(1, 8, 6);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const f = 1.0 + 0.16 * Math.sin(x * 5.3 + seed) + 0.11 * Math.sin(y * 6.4 + z * 4.7 + seed * 1.7) + 0.08 * Math.sin(z * 7.1 + x * 3.3);
      p.setXYZ(i, x * f, y * f, z * f);
    }
    g.computeVertexNormals();
    return g;
  }

  const ACACIA_PALETTE = ['#4e5b2f', '#59653a', '#68713e', '#777843', '#868148', '#434f2b'];

  function createAcacia(rng, height, barkMat, leafMat, leafGeo) {
    const H = height || 8.0;
    const group = new THREE.Group();
    const forkY = H * U.rand(rng, 0.43, 0.51);
    const leanX = U.rand(rng, -0.9, 0.9), leanZ = U.rand(rng, -0.8, 0.8);
    const trunkR = H * 0.031;
    const basePts = [
      [0, 0, 0],
      [leanX * 0.15 + U.rand(rng, -0.2, 0.2), forkY * 0.28, leanZ * 0.15 + U.rand(rng, -0.2, 0.2)],
      [leanX * 0.5, forkY * 0.62, leanZ * 0.5 + U.rand(rng, -0.15, 0.15)],
      [leanX, forkY, leanZ]
    ];
    group.add(tube(basePts, trunkR, 8, 12, barkMat));
    const rootFlare = new THREE.Mesh(new THREE.CylinderGeometry(trunkR * 1.05, trunkR * 1.95, H * 0.07, 8, 1), barkMat);
    rootFlare.position.y = H * 0.035;
    rootFlare.castShadow = true;
    rootFlare.receiveShadow = true;
    group.add(rootFlare);

    const canopy = new THREE.Group();
    group.add(canopy);

    const crownR = H * U.rand(rng, 0.84, 1.0);
    const fork = new THREE.Vector3(leanX, forkY, leanZ);
    const zones = [];
    const branchN = 6;
    for (let i = 0; i < branchN; i++) {
      const a = (i / branchN) * Math.PI * 2 + U.rand(rng, -0.34, 0.34);
      const r = crownR * U.rand(rng, 0.58, 0.94);
      const ex = fork.x + Math.cos(a) * r;
      const ez = fork.z + Math.sin(a) * r;
      const ey = forkY + H * U.rand(rng, 0.15, 0.255);
      const midA = a + U.rand(rng, -0.35, 0.35);
      const pts = [
        [fork.x, forkY, fork.z],
        [fork.x + Math.cos(a) * r * 0.26, forkY + H * 0.075, fork.z + Math.sin(a) * r * 0.26],
        [fork.x + Math.cos(midA) * r * 0.6, forkY + H * 0.145, fork.z + Math.sin(midA) * r * 0.6],
        [ex, ey, ez]
      ];
      canopy.add(tube(pts, trunkR * U.rand(rng, 0.34, 0.46), 6, 9, barkMat));
      zones.push({
        x: ex, y: ey + H * 0.045, z: ez,
        rx: crownR * U.rand(rng, 0.24, 0.34), rz: crownR * U.rand(rng, 0.2, 0.3),
        thick: H * 0.035, count: 22 + ((rng() * 6) | 0)
      });
      if (i % 2 === 0) {
        const a2 = a + U.rand(rng, 0.5, 1.15) * (rng() < 0.5 ? 1 : -1);
        const r2 = crownR * U.rand(rng, 0.35, 0.58);
        const sx = fork.x + Math.cos(a) * r * 0.34 + Math.cos(a2) * r2;
        const sz = fork.z + Math.sin(a) * r * 0.34 + Math.sin(a2) * r2;
        const sy = forkY + H * U.rand(rng, 0.16, 0.25);
        const bx = fork.x + Math.cos(a) * r * 0.34, bz = fork.z + Math.sin(a) * r * 0.34;
        canopy.add(tube([
          [bx, forkY + H * 0.085, bz],
          [(bx + sx) / 2, sy + H * 0.018, (bz + sz) / 2],
          [sx, sy, sz]
        ], trunkR * 0.28, 5, 6, barkMat));
        zones.push({
          x: sx, y: sy + H * 0.04, z: sz,
          rx: crownR * U.rand(rng, 0.16, 0.24), rz: crownR * U.rand(rng, 0.14, 0.22),
          thick: H * 0.03, count: 13 + ((rng() * 5) | 0)
        });
      }
    }
    // high central crown, kept slightly separated to leave glimpses of sky
    zones.push({
      x: fork.x + U.rand(rng, -0.3, 0.3), y: forkY + H * 0.285, z: fork.z + U.rand(rng, -0.3, 0.3),
      rx: crownR * 0.5, rz: crownR * 0.45, thick: H * 0.055, count: 36
    });
    zones.push({
      x: fork.x + U.rand(rng, -0.5, 0.5), y: forkY + H * 0.225, z: fork.z + U.rand(rng, -0.5, 0.5),
      rx: crownR * 0.64, rz: crownR * 0.56, thick: H * 0.04, count: 30
    });

    // count and build instanced leaf clusters
    let total = 0;
    for (let z = 0; z < zones.length; z++) total += zones[z].count;
    const padGeo = makeAcaciaPadGeometry(rng() * 12);
    const padMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
    const inst = new THREE.InstancedMesh(padGeo, padMat, total);
    inst.frustumCulled = false;
    inst.castShadow = true;
    inst.receiveShadow = false;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const ci = 0;
    let idx = 0;
    for (let z = 0; z < zones.length; z++) {
      const zn = zones[z];
      for (let k = 0; k < zn.count; k++) {
        const ang = rng() * Math.PI * 2;
        const rr = Math.pow(rng(), 0.62);
        const px = zn.x + Math.cos(ang) * rr * zn.rx;
        const pz = zn.z + Math.sin(ang) * rr * zn.rz;
        const py = zn.y + (1 - rr * rr) * zn.thick * U.rand(rng, 0.25, 1.0) - rr * rr * zn.thick * 0.22 + U.rand(rng, -0.05, 0.05) * H * 0.04;
        const baseS = H * U.rand(rng, 0.046, 0.07) * (1.0 - 0.16 * rr);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(U.rand(rng, -0.22, 0.22), rng() * Math.PI * 2, U.rand(rng, -0.18, 0.18));
        dummy.scale.set(baseS * U.rand(rng, 1.05, 1.4), baseS * U.rand(rng, 0.46, 0.66), baseS * U.rand(rng, 0.95, 1.3));
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
        // lighter, sun-warmed shades toward the top of the canopy
        const palHex = ACACIA_PALETTE[(rng() * ACACIA_PALETTE.length) | 0];
        col.set(palHex);
        const lift = 0.86 + 0.24 * U.clamp((py - forkY) / (H * 0.3), 0, 1) + U.rand(rng, -0.05, 0.07);
        col.multiplyScalar(lift);
        inst.setColorAt(idx, col);
        idx++;
      }
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    canopy.add(inst);

    // feathery leaf sprays break up the canopy silhouette (alpha-tested cards, no shadow casting)
    if (leafMat && leafGeo) {
      let cardN = 0;
      for (let z = 0; z < zones.length; z++) cardN += Math.max(4, Math.round(zones[z].count * 1.15));
      const cards = new THREE.InstancedMesh(leafGeo, leafMat, cardN);
      cards.frustumCulled = false;
      cards.castShadow = false;
      cards.receiveShadow = false;
      let ci = 0;
      for (let z = 0; z < zones.length; z++) {
        const zn = zones[z];
        const n = Math.max(4, Math.round(zn.count * 1.15));
        for (let k = 0; k < n; k++) {
          const ang = rng() * Math.PI * 2;
          const rr = Math.pow(rng(), 0.55) * 1.12;
          const px = zn.x + Math.cos(ang) * rr * zn.rx;
          const pz = zn.z + Math.sin(ang) * rr * zn.rz;
          const py = zn.y + (1 - rr * rr) * zn.thick * U.rand(rng, 0.15, 1.1) + U.rand(rng, 0.02, 0.2) * H * 0.05;
          const cs = H * U.rand(rng, 0.105, 0.155);
          dummy.position.set(px, py, pz);
          dummy.rotation.set(-Math.PI / 2 + U.rand(rng, -0.62, 0.62), rng() * Math.PI * 2, U.rand(rng, -0.45, 0.45));
          dummy.scale.set(cs * U.rand(rng, 1.0, 1.35), cs, 1);
          dummy.updateMatrix();
          cards.setMatrixAt(ci, dummy.matrix);
          col.set(ACACIA_PALETTE[(rng() * ACACIA_PALETTE.length) | 0]);
          col.multiplyScalar(1.25 + rng() * 0.28);
          cards.setColorAt(ci, col);
          ci++;
        }
      }
      cards.instanceMatrix.needsUpdate = true;
      if (cards.instanceColor) cards.instanceColor.needsUpdate = true;
      canopy.add(cards);
    }

    group.userData = { canopy: canopy, phase: rng() * 10, height: H };
    return group;
  }

  function createBush(rng) {
    const group = new THREE.Group();
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0x5f6338, roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: 0x74703f, roughness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: 0x8a7a48, roughness: 0.95 })
    ];
    const n = 4 + ((rng() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const r = U.rand(rng, 0.38, 0.82);
      const g = makeFoliagePadGeometry(rng() * 9);
      const m = new THREE.Mesh(g, mats[(rng() * mats.length) | 0]);
      const a = rng() * Math.PI * 2, rad = rng() * 0.7;
      m.position.set(Math.cos(a) * rad, r * 0.58, Math.sin(a) * rad);
      m.scale.set(r, r * U.rand(rng, 0.65, 0.95), r);
      m.rotation.y = rng() * 6;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  // ==================================================================
  // WORLD
  // ==================================================================
  function buildWorld(scene) {
    const rng = U.mulberry32(202402);
    const sunDir = new THREE.Vector3(0.30, 0.47, 0.83).normalize();

    // ---------------- fog & sky ----------------
    const fogColor = new THREE.Color(0xeac7a0);
    scene.fog = new THREE.FogExp2(fogColor, 0.0050);

    const skyUniforms = {
      sunDir: { value: sunDir.clone() },
      topColor: { value: new THREE.Color(0x2a67a8) },
      midColor: { value: new THREE.Color(0x86b4d8) },
      horizonColor: { value: new THREE.Color(0xffc488) },
      sunGlow: { value: new THREE.Color(0xff9450) },
      sunColor: { value: new THREE.Color(0xffdfae) },
      cloudLit: { value: new THREE.Color(0xffdcb6) },
      cloudShadow: { value: new THREE.Color(0x7d769e) },
      time: { value: 0 }
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -100;
    sky.scale.setScalar(400);
    scene.add(sky);

    // ---------------- lights ----------------
    const sun = new THREE.DirectionalLight(0xffcf9a, 3.85);
    sun.position.copy(sunDir).multiplyScalar(34);
    sun.target.position.set(0.3, 2.2, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -11;
    sun.shadow.camera.right = 11;
    sun.shadow.camera.top = 11;
    sun.shadow.camera.bottom = -11;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 65;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.022;
    sun.shadow.radius = 3.2;
    scene.add(sun);
    scene.add(sun.target);

    const hemi = new THREE.HemisphereLight(0xb7d1ef, 0x8d6c47, 1.08);
    scene.add(hemi);

    const fill = new THREE.DirectionalLight(0xb4c9f0, 1.12);
    fill.position.set(-10, 6, -12);
    scene.add(fill);

    const warmBounce = new THREE.DirectionalLight(0xffb070, 0.34);
    warmBounce.position.set(2, 1.2, 12);
    scene.add(warmBounce);

    // ---------------- ground ----------------
    const GROUND_TILE = 15;
    const groundTex = TX.makeGroundTexture();
    groundTex.repeat.set(80, 80);
    const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1.0, metalness: 0 });
    const groundDetail = TX.makeGroundDetailTexture();
    groundMat.onBeforeCompile = function (shader) {
      shader.uniforms.uDetail = { value: groundDetail };
      shader.fragmentShader = 'uniform sampler2D uDetail;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        [
          '#include <map_fragment>',
          'vec4 gDetail = texture2D(uDetail, vMapUv * 7.0);',
          'diffuseColor.rgb *= mix(0.80, 1.15, gDetail.r);'
        ].join('\n')
      );
    };
    groundMat.customProgramCacheKey = function () { return 'savanna-ground-detail'; };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.renderOrder = 0;
    scene.add(ground);

    // dusty track overlay
    const DIRT_TILE = 7;
    const dirtTex = TX.makeDirtTexture();
    dirtTex.repeat.set(600 / DIRT_TILE, 1);
    const dirtMat = new THREE.MeshStandardMaterial({
      map: dirtTex,
      transparent: true,
      roughness: 1.0,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(600, 5.6), dirtMat);
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.y = 0.018;
    dirt.receiveShadow = true;
    dirt.renderOrder = 1;
    scene.add(dirt);

    // ---------------- grass & seed heads ----------------
    const windUniforms = [];
    function injectWind(mat, strength) {
      mat.onBeforeCompile = function (shader) {
        shader.uniforms.uTime = { value: 0 };
        shader.uniforms.uWind = { value: strength };
        shader.vertexShader =
          'uniform float uTime;\nuniform float uWind;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            [
              '#include <begin_vertex>',
              '#ifdef USE_INSTANCING',
              '  float wPhase = instanceMatrix[3].x * 0.52 + instanceMatrix[3].z * 0.41;',
              '  float wAmt = pow(max(transformed.y, 0.0), 1.35) * uWind;',
              '  transformed.x += (sin(uTime * 1.55 + wPhase) * 0.85 + sin(uTime * 2.9 + wPhase * 1.7) * 0.28) * wAmt;',
              '  transformed.z += cos(uTime * 1.25 + wPhase * 1.3) * 0.45 * wAmt;',
              '#endif'
            ].join('\n')
          );
        windUniforms.push(shader.uniforms.uTime);
      };
      mat.customProgramCacheKey = function () {
        return 'wind' + strength;
      };
    }

    const grassGeo = makeGrassTuftGeometry(31);
    const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    injectWind(grassMat, 0.085);
    const GRASS_COUNT = 2800;
    const grass = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_COUNT);
    grass.castShadow = false;
    grass.receiveShadow = true;
    grass.frustumCulled = false;
    const grassData = [];
    const grassSpan = 58;
    for (let i = 0; i < GRASS_COUNT; i++) {
      let z;
      const side = rng() < 0.5 ? -1 : 1;
      const r = rng();
      if (r < 0.1) z = (rng() - 0.5) * 5.0; // sparse tufts in the dusty clearing
      else if (r < 0.8) z = side * (2.35 + Math.pow(rng(), 1.3) * 12.5);
      else z = side * (12 + Math.pow(rng(), 1.1) * 32);
      const x = (rng() - 0.5) * grassSpan * 2;
      const scale = U.rand(rng, 0.68, 1.46) * (Math.abs(z) > 10 ? 1.15 : 1.0);
      // tint: warm golden / olive variation
      const tint = rng();
      grassData.push({
        x: x,
        z: z,
        scale: scale,
        rot: rng() * Math.PI * 2,
        tilt: U.rand(rng, -0.1, 0.1),
        tr: 0.88 + tint * 0.22,
        tg: 0.86 + tint * 0.16,
        tb: 0.74 + (1 - tint) * 0.18
      });
    }
    grass.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GRASS_COUNT * 3), 3);
    scene.add(grass);
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    const seedGeo = makeSeedHeadGeometry(57);
    const seedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0, side: THREE.DoubleSide });
    injectWind(seedMat, 0.15);
    const SEED_COUNT = 340;
    const seedHeads = new THREE.InstancedMesh(seedGeo, seedMat, SEED_COUNT);
    seedHeads.frustumCulled = false;
    seedHeads.castShadow = false;
    seedHeads.receiveShadow = false;
    const seedData = [];
    for (let i = 0; i < SEED_COUNT; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const z = side * (3.1 + Math.pow(rng(), 1.25) * 12.5);
      const x = (rng() - 0.5) * grassSpan * 2;
      seedData.push({ x: x, z: z, scale: U.rand(rng, 0.64, 1.08), rot: rng() * Math.PI * 2, tilt: U.rand(rng, -0.12, 0.12), tr: 0.9 + rng() * 0.12, tg: 0.88 + rng() * 0.1, tb: 0.8 });
    }
    seedHeads.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(SEED_COUNT * 3), 3);
    scene.add(seedHeads);

    function updateInstanced(inst, data, dx) {
      for (let i = 0; i < data.length; i++) {
        const d = data[i];
        d.x -= dx;
        if (d.x < -grassSpan) d.x += grassSpan * 2;
        dummy.position.set(d.x, 0, d.z);
        dummy.rotation.set(d.tilt, d.rot, 0);
        dummy.scale.set(d.scale, d.scale * 1.0, d.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        inst.setColorAt(i, tmpColor.setRGB(d.tr, d.tg, d.tb));
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    }

    // ---------------- moving prop registry ----------------
    const movers = [];
    const PROP_SPAN = 150;
    function registerMover(obj, wrapSpan) {
      const span = wrapSpan || PROP_SPAN;
      movers.push({ obj: obj, span: span, phase: obj.userData.phase || rng() * 10 });
    }

    // acacias
    const barkTex = TX.makeBarkTexture();
    barkTex.repeat.set(1, 2);
    const barkMat = new THREE.MeshStandardMaterial({ map: barkTex, color: 0x8a7461, roughness: 0.96, metalness: 0 });
    const leafTex = TX.makeLeafSprayTexture();
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafTex, alphaTest: 0.32, side: THREE.DoubleSide, roughness: 0.92, metalness: 0
    });
    const leafGeo = new THREE.PlaneGeometry(1, 1);
    const treeLayout = [
      { x: -24, z: -24, h: 9.2, s: 1.06 },
      { x: 17, z: -34, h: 8.2, s: 0.96 },
      { x: -46, z: -10, h: 9.8, s: 1.05 },
      { x: 34, z: -52, h: 8.8, s: 1.1 },
      { x: 4, z: -64, h: 8.6, s: 1.0 },
      { x: -14, z: -72, h: 9.2, s: 1.08 },
      { x: -30, z: 22, h: 8.6, s: 0.98 },
      { x: 28, z: 30, h: 8.8, s: 1.04 },
      { x: -62, z: 42, h: 9.4, s: 1.1 },
      { x: 52, z: 14, h: 8.0, s: 0.94 },
      { x: 8, z: 48, h: 8.4, s: 1.0 },
      { x: -52, z: -46, h: 9.0, s: 1.06 }
    ];
    const trees = [];
    treeLayout.forEach(function (t) {
      const tree = createAcacia(rng, t.h, barkMat, leafMat, leafGeo);
      tree.position.set(t.x, 0, t.z);
      tree.scale.setScalar(t.s);
      tree.rotation.y = rng() * Math.PI * 2;
      scene.add(tree);
      registerMover(tree);
      trees.push(tree);
    });
    // one closer tree for foreground framing, kept to the side of the opening shot
    const closeTree = createAcacia(rng, 6.8, barkMat, leafMat, leafGeo);
    closeTree.position.set(-15.5, 0, 1.5);
    closeTree.scale.setScalar(0.88);
    closeTree.rotation.y = 1.2;
    scene.add(closeTree);
    registerMover(closeTree);
    trees.push(closeTree);

    // bushes
    const bushSpots = [
      [-7, -9, 1.0], [9, -13, 0.85], [-16, -3, 1.1], [18, -7, 0.9], [-23, -28, 1.3],
      [4, -40, 1.0], [-6, 11, 1.05], [12, 16, 0.95], [-30, 12, 1.15], [28, 35, 1.2],
      [-35, -42, 1.3], [38, -22, 1.0], [7, 4.8, 0.55], [-14, 9, 0.7]
    ];
    bushSpots.forEach(function (b) {
      const bush = createBush(rng);
      bush.position.set(b[0], 0, b[1]);
      bush.scale.setScalar(b[2]);
      bush.rotation.y = rng() * 6.28;
      scene.add(bush);
      registerMover(bush);
    });

    // rocks
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8b7a66, roughness: 0.96, metalness: 0 });
    const rockGeos = [];
    for (let i = 0; i < 3; i++) {
      const g = new THREE.IcosahedronGeometry(1, 1);
      const p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        const f = 0.82 + 0.2 * Math.sin(x * 5.1 + i) + 0.12 * Math.sin(y * 6.3 + z * 4.7 + i * 2.0);
        p.setXYZ(k, x * f, y * f, z * f);
      }
      g.computeVertexNormals();
      rockGeos.push(g);
    }
    for (let i = 0; i < 18; i++) {
      let z;
      do { z = (rng() - 0.5) * 44; } while (Math.abs(z) < 2.2);
      const rock = new THREE.Mesh(rockGeos[(rng() * rockGeos.length) | 0], rockMat);
      const s = U.rand(rng, 0.12, 0.48);
      rock.scale.set(s * U.rand(rng, 0.9, 1.5), s * U.rand(rng, 0.5, 0.8), s * U.rand(rng, 0.9, 1.4));
      rock.position.set((rng() - 0.5) * 100, s * 0.28, z);
      rock.rotation.set(rng() * 0.5, rng() * 6.28, rng() * 0.4);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
      registerMover(rock, 50);
    }

    // ---------------- distant hills ----------------
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x7c6a6c, roughness: 1.0, metalness: 0 });
    const hillGroup = new THREE.Group();
    const hillSpecs = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + U.rand(rng, -0.16, 0.16);
      const r = U.rand(rng, 310, 425);
      const w = U.rand(rng, 52, 108);
      const h = U.rand(rng, 9, 22) * (rng() < 0.22 ? 1.55 : 1.0);
      const d = U.rand(rng, 34, 66);
      hillSpecs.push({ a: a, r: r, w: w, h: h, d: d, seed: rng() * 10 });
    }
    hillSpecs.forEach(function (hs) {
      const m = new THREE.Mesh(makeMesaGeometry(hs.seed), hillMat);
      m.scale.set(hs.w, hs.h, hs.d);
      m.position.set(Math.cos(hs.a) * hs.r, -hs.h * 0.02, Math.sin(hs.a) * hs.r);
      m.rotation.y = -hs.a + Math.PI / 2 + U.rand(rng, -0.3, 0.3);
      hillGroup.add(m);
    });
    scene.add(hillGroup);

    // ---------------- dust particles ----------------
    const dustTex = TX.makeDustTexture();
    const dustPool = [];
    const DUST_N = 44;
    for (let i = 0; i < DUST_N; i++) {
      const mat = new THREE.SpriteMaterial({ map: dustTex, transparent: true, opacity: 0, depthWrite: false, color: 0xf0dcbe, fog: true });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 5;
      scene.add(sp);
      dustPool.push({ sprite: sp, active: false, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: 0.2, s1: 1.0, peak: 0.3, rot: 0, spin: 0, delay: 0 });
    }
    let dustCursor = 0;
    function spawnDust(x, z, kind, legDef) {
      const count = kind === 'lift' ? 3 : 2;
      for (let c = 0; c < count; c++) {
        const p = dustPool[dustCursor];
        dustCursor = (dustCursor + 1) % DUST_N;
        p.active = true;
        p.age = 0;
        p.delay = c * 0.045 + Math.random() * 0.035;
        p.life = kind === 'lift' ? 1.45 + Math.random() * 0.75 : 1.05 + Math.random() * 0.6;
        p.x = x + (Math.random() - 0.5) * 0.22 - (kind === 'lift' ? 0.12 : 0.0);
        p.y = 0.07 + Math.random() * 0.06;
        p.z = z + (Math.random() - 0.5) * 0.2;
        p.vx = (kind === 'lift' ? -0.55 : -0.15) - Math.random() * 0.3;
        p.vy = 0.24 + Math.random() * 0.32;
        p.vz = (Math.random() - 0.5) * 0.34;
        p.s0 = kind === 'lift' ? 0.2 : 0.24;
        p.s1 = (kind === 'lift' ? 1.55 : 1.12) * (0.82 + Math.random() * 0.42);
        p.peak = kind === 'lift' ? 0.52 : 0.34;
        p.spin = (Math.random() - 0.5) * 0.7;
        p.rot = Math.random() * 6.28;
        p.sprite.visible = false;
      }
    }

    // floating golden motes
    const moteCount = 160;
    const moteGeo = new THREE.BufferGeometry();
    const motePos = new Float32Array(moteCount * 3);
    const moteSeed = [];
    for (let i = 0; i < moteCount; i++) {
      moteSeed.push({ x: (rng() - 0.5) * 26, y: 0.4 + rng() * 6.5, z: (rng() - 0.5) * 20, p: rng() * 10, s: 0.3 + rng() * 0.8 });
      motePos[i * 3] = moteSeed[i].x;
      motePos[i * 3 + 1] = moteSeed[i].y;
      motePos[i * 3 + 2] = moteSeed[i].z;
    }
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const dotC = U.canvas(32, 32);
    const dctx = dotC.getContext('2d');
    const dg = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dg.addColorStop(0, 'rgba(255,244,214,1)');
    dg.addColorStop(0.35, 'rgba(255,224,170,0.55)');
    dg.addColorStop(1, 'rgba(255,210,150,0)');
    dctx.fillStyle = dg;
    dctx.fillRect(0, 0, 32, 32);
    const moteTex = new THREE.CanvasTexture(dotC);
    moteTex.colorSpace = THREE.SRGBColorSpace;
    const moteMat = new THREE.PointsMaterial({
      map: moteTex, size: 0.085, transparent: true, opacity: 0.75, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, color: 0xffdca4, fog: true
    });
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.frustumCulled = false;
    scene.add(motes);

    // ---------------- birds ----------------
    const birds = [];
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x3a2c25, side: THREE.DoubleSide, fog: true });
    function makeBird(scale) {
      const g = new THREE.Group();
      const wingGeo = new THREE.BufferGeometry();
      // wing as two triangles from shoulder to tip
      const verts = new Float32Array([
        0, 0, 0, 0.0, 0, 0.5, 0.35, 0.05, 0.0,
        0, 0, 0, 0.35, 0.05, 0.0, 0.0, 0, 0.5,
        0, 0, 0, 0.0, 0, -0.5, -0.35, 0.05, 0.0,
        0, 0, 0, -0.35, 0.05, 0.0, 0.0, 0, -0.5
      ]);
      wingGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      const bodyG = new THREE.SphereGeometry(0.12, 6, 4);
      const body = new THREE.Mesh(bodyG, birdMat);
      body.scale.set(2.2, 0.7, 0.65);
      g.add(body);
      const wl = new THREE.Mesh(wingGeo, birdMat);
      wl.scale.set(1.7, 1.2, 1.7);
      g.add(wl);
      g.scale.setScalar(scale);
      return { group: g, wings: wl };
    }
    const birdDefs = [
      { cx: -14, cz: -26, r: 22, y: 34, speed: 0.075, ph: 0.2, s: 0.9 },
      { cx: 5, cz: -38, r: 28, y: 40, speed: -0.06, ph: 2.1, s: 1.0 },
      { cx: -8, cz: -20, r: 15, y: 30, speed: 0.1, ph: 4.0, s: 0.75 },
      { cx: 12, cz: 22, r: 20, y: 36, speed: 0.07, ph: 1.2, s: 0.85 },
      { cx: -28, cz: 8, r: 24, y: 42, speed: -0.05, ph: 5.1, s: 0.8 }
    ];
    birdDefs.forEach(function (b) {
      const bird = makeBird(b.s);
      bird.group.frustumCulled = false;
      scene.add(bird.group);
      birds.push({ def: b, obj: bird });
    });

    // ==================================================================
    // UPDATE
    // ==================================================================
    let scrollAccum = 0;
    function update(dt, time, activity, speed) {
      const dx = speed * dt;
      scrollAccum += dx;
      // scrolling textures
      groundTex.offset.x = (scrollAccum / GROUND_TILE) % 1;
      dirtTex.offset.x = (scrollAccum / DIRT_TILE) % 1;
      // wind
      for (let i = 0; i < windUniforms.length; i++) windUniforms[i].value = time;
      // sky & camera-centered dome
      skyUniforms.time.value = time;
      sky.position.copy(scene.userData.cameraPos || sky.position);
      // grass & seed heads
      updateInstanced(grass, grassData, dx);
      updateInstanced(seedHeads, seedData, dx);
      // movers wrap around the origin
      for (let i = 0; i < movers.length; i++) {
        const m = movers[i];
        m.obj.position.x -= dx;
        if (m.obj.position.x < -m.span) m.obj.position.x += m.span * 2;
      }
      // trees sway
      for (let i = 0; i < trees.length; i++) {
        const tr = trees[i];
        const c = tr.userData.canopy;
        if (c) {
          const p = tr.userData.phase;
          c.rotation.z = Math.sin(time * 0.52 + p) * 0.011 + Math.sin(time * 1.13 + p * 2.0) * 0.004;
          c.rotation.x = Math.cos(time * 0.44 + p) * 0.008;
        }
      }
      // dust
      for (let i = 0; i < dustPool.length; i++) {
        const p = dustPool[i];
        if (!p.active) continue;
        if (p.delay > 0) {
          p.delay -= dt;
          continue;
        }
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          p.sprite.visible = false;
          continue;
        }
        p.sprite.visible = true;
        p.x -= dx + p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy *= Math.exp(-1.6 * dt);
        p.vx *= Math.exp(-0.9 * dt);
        p.vz *= Math.exp(-0.9 * dt);
        p.rot += p.spin * dt;
        const t = p.age / p.life;
        const size = U.lerp(p.s0, p.s1, 1 - Math.pow(1 - t, 1.8));
        const op = p.peak * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.85) * (1 - 0.35 * t);
        p.sprite.position.set(p.x, p.y, p.z);
        p.sprite.scale.set(size * 1.15, size, 1);
        p.sprite.material.opacity = op;
        p.sprite.material.rotation = p.rot;
      }
      // motes drift
      const mp = moteGeo.getAttribute('position');
      for (let i = 0; i < moteCount; i++) {
        const s = moteSeed[i];
        mp.setXYZ(
          i,
          s.x + Math.sin(time * 0.3 + s.p) * 1.1,
          s.y + Math.sin(time * 0.45 + s.p * 1.7) * 0.35,
          s.z + Math.cos(time * 0.27 + s.p) * 0.7
        );
      }
      mp.needsUpdate = true;
      motes.position.x = 0;
      // birds circle
      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        const d = b.def;
        const a = d.ph + time * d.speed;
        b.obj.group.position.set(d.cx + Math.cos(a) * d.r, d.y + Math.sin(a * 1.3) * 1.6, d.cz + Math.sin(a) * d.r);
        b.obj.group.rotation.y = -a + (d.speed > 0 ? Math.PI : 0);
        b.obj.group.rotation.z = Math.sin(time * 0.5 + d.ph) * 0.16;
        b.obj.wings.rotation.x = Math.sin(time * 5.0 + d.ph * 3) * 0.32 - 0.05;
      }
    }

    return {
      update: update,
      spawnDust: spawnDust,
      sun: sun,
      sunDir: sunDir,
      skyUniforms: skyUniforms,
      skyMaterial: skyMat,
      trees: trees,
      fogColor: fogColor
    };
  }

  global.WorldFactory = { build: buildWorld, SKY_VERT: SKY_VERT, SKY_FRAG: SKY_FRAG };
})(window);
