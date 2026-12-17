/* The giraffe: procedural anatomy, coat, rig and paced-walk gait. */
(function (global) {
  'use strict';

  const U = global.GUtil;
  const TX = global.GTextures;

  const PIVOT_Y = 2.72;
  const FETLOCK_Y = 0.253;
  const WALK_SPEED = 1.42; // m/s at 1x
  const CYCLE = 1.12; // seconds per full stride cycle at 1x
  const DUTY = 0.64; // stance fraction of the cycle
  const UP = new THREE.Vector3(0, 1, 0);
  const ZAXIS = new THREE.Vector3(0, 0, 1);
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _v3 = new THREE.Vector3();
  const _q1 = new THREE.Quaternion();
  const _m1 = new THREE.Matrix4();

  // ------------------------------------------------------------------
  // curve utilities
  // ------------------------------------------------------------------
  function makeCurve(keys) {
    const n = keys.length;
    const xs = keys.map(function (k) { return k.c[0]; });
    const ys = keys.map(function (k) { return k.c[1]; });
    const sc = U.catmull(keys, ['a', 'b']);
    function cr(arr, t) {
      const ft = U.clamp(t, 0, 1) * (n - 1);
      const i = Math.min(n - 2, Math.floor(ft));
      const lt = ft - i;
      const p0 = arr[Math.max(0, i - 1)],
        p1 = arr[i],
        p2 = arr[i + 1],
        p3 = arr[Math.min(n - 1, i + 2)];
      const t2 = lt * lt,
        t3 = t2 * lt;
      return 0.5 * (2 * p1 + (-p0 + p2) * lt + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
    }
    return {
      point: function (t, out) {
        out = out || {};
        sc(t, out);
        out.x = cr(xs, t);
        out.y = cr(ys, t);
        // tangent in XY
        const ta = Math.max(0, t - 0.002),
          tb = Math.min(1, t + 0.002);
        let tx = cr(xs, tb) - cr(xs, ta),
          ty = cr(ys, tb) - cr(ys, ta);
        const l = Math.hypot(tx, ty) || 1;
        tx /= l;
        ty /= l;
        out.tx = tx;
        out.ty = ty;
        out.nx = -ty;
        out.ny = tx;
        return out;
      }
    };
  }

  function keysFrom(list) {
    return list.map(function (k) {
      return { c: [k[0], k[1], 0], a: k[2], b: k[3], e: k[4] || 2.15 };
    });
  }

  // ------------------------------------------------------------------
  // bone helpers
  // ------------------------------------------------------------------
  function makeLatheBone(length, profile, radial, steps, zScale) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      pts.push(new THREE.Vector2(Math.max(0.004, profile(t)), t * length));
    }
    const g = new THREE.LatheGeometry(pts, radial);
    if (zScale && zScale !== 1) g.scale(1, 1, zScale);
    g.computeVertexNormals();
    return g;
  }

  function orientBone(obj, dir) {
    // Stable bone frame: local Y -> dir, local Z as close to world Z as possible.
    _v1.copy(ZAXIS).addScaledVector(dir, -dir.dot(ZAXIS));
    if (_v1.lengthSq() < 1e-6) _v1.set(1, 0, 0);
    _v1.normalize();
    _v2.crossVectors(dir, _v1).normalize(); // X = Y x Z
    _m1.makeBasis(_v2, dir, _v1);
    obj.quaternion.setFromRotationMatrix(_m1);
  }

  // ------------------------------------------------------------------
  // ear geometry (leaf with vertex colours for outer + inner surfaces)
  // ------------------------------------------------------------------
  function makeEarGeometry(len, width, thick, inner) {
    const NU = 20,
      NV = 14;
    const cols = NV + 1;
    const pos = new Float32Array((NU + 1) * cols * 3);
    const col = new Float32Array((NU + 1) * cols * 3);
    const uv = new Float32Array((NU + 1) * cols * 2);
    const idx = [];
    const cOuterBase = U.hexToRgb('#a68259'),
      cOuterTip = U.hexToRgb('#75502f'),
      cInnerBase = U.hexToRgb('#b48d66'),
      cInnerEdge = U.hexToRgb('#8b6247'),
      cInnerTip = U.hexToRgb('#4c3120');
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const w = width * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.82) * (1 - 0.18 * u);
      for (let j = 0; j <= NV; j++) {
        const v = -1 + (2 * j) / NV;
        const k = i * cols + j;
        const cup = 0.036 * Math.sin(Math.PI * u) * (1 - v * v * 0.85) - 0.035 * u * u;
        const t = (inner ? -0.35 : 1) * thick * (1 - v * v) * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.001, u))), 0.5);
        pos[k * 3] = u * len - 0.01;
        pos[k * 3 + 1] = cup + t;
        pos[k * 3 + 2] = v * w;
        uv[k * 2] = u;
        uv[k * 2 + 1] = (v + 1) / 2;
        let c;
        if (!inner) {
          c = U.mixRgb(cOuterBase, cOuterTip, U.smoothstep(0.42, 1.0, u));
          c = U.mixRgb(c, [90, 60, 36], U.smoothstep(0.78, 1, Math.abs(v)) * 0.7);
        } else {
          c = U.mixRgb(cInnerBase, cInnerEdge, U.smoothstep(0.25, 0.95, Math.abs(v)) * 0.85);
          c = U.mixRgb(c, cInnerTip, U.smoothstep(0.6, 1.0, u) * (0.45 + 0.45 * Math.abs(v)));
        }
        col[k * 3] = U.srgbToLinear(c[0] / 255);
        col[k * 3 + 1] = U.srgbToLinear(c[1] / 255);
        col[k * 3 + 2] = U.srgbToLinear(c[2] / 255);
      }
    }
    for (let i = 0; i < NU; i++) {
      for (let j = 0; j < NV; j++) {
        const a = i * cols + j,
          b = a + cols,
          c = a + 1,
          d = b + 1;
        if (inner) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Bake soft tonal occlusion into a geometry's vertex colours (multiplies the coat map).
  function addCoatAO(geo, fn) {
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const f = fn(pos.getX(i), pos.getY(i), pos.getZ(i), uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      col[i * 3] = f; col[i * 3 + 1] = f; col[i * 3 + 2] = f;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  // ==================================================================
  // BUILD
  // ==================================================================
  function buildGiraffe() {
    const root = new THREE.Group();
    root.name = 'Giraffe';
    const pivot = new THREE.Group();
    pivot.position.set(0, PIVOT_Y, 0);
    root.add(pivot);
    const rig = new THREE.Group();
    rig.position.set(0, -PIVOT_Y, 0);
    pivot.add(rig);

    // ---------------- materials ----------------
    const trunkTex = TX.makeTrunkTexture();
    const neckTex = TX.makeNeckTexture();
    const headTex = TX.makeHeadTexture();
    const upperTex = TX.makeLegTexture('upper');
    const upperHindTex = TX.makeLegTexture('upper', 431);
    const lowerTex = TX.makeLegTexture('lower');
    const jointTexA = TX.makeJointTexture(601, '#e7d0a5', 0.62);
    const jointTexB = TX.makeJointTexture(602, '#e3c99a', 0.4);

    const std = function (opts) {
      return new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.88, metalness: 0.0 }, opts));
    };
    const trunkMat = std({ map: trunkTex, roughness: 0.92, vertexColors: true });
    const neckMat = std({ map: neckTex, roughness: 0.92, vertexColors: true });
    const headMat = std({ map: headTex, roughness: 0.87 });
    const upperMat = std({ map: upperTex, roughness: 0.9 });
    const upperHindMat = std({ map: upperHindTex, roughness: 0.9 });
    const lowerMat = std({ map: lowerTex, roughness: 0.86 });
    const jointMatA = std({ map: jointTexA, roughness: 0.84 });
    const jointMatB = std({ map: jointTexB, roughness: 0.86 });
    const paleMat = std({ color: 0xe9d6b1, roughness: 0.86 });
    const tanMat = std({ color: 0xc4a57b, roughness: 0.9 });
    const lidMat = std({ color: 0x9b7650, roughness: 0.86 });
    const lashMat = std({ color: 0x2d1b11, roughness: 0.6 });
    const darkHairMat = std({ color: 0xffffff, roughness: 0.96 });
    const tailHairMat = std({ color: 0x2e1b10, roughness: 0.92 });
    const hornMat = std({ color: 0x7b5c3e, roughness: 0.88 });
    const hornBaseMat = std({ color: 0xa98862, roughness: 0.9 });
    const tuftMat = std({ color: 0x3a2314, roughness: 0.95 });
    const hoofMat = std({ color: 0x2c211b, roughness: 0.42, metalness: 0.04, envMapIntensity: 0.85 });
    const coronetMat = std({ color: 0x594433, roughness: 0.82 });
    const eyeMat = std({ color: 0x140b07, roughness: 0.06, metalness: 0.0, envMapIntensity: 1.5 });
    const eyeRimMat = std({ color: 0x4b2f20, roughness: 0.78 });
    const nostrilMat = std({ color: 0x28150f, roughness: 0.5 });
    const lipMat = std({ color: 0x3c231a, roughness: 0.65 });
    const earMat = std({ vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
    const catchMat = new THREE.MeshBasicMaterial({ color: 0xfff3de, transparent: true, opacity: 0.82, depthWrite: false });

    // micro fur grain for the coat materials
    const coatBump = TX.makeCoatBumpTexture();
    [trunkMat, neckMat, headMat, upperMat, upperHindMat, lowerMat, jointMatA, jointMatB].forEach(function (m) {
      m.bumpMap = coatBump;
      m.bumpScale = 0.017;
      m.needsUpdate = true;
    });

    function addMesh(parent, geo, mat, opts) {
      const m = new THREE.Mesh(geo, mat);
      opts = opts || {};
      m.castShadow = opts.cast !== false;
      m.receiveShadow = opts.receive !== false;
      if (opts.pos) m.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
      if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      if (opts.scale) m.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
      parent.add(m);
      return m;
    }

    // ---------------- trunk ----------------
    const TRUNK = [
      [-1.30, 2.72, 0.075, 0.08, 2.1],
      [-1.245, 2.70, 0.27, 0.245, 2.15],
      [-1.11, 2.665, 0.425, 0.385, 2.2],
      [-0.86, 2.64, 0.47, 0.43, 2.22],
      [-0.52, 2.645, 0.49, 0.418, 2.2],
      [-0.12, 2.655, 0.512, 0.402, 2.18],
      [0.28, 2.685, 0.548, 0.42, 2.18],
      [0.62, 2.745, 0.592, 0.432, 2.18],
      [0.88, 2.765, 0.572, 0.402, 2.16],
      [1.08, 2.75, 0.48, 0.335, 2.13],
      [1.22, 2.72, 0.32, 0.225, 2.08],
      [1.31, 2.69, 0.15, 0.115, 2.02],
      [1.335, 2.68, 0.045, 0.04, 1.95]
    ];
    const trunkKeys = keysFrom(TRUNK);
    const trunkGeo = U.makeSweepLoft(trunkKeys, { rings: 52, radial: 42, exponent: 2.2 });
    // gentle anatomical relief: hip bones, shoulder blades, ribcage, flank hollow and spine
    U.addSurfaceBumps(trunkGeo, [
      { u: (-0.82 + 1.30) / 2.635, v: 0.315, su: 0.032, sv: 0.045, amp: 0.04 },
      { u: (-0.82 + 1.30) / 2.635, v: 0.685, su: 0.032, sv: 0.045, amp: 0.04 },
      { u: (0.70 + 1.30) / 2.635, v: 0.29, su: 0.05, sv: 0.06, amp: 0.034 },
      { u: (0.70 + 1.30) / 2.635, v: 0.71, su: 0.05, sv: 0.06, amp: 0.034 },
      { u: (0.24 + 1.30) / 2.635, v: 0.235, su: 0.07, sv: 0.075, amp: 0.016 },
      { u: (0.24 + 1.30) / 2.635, v: 0.765, su: 0.07, sv: 0.075, amp: 0.016 },
      { u: (-0.42 + 1.30) / 2.635, v: 0.3, su: 0.038, sv: 0.05, amp: -0.02 },
      { u: (-0.42 + 1.30) / 2.635, v: 0.7, su: 0.038, sv: 0.05, amp: -0.02 },
      { u: 0.28, v: 0.5, su: 0.15, sv: 0.03, amp: -0.012 }
    ]);
    addCoatAO(trunkGeo, function (x, y, z) {
      const top = U.smoothstep(2.08, 3.32, y);
      // a little extra shading tucked beneath the barrel and at the rump/chest ends
      const under = 1 - 0.08 * (1 - U.smoothstep(0.08, 0.42, y - 2.08));
      return (0.74 + 0.27 * top) * under;
    });
    addMesh(rig, trunkGeo, trunkMat);

    // subtle shoulder and haunch muscle forms (textured, tucked mostly into the trunk)
    // (the lofted body already bulges at the shoulders and hips; these add surface richness)

    // ---------------- neck ----------------
    const NECK = [
      [0.62, 2.55, 0.50, 0.37, 2.16],
      [0.80, 3.10, 0.47, 0.365, 2.16],
      [0.985, 3.70, 0.39, 0.305, 2.13],
      [1.195, 4.27, 0.325, 0.255, 2.12],
      [1.465, 4.76, 0.272, 0.222, 2.1],
      [1.715, 5.11, 0.225, 0.19, 2.08],
      [1.878, 5.265, 0.17, 0.16, 2.05]
    ];
    const neckKeys = keysFrom(NECK);
    const neckAbs = makeCurve(neckKeys);
    const NECK_BASE = new THREE.Vector3(0.86, 2.93, 0);
    const neckGroup = new THREE.Group();
    neckGroup.position.copy(NECK_BASE);
    rig.add(neckGroup);
    const neckGeo = U.makeSweepLoft(neckKeys, { rings: 46, radial: 36, exponent: 2.14 });
    U.addSurfaceBumps(neckGeo, [
      { u: 0.3, v: 0.27, su: 0.07, sv: 0.055, amp: 0.022 },
      { u: 0.3, v: 0.73, su: 0.07, sv: 0.055, amp: 0.022 },
      { u: 0.11, v: 0.5, su: 0.1, sv: 0.04, amp: 0.015 }
    ]);
    addCoatAO(neckGeo, function (x, y, z, u, v) {
      const dorsal = Math.sin(Math.PI * v);
      const towardHead = U.smoothstep(2.6, 5.2, y);
      return 0.80 + 0.18 * dorsal + 0.05 * towardHead;
    });
    neckGeo.translate(-NECK_BASE.x, -NECK_BASE.y, -NECK_BASE.z);
    addMesh(neckGroup, neckGeo, neckMat);

    // ---------------- mane ----------------
    function addMane(parent, samples, count) {
      const cone = new THREE.ConeGeometry(0.052, 1, 5, 1);
      cone.translate(0, 0.5, 0);
      const inst = new THREE.InstancedMesh(cone, darkHairMat, count);
      inst.castShadow = true;
      inst.receiveShadow = true;
      // continuous soft base under the tufts so the crest reads as a dense mane, not separate spikes
      const baseGeo = new THREE.SphereGeometry(1, 8, 6);
      const bases = new THREE.InstancedMesh(baseGeo, darkHairMat, count);
      bases.castShadow = true;
      bases.receiveShadow = true;
      const color = new THREE.Color();
      const rng = U.mulberry32(1313);
      const dummy = new THREE.Object3D();
      const up = new THREE.Vector3();
      for (let i = 0; i < count; i++) {
        const s = samples(i, count);
        dummy.position.copy(s.pos);
        dummy.quaternion.copy(s.quat);
        dummy.scale.set(s.w, s.h, s.w * 0.52);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const v = U.rand(rng, 0.72, 1.08);
        color.setRGB(0.27 * v, 0.155 * v, 0.085 * v);
        inst.setColorAt(i, color);
        // base ellipsoid, nudged slightly up into the hair
        up.set(0, 0.022, 0).applyQuaternion(s.quat);
        dummy.position.copy(s.pos).add(up);
        dummy.scale.set(0.058 * s.w, 0.05, 0.03);
        dummy.updateMatrix();
        bases.setMatrixAt(i, dummy.matrix);
        color.setRGB(0.22 * v, 0.125 * v, 0.07 * v);
        bases.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      bases.instanceMatrix.needsUpdate = true;
      if (bases.instanceColor) bases.instanceColor.needsUpdate = true;
      parent.add(bases);
      parent.add(inst);
      return inst;
    }
    const _mp = {};
    const rngMane = U.mulberry32(555);
    // neck mane
    addMane(neckGroup, function (i, count) {
      const t = 0.29 + (i / (count - 1)) * 0.705;
      neckAbs.point(t, _mp);
      const ax = _mp.x - NECK_BASE.x,
        ay = _mp.y - NECK_BASE.y;
      const inset = 0.035;
      const px = ax + _mp.nx * (_mp.a - inset),
        py = ay + _mp.ny * (_mp.a - inset);
      const len = 2.92;
      const endFade = Math.min(1, Math.min(t - 0.29, 0.995 - t) / 0.07 + 0.35);
      const h = (0.15 + 0.075 * Math.sin(Math.PI * U.clamp((t - 0.29) / 0.7, 0, 1))) * endFade * U.rand(rngMane, 0.86, 1.1);
      // lean gently toward the tail
      const dx = _mp.nx - _mp.tx * 0.34,
        dy = _mp.ny - _mp.ty * 0.34;
      _v1.set(dx, dy, 0).normalize();
      _q1.setFromUnitVectors(UP, _v1);
      return { pos: new THREE.Vector3(px, py, 0), quat: _q1.clone(), w: 1.0 + 0.16 * rngMane(), h: h, len: len };
    }, 42);

    // extra mane tufts for irregular silhouette
    addMane(neckGroup, function (i, count) {
      const t = 0.31 + rngMane() * 0.67;
      neckAbs.point(t, _mp);
      const px = _mp.x - NECK_BASE.x + _mp.nx * (_mp.a - 0.02) + _mp.tx * U.rand(rngMane, -0.025, 0.025);
      const py = _mp.y - NECK_BASE.y + _mp.ny * (_mp.a - 0.02) + _mp.ty * U.rand(rngMane, -0.025, 0.025);
      const dx = _mp.nx - _mp.tx * U.rand(rngMane, 0.2, 0.6),
        dy = _mp.ny - _mp.ty * U.rand(rngMane, 0.2, 0.6);
      _v1.set(dx, dy, 0).normalize();
      _q1.setFromUnitVectors(UP, _v1);
      return {
        pos: new THREE.Vector3(px, py, 0),
        quat: _q1.clone(),
        w: U.rand(rngMane, 0.72, 0.95),
        h: U.rand(rngMane, 0.10, 0.17),
        len: 2.92
      };
    }, 26);

    // withers mane along the back of the shoulders
    addMane(rig, function (i, count) {
      const s = i / (count - 1);
      const x = 0.40 + s * 0.55;
      const topKeys = U.catmull(
        [{ x: 0.40, top: 3.19 },
          { x: 0.56, top: 3.265 },
          { x: 0.70, top: 3.325 },
          { x: 0.84, top: 3.345 },
          { x: 0.96, top: 3.305 }],
        ['x', 'top']
      );
      const p = topKeys(U.clamp((x - 0.40) / 0.56, 0, 1));
      const fade = Math.min(1, Math.min(s, 1 - s) / 0.16 + 0.35);
      _v1.set(-0.48, 1, 0).normalize();
      _q1.setFromUnitVectors(UP, _v1);
      return {
        pos: new THREE.Vector3(x, p.top - 0.035, 0),
        quat: _q1.clone(),
        w: U.rand(rngMane, 0.9, 1.1),
        h: (0.15 + 0.04 * Math.sin(s * Math.PI)) * fade,
        len: 0.6
      };
    }, 12);

    // ---------------- head ----------------
    const HEAD_BASE = new THREE.Vector3(1.862, 5.222, 0);
    const HEAD_PITCH = -0.235;
    const HEAD_SCALE = 1.0;
    const headGroup = new THREE.Group();
    headGroup.position.copy(HEAD_BASE).sub(NECK_BASE);
    headGroup.rotation.z = HEAD_PITCH;
    headGroup.scale.setScalar(HEAD_SCALE);
    neckGroup.add(headGroup);

    const HEAD = [
      [-0.09, 0.025, 0.105, 0.105, 2.05],
      [-0.02, 0.035, 0.16, 0.14, 2.12],
      [0.075, 0.05, 0.197, 0.17, 2.18],
      [0.19, 0.038, 0.172, 0.162, 2.18],
      [0.31, 0.016, 0.132, 0.118, 2.15],
      [0.45, 0.004, 0.108, 0.094, 2.15],
      [0.575, -0.006, 0.11, 0.102, 2.2],
      [0.68, -0.016, 0.112, 0.12, 2.3],
      [0.765, -0.03, 0.097, 0.106, 2.28],
      [0.812, -0.05, 0.044, 0.05, 2.05]
    ];
    const headGeo = U.makeSweepLoft(keysFrom(HEAD), { rings: 36, radial: 32, exponent: 2.18 });
    addMesh(headGroup, headGeo, headMat);

    const JAW = [
      [0.06, -0.095, 0.05, 0.105, 2.1],
      [0.17, -0.12, 0.068, 0.132, 2.2],
      [0.35, -0.118, 0.06, 0.1, 2.2],
      [0.52, -0.108, 0.05, 0.082, 2.2],
      [0.66, -0.094, 0.05, 0.078, 2.25],
      [0.745, -0.078, 0.035, 0.052, 2.2],
      [0.78, -0.07, 0.01, 0.02, 2.0]
    ];
    const jawGeo = U.makeSweepLoft(keysFrom(JAW), { rings: 28, radial: 24, exponent: 2.18 });
    addMesh(headGroup, jawGeo, headMat);

    // eyes: deep brown, glossy, set on the sides of the skull under sculpted lids
    const EYE_X = 0.196,
      EYE_Y = 0.088,
      EYE_Z = 0.147;
    [-1, 1].forEach(function (side) {
      // eyeball
      addMesh(headGroup, new THREE.SphereGeometry(0.038, 24, 18), eyeMat, {
        pos: [EYE_X, EYE_Y, side * (EYE_Z + 0.004)],
        scale: [1.06, 0.94, 0.66],
        cast: false,
        receive: false
      });
      // tiny glossy catchlight
      addMesh(headGroup, new THREE.SphereGeometry(0.0068, 12, 10), catchMat, {
        pos: [EYE_X + 0.009, EYE_Y + 0.014, side * (EYE_Z + 0.031)],
        scale: [1.0, 1.0, 0.5],
        cast: false,
        receive: false
      });
      // dark lash line along the upper lid
      const lash = addMesh(headGroup, new THREE.TorusGeometry(0.0415, 0.0052, 6, 26, Math.PI * 0.86), lashMat, {
        pos: [EYE_X, EYE_Y + 0.002, side * (EYE_Z + 0.023)],
        scale: [1.07, 0.98, 1.0],
        cast: false,
        receive: false
      });
      lash.rotation.z = Math.PI * 0.07;
      // soft skin fold of the upper lid
      const lid = addMesh(headGroup, new THREE.TorusGeometry(0.043, 0.0125, 8, 24, Math.PI * 0.8), lidMat, {
        pos: [EYE_X, EYE_Y + 0.009, side * (EYE_Z + 0.015)],
        scale: [1.1, 0.98, 1.0],
        cast: false,
        receive: false
      });
      lid.rotation.z = Math.PI * 0.1;
      // lower lid fold
      addMesh(headGroup, new THREE.SphereGeometry(0.026, 14, 10), lidMat, {
        pos: [EYE_X + 0.002, EYE_Y - 0.035, side * (EYE_Z + 0.008)],
        scale: [1.45, 0.5, 0.55],
        cast: false,
        receive: false
      });
      // subtle dark tear streak running toward the muzzle
      addMesh(headGroup, new THREE.SphereGeometry(0.02, 10, 8), eyeRimMat, {
        pos: [EYE_X + 0.05, EYE_Y - 0.03, side * (EYE_Z + 0.014)],
        scale: [0.8, 1.6, 0.32],
        rot: [0, 0, -0.45],
        cast: false,
        receive: false
      });

      // nostril: dark comma-shaped slit on the side of the muzzle
      addMesh(headGroup, new THREE.SphereGeometry(0.035, 16, 12), nostrilMat, {
        pos: [0.744, 0.05, side * 0.096],
        scale: [1.22, 0.5, 0.42],
        rot: [side * 0.2, side * 0.34, -0.4],
        cast: false,
        receive: false
      });
      // deep inner curl of the nostril
      addMesh(headGroup, new THREE.SphereGeometry(0.022, 12, 10), lipMat, {
        pos: [0.752, 0.043, side * 0.104],
        scale: [1.0, 0.5, 0.42],
        rot: [side * 0.2, side * 0.34, -0.5],
        cast: false,
        receive: false
      });
      // small raised fold behind the nostril
      addMesh(headGroup, new THREE.SphereGeometry(0.03, 12, 10), lidMat, {
        pos: [0.71, 0.067, side * 0.09],
        scale: [1.35, 0.52, 0.36],
        rot: [side * 0.15, side * 0.3, -0.5],
        cast: false,
        receive: false
      });

      // mouth line
      const mouthPts = [
        new THREE.Vector3(0.525, -0.082, side * 0.089),
        new THREE.Vector3(0.615, -0.097, side * 0.088),
        new THREE.Vector3(0.705, -0.096, side * 0.07),
        new THREE.Vector3(0.766, -0.076, side * 0.043),
        new THREE.Vector3(0.806, -0.06, side * 0.018)
      ];
      const mouthCurve = new THREE.CatmullRomCurve3(mouthPts);
      addMesh(headGroup, new THREE.TubeGeometry(mouthCurve, 20, 0.0065, 6, false), lipMat, {
        cast: false,
        receive: false
      });
    });

    // chin / lower lip
    addMesh(headGroup, new THREE.SphereGeometry(0.036, 18, 14), tanMat, {
      pos: [0.765, -0.086, 0],
      scale: [1.05, 0.38, 0.92],
      cast: false
    });

    // ossicones: sturdy, skin-covered, dark-tufted
    [-1, 1].forEach(function (side, idx) {
      const oss = new THREE.Group();
      oss.position.set(0.064 - idx * 0.018, 0.21, side * 0.072);
      oss.rotation.z = 0.17 + idx * 0.04;
      oss.rotation.x = -side * 0.15;
      headGroup.add(oss);
      addMesh(oss, new THREE.SphereGeometry(0.056, 16, 12), hornBaseMat, {
        pos: [0, 0.008, 0],
        scale: [1.15, 0.72, 1.12]
      });
      addMesh(oss, new THREE.CylinderGeometry(0.032, 0.046, 0.22, 14, 2), hornMat, {
        pos: [0, 0.112, 0]
      });
      // dark fuzzy knob made of overlapping soft forms
      addMesh(oss, new THREE.SphereGeometry(0.064, 16, 12), tuftMat, {
        pos: [0, 0.238, 0],
        scale: [1.05, 1.02, 1.05]
      });
      addMesh(oss, new THREE.SphereGeometry(0.048, 14, 10), tuftMat, {
        pos: [0.024, 0.272, side * 0.02],
        scale: [1.0, 0.95, 1.0]
      });
      addMesh(oss, new THREE.SphereGeometry(0.044, 14, 10), tuftMat, {
        pos: [-0.028, 0.266, -side * 0.022],
        scale: [1.0, 1.05, 1.0]
      });
      addMesh(oss, new THREE.SphereGeometry(0.038, 14, 10), tuftMat, {
        pos: [side * 0.024, 0.262, -0.03 * side],
        scale: [1.0, 0.95, 1.0]
      });
      // a few fine hair wisps breaking the silhouette
      const frng = U.mulberry32(700 + idx);
      for (let k = 0; k < 9; k++) {
        const a = frng() * Math.PI * 2,
          b = 0.2 + frng() * 1.2;
        const dir = new THREE.Vector3(Math.sin(b) * Math.cos(a), Math.cos(b) + 0.3, Math.sin(b) * Math.sin(a)).normalize();
        const fl = U.rand(frng, 0.03, 0.055);
        const fg = new THREE.ConeGeometry(0.013, fl, 5, 1);
        fg.translate(0, fl * 0.5, 0);
        const fm = addMesh(oss, fg, k % 4 === 0 ? tanMat : tuftMat, {
          pos: [dir.x * 0.052, 0.244 + dir.y * 0.05, dir.z * 0.052]
        });
        fm.quaternion.setFromUnitVectors(UP, dir);
      }
    });
    // median horn bump
    addMesh(headGroup, new THREE.SphereGeometry(0.06, 16, 12), hornBaseMat, {
      pos: [0.0, 0.185, 0],
      scale: [1.2, 0.62, 1.05]
    });
    addMesh(headGroup, new THREE.ConeGeometry(0.048, 0.072, 12, 1), hornMat, {
      pos: [0.0, 0.222, 0],
      scale: [1.0, 1.0, 0.85],
      rot: [0, 0, 0.24]
    });

    // ears
    const ears = [];
    [-1, 1].forEach(function (side) {
      const ear = new THREE.Group();
      ear.position.set(0.0, 0.148, side * 0.126);
      headGroup.add(ear);
      const outerGeo = makeEarGeometry(0.31, 0.115, 0.036, false);
      const innerGeo = makeEarGeometry(0.298, 0.1, 0.036, true);
      addMesh(ear, outerGeo, earMat);
      addMesh(ear, innerGeo, earMat, { pos: [0.008, -0.012, 0] });
      // dark hair tufts inside the ear
      const trng = U.mulberry32(900 + side);
      for (let k = 0; k < 10; k++) {
        const u = 0.14 + trng() * 0.36;
        const fl = U.rand(trng, 0.075, 0.14);
        const g = new THREE.ConeGeometry(0.011, fl, 5, 1);
        g.translate(0, fl * 0.5, 0);
        const m = addMesh(ear, g, k % 4 === 0 ? tanMat : tuftMat, {
          pos: [u * 0.29 - 0.004, -0.013, U.rand(trng, -0.03, 0.03)],
          cast: false
        });
        _v1.set(0.8 + trng() * 0.25, -0.1, (trng() - 0.5) * 0.85).normalize();
        m.quaternion.setFromUnitVectors(UP, _v1);
      }
      // orient ear: +X outward/up/back, leaf plane roughly horizontal-forward
      const dir = new THREE.Vector3(-0.12, 0.42, side * 0.9).normalize();
      const zh = new THREE.Vector3(0.86, 0.14, side * 0.25);
      zh.addScaledVector(dir, -zh.dot(dir)).normalize();
      const yh = new THREE.Vector3().crossVectors(zh, dir).normalize();
      _m1.makeBasis(dir, yh, zh);
      const baseQuat = new THREE.Quaternion().setFromRotationMatrix(_m1);
      ear.quaternion.copy(baseQuat);
      ears.push({ group: ear, baseQuat: baseQuat, side: side, seed: side > 0 ? 0.7 : 3.1 });
    });

    // ---------------- tail ----------------
    const tailCoatMat = std({ map: TX.makeJointTexture(603, '#d3b98f', 0.5), roughness: 0.92 });
    tailCoatMat.bumpMap = coatBump;
    tailCoatMat.bumpScale = 0.015;
    const tailRoot = new THREE.Group();
    tailRoot.position.set(-1.262, 2.965, 0);
    rig.add(tailRoot);
    const tailSegs = [];
    const tailRots = [-0.8, 0.3, 0.24, 0.16, 0.1];
    const tailLens = [0.24, 0.25, 0.26, 0.26, 0.25];
    let tailParent = tailRoot;
    for (let i = 0; i < 5; i++) {
      const seg = new THREE.Group();
      seg.position.y = i === 0 ? 0 : -tailLens[i - 1];
      seg.rotation.z = tailRots[i];
      tailParent.add(seg);
      const r0 = 0.05 - i * 0.005,
        r1 = 0.05 - (i + 1) * 0.005;
      const geo = new THREE.CylinderGeometry(r1, r0, tailLens[i] + 0.02, 12, 1);
      geo.translate(0, -tailLens[i] / 2, 0);
      const mat = i < 4 ? tailCoatMat : tailHairMat;
      addMesh(seg, geo, mat);
      addMesh(seg, new THREE.SphereGeometry(r0 * 1.03, 12, 10), mat, { pos: [0, 0, 0] });
      tailSegs.push(seg);
      tailParent = seg;
    }
    // tuft
    const tuft = new THREE.Group();
    tuft.position.y = -tailLens[4];
    tailParent.add(tuft);
    addMesh(tuft, new THREE.SphereGeometry(0.088, 16, 14), tailHairMat, {
      pos: [0, -0.17, 0],
      scale: [1.02, 2.25, 0.85],
      rot: [0, 0, 0.12]
    });
    const trng2 = U.mulberry32(44);
    for (let i = 0; i < 14; i++) {
      const tl = U.rand(trng2, 0.24, 0.4);
      const g = new THREE.ConeGeometry(0.04, tl, 6, 1);
      g.translate(0, -tl * 0.5, 0);
      const m = addMesh(tuft, g, tailHairMat, {
        pos: [(trng2() - 0.5) * 0.085, -0.22, (trng2() - 0.5) * 0.075]
      });
      _v1.set((trng2() - 0.5) * 0.5, -1, (trng2() - 0.5) * 0.5).normalize();
      m.quaternion.setFromUnitVectors(UP, _v1);
    }

    // ---------------- legs ----------------
    const legDefs = [
      { name: 'frontA', kind: 'front', zSign: 1, root: [0.76, 2.80, 0.34], footX: 0.79, footZ: 0.30, offset: 0.0, lift: 0.33, L1: 1.29, L2: 1.285 },
      { name: 'frontB', kind: 'front', zSign: -1, root: [0.76, 2.80, -0.34], footX: 0.79, footZ: -0.30, offset: 0.5, lift: 0.33, L1: 1.29, L2: 1.285 },
      { name: 'hindA', kind: 'hind', zSign: 1, root: [-0.86, 2.78, 0.31], footX: -0.88, footZ: 0.27, offset: -0.045, lift: 0.27, L1: 1.30, L2: 1.285 },
      { name: 'hindB', kind: 'hind', zSign: -1, root: [-0.86, 2.78, -0.31], footX: -0.88, footZ: -0.27, offset: 0.455, lift: 0.27, L1: 1.30, L2: 1.285 }
    ];

    const frontUpperProfile = U.piecewise([
      [0.0, 0.205], [0.07, 0.236], [0.22, 0.222], [0.42, 0.19], [0.62, 0.16], [0.8, 0.128], [0.93, 0.108], [1.0, 0.096]
    ]);
    const hindUpperProfile = U.piecewise([
      [0.0, 0.25], [0.07, 0.305], [0.24, 0.295], [0.42, 0.25], [0.6, 0.196], [0.78, 0.146], [0.9, 0.116], [1.0, 0.10]
    ]);
    const lowerProfile = U.piecewise([
      [0.0, 0.094], [0.05, 0.102], [0.14, 0.09], [0.32, 0.074], [0.55, 0.064], [0.78, 0.064], [0.9, 0.073], [0.97, 0.079], [1.0, 0.081]
    ]);

    const legs = legDefs.map(function (def, index) {
      const front = def.kind === 'front';
      const upperGeo = makeLatheBone(def.L1, front ? frontUpperProfile : hindUpperProfile, 22, 22, front ? 0.84 : 0.85);
      const lowerGeo = makeLatheBone(def.L2, lowerProfile, 18, 18, 0.95);
      const upper = addMesh(rig, upperGeo, front ? upperMat : upperHindMat);
      upper.frustumCulled = false;
      const lower = addMesh(rig, lowerGeo, lowerMat);
      lower.frustumCulled = false;
      // carpus / hock joint knob
      const jr = front ? 0.108 : 0.118;
      addMesh(lower, new THREE.SphereGeometry(jr, 16, 12), front ? jointMatA : jointMatB, {
        pos: [0, 0.0, 0],
        scale: [front ? 1.05 : 1.12, front ? 0.92 : 1.02, 0.94]
      });

      // hoof group placed at the fetlock
      const hoof = new THREE.Group();
      rig.add(hoof);
      // fetlock knob
      addMesh(hoof, new THREE.SphereGeometry(0.084, 16, 12), jointMatB, {
        pos: [0, -0.004, 0],
        scale: [1.02, 0.96, 0.98]
      });
      // pastern
      addMesh(hoof, new THREE.CylinderGeometry(0.081, 0.073, 0.105, 16, 1), paleMat, {
        pos: [0.004, -0.105, 0],
        rot: [0, 0, 0.05]
      });
      // coronet band
      addMesh(hoof, new THREE.TorusGeometry(0.076, 0.011, 7, 20), coronetMat, {
        pos: [0.007, -0.142, 0],
        rot: [Math.PI / 2, 0, 0],
        scale: [1.06, 1.0, 1.06],
        cast: false
      });
      // two cloven toes
      const toePts = [];
      const toeProfile = [
        [0.0, 0.074], [0.06, 0.07], [0.22, 0.064], [0.48, 0.058], [0.74, 0.053], [0.9, 0.048], [1.0, 0.038]
      ];
      // lathe expects bottom -> top
      for (let k = toeProfile.length - 1; k >= 0; k--) {
        toePts.push(new THREE.Vector2(toeProfile[k][1], -0.244 + toeProfile[k][0] * 0.168));
      }
      const toeGeo = new THREE.LatheGeometry(toePts, 14);
      toeGeo.scale(1.38, 1, 0.96);
      [-1, 1].forEach(function (s) {
        addMesh(hoof, toeGeo, hoofMat, { pos: [0.02, 0, s * 0.051] });
      });
      // sole shadow plate
      addMesh(hoof, new THREE.CylinderGeometry(0.075, 0.082, 0.022, 16), hoofMat, {
        pos: [0.018, -0.238, 0],
        scale: [1.32, 1, 1.16],
        cast: false
      });

      return {
        def: def,
        index: index,
        upper: upper,
        lower: lower,
        hoof: hoof,
        rootLocal: new THREE.Vector3(def.root[0], def.root[1], def.root[2]),
        targetLocal: new THREE.Vector3(),
        prevPhase: 0,
        x: def.footX,
        lift: 0,
        p: 0,
        planted: 0
      };
    });

    // ==================================================================
    // ANIMATION STATE + UPDATE
    // ==================================================================
    let phase = 0.0;
    let activity = 1.0; // smoothed walk-speed multiplier (0 = standing)
    let targetActivity = 1.0;

    const api = {
      root: root,
      pivot: pivot,
      rig: rig,
      neckGroup: neckGroup,
      headGroup: headGroup,
      ears: ears,
      tailRoot: tailRoot,
      tailSegs: tailSegs,
      legs: legs,
      onDust: null,
      phase: phase,
      activity: 1.0,
      walkSpeed: WALK_SPEED,
      cycle: CYCLE
    };

    api.setActivity = function (v) {
      targetActivity = U.clamp(v, 0, 2.2);
    };

    api.headWorldTarget = function (out) {
      // World position of the head, for camera targets.
      out = out || new THREE.Vector3();
      out.set(2.18, 5.05, 0);
      root.localToWorld(out);
      return out;
    };

    api.chestWorldTarget = function (out) {
      out = out || new THREE.Vector3();
      out.set(0.35, 3.0, 0);
      root.localToWorld(out);
      return out;
    };

    const targetWorld = new THREE.Vector3();
    const targetLocal = new THREE.Vector3();
    const rootP = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const pole = new THREE.Vector3();
    const perp = new THREE.Vector3();
    const jointP = new THREE.Vector3();
    const endP = new THREE.Vector3();
    const boneDir = new THREE.Vector3();

    api.update = function (dt, time) {
      dt = Math.min(dt, 0.05);
      activity = U.damp(activity, targetActivity, 2.6, dt);
      if (targetActivity <= 0.0005 && activity < 0.003) activity = 0;
      const act = activity;
      // At higher paces the gait gains cadence as well as stride length, keeping the legs within reach.
      const cadence = act * (act > 1 ? 1 + 0.58 * (act - 1) : 1);
      const cycleTime = CYCLE / Math.max(0.0001, cadence);
      phase = U.mod(phase + dt / cycleTime, 1.0);
      const halfStep = (WALK_SPEED * act * DUTY * cycleTime) / 2;
      const g = phase * Math.PI * 2;

      // ---------- body motion ----------
      const bob = 0.022 * Math.cos(2 * (g - 0.32 * Math.PI * 2)) * act - 0.009 * act;
      const roll = 0.032 * Math.sin(g - 0.44) * act;
      const yaw = 0.017 * Math.sin(g + 0.35) * act;
      const pitch = 0.009 * Math.sin(2 * (g - 0.2)) * act;
      pivot.position.y = PIVOT_Y + bob;
      pivot.rotation.set(roll + 0.004 * Math.sin(time * 0.6), yaw, pitch);
      pivot.updateMatrixWorld(true);

      // ---------- neck & head counter-motion ----------
      const breath = Math.sin(time * 1.35) * 0.006;
      const neckSide = 0.068 * Math.sin(g + 0.15) * act + 0.014 * Math.sin(time * 0.42);
      const neckFwd = -0.045 * Math.sin(g - 0.55) * act + 0.014 * Math.sin(time * 0.5 + 0.8) + breath;
      neckGroup.rotation.set(neckSide, 0.02 * Math.sin(time * 0.27 + 1.0), neckFwd);
      headGroup.rotation.z =
        HEAD_PITCH +
        0.052 * Math.sin(2 * (g - 0.35)) * act -
        neckFwd * 0.7 +
        0.016 * Math.sin(time * 0.47 + 0.3);
      headGroup.rotation.y = 0.035 * Math.sin(time * 0.3) * (1 - 0.5 * act) + 0.022 * Math.sin(g) * act;
      headGroup.rotation.x = -neckSide * 0.55 + 0.018 * Math.sin(time * 0.36 + 2.0) * (1 - 0.6 * act);

      // ---------- ears ----------
      for (let e = 0; e < ears.length; e++) {
        const ear = ears[e];
        const tw = Math.pow(Math.max(0, Math.sin(time * 0.61 + ear.seed)), 28);
        const flap =
          0.06 * Math.sin(time * 1.7 + ear.seed) +
          tw * 0.42 * Math.sin(time * 17.0 + ear.seed * 3.0) +
          0.025 * Math.sin(g * 2 + ear.seed) * act;
        const swivel = tw * 0.22 * Math.sin(time * 14.0 + 1.3 + ear.seed) + 0.04 * Math.sin(time * 0.9 + ear.seed * 2.0);
        _q1.setFromEuler(new THREE.Euler(flap, 0, ear.side * swivel));
        ear.group.quaternion.copy(ear.baseQuat).multiply(_q1);
      }

      // ---------- tail ----------
      const swishEnv = Math.pow(Math.max(0, Math.sin(time * 0.37 + 0.4)), 8);
      const swish = 0.09 * Math.sin(time * 1.45) + swishEnv * 0.32 * Math.sin(time * 6.5);
      tailRoot.rotation.x = swish + 0.055 * Math.sin(g + 0.9) * act;
      tailRoot.rotation.z = 0.05 * Math.sin(time * 0.8 + 0.3) * (1 - 0.5 * act);
      for (let i = 0; i < tailSegs.length; i++) {
        tailSegs[i].rotation.x = (i === 0 ? 0 : 0.035) * Math.sin(time * 1.45 - i * 0.55) + 0.055 * (i + 1) * (swishEnv * Math.sin(time * 6.5 - i * 0.5) + 0.3 * Math.sin(time * 1.45 - i * 0.45));
        tailSegs[i].rotation.z = tailRots[i] + 0.025 * Math.sin(g - i * 0.35 + 0.7) * act;
      }

      // ---------- legs ----------
      const dustEvents = [];
      for (let l = 0; l < legs.length; l++) {
        const leg = legs[l];
        const def = leg.def;
        const p = U.mod(phase + def.offset, 1.0);
        // detect transitions
        if (act > 0.25) {
          if (leg.prevPhase > p + 0.5) dustEvents.push({ leg: leg, type: 'touch', x: def.footX + halfStep, z: def.footZ });
          if (leg.prevPhase < DUTY && p >= DUTY) dustEvents.push({ leg: leg, type: 'lift', x: def.footX - halfStep, z: def.footZ });
        }
        leg.prevPhase = p;
        leg.p = p;

        let x, lift, swing;
        if (p < DUTY) {
          const s = p / DUTY;
          x = def.footX + halfStep * (1 - 2 * s);
          lift = 0;
          swing = 0;
          leg.planted = 1;
        } else {
          const s = (p - DUTY) / (1 - DUTY);
          // ease the swing with a little snap at both ends
          const e = s * s * (3 - 2 * s) * 0.82 + s * 0.18;
          x = def.footX + halfStep * (-1 + 2 * e);
          const liftCurve = Math.pow(Math.sin(Math.PI * s), 1.12);
          lift = def.lift * liftCurve * act;
          swing = Math.sin(Math.PI * s);
          leg.planted = 0;
        }
        leg.x = x;
        leg.lift = lift;

        // world target -> rig local (compensates for body bob & roll)
        targetWorld.set(x, FETLOCK_Y + lift, def.footZ);
        targetLocal.copy(targetWorld);
        rig.worldToLocal(targetLocal);

        // IK from shoulder/hip to fetlock
        rootP.copy(leg.rootLocal);
        dir.copy(targetLocal).sub(rootP);
        let d = dir.length();
        const maxD = def.L1 + def.L2 - 0.004;
        if (d > maxD) {
          dir.multiplyScalar(maxD / d);
          d = maxD;
          targetLocal.copy(rootP).add(dir);
        }
        dir.normalize();
        const a = (def.L1 * def.L1 - def.L2 * def.L2 + d * d) / (2 * d);
        const h = Math.sqrt(Math.max(0, def.L1 * def.L1 - a * a));
        // carpus/hock always folds toward the rear
        pole.set(-1.0, 0.0, def.zSign * 0.035);
        perp.copy(pole).addScaledVector(dir, -pole.dot(dir));
        if (perp.lengthSq() < 1e-6) perp.set(-1, 0, 0);
        perp.normalize();
        jointP.copy(rootP).addScaledVector(dir, a).addScaledVector(perp, h);
        endP.copy(rootP).addScaledVector(dir, d);

        leg.upper.position.copy(rootP);
        boneDir.copy(jointP).sub(rootP).normalize();
        orientBone(leg.upper, boneDir);
        leg.lower.position.copy(jointP);
        boneDir.copy(endP).sub(jointP).normalize();
        orientBone(leg.lower, boneDir);
        leg.hoof.position.copy(targetLocal);
        // during swing the hoof pitches toe-down slightly, as the fetlock flexes
        const pitchHoof = 0.42 * swing * act + (p < DUTY ? 0 : 0);
        leg.hoof.rotation.set(0, 0, pitchHoof);
        leg.targetLocal.copy(targetLocal);
      }

      if (api.onDust) {
        for (let i = 0; i < dustEvents.length; i++) {
          api.onDust(dustEvents[i].x, dustEvents[i].z, dustEvents[i].type, dustEvents[i].leg.def);
        }
      }
      api.phase = phase;
      api.activity = act;
    };

    api.update(0, 0);
    return api;
  }

  global.GiraffeFactory = {
    build: buildGiraffe,
    constants: { PIVOT_Y: PIVOT_Y, FETLOCK_Y: FETLOCK_Y, WALK_SPEED: WALK_SPEED, CYCLE: CYCLE, DUTY: DUTY }
  };
})(window);
