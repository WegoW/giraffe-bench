/* Procedural reticulated giraffe with an articulated IK walk cycle.
   All geometry and animation are generated in code — no model files needed. */
(function () {
  'use strict';
  const GT = window.GT;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ------------------------------------------------------------------
  //  Interpolation helpers
  // ------------------------------------------------------------------
  // keys: [[p, v0, v1, ...], ...] sorted by p. Cubic Hermite with finite-difference tangents.
  function sampleKeys(keys, count, pMin, pMax) {
    const n = keys.length;
    const a = pMin === undefined ? keys[0][0] : pMin;
    const b = pMax === undefined ? keys[n - 1][0] : pMax;
    const rows = [];
    const ch = keys[0].length - 1;
    for (let k = 0; k < count; k++) {
      const p = a + ((b - a) * k) / (count - 1);
      let i = 0;
      while (i < n - 2 && p > keys[i + 1][0]) i++;
      const k0 = keys[i], k1 = keys[i + 1];
      const h = k1[0] - k0[0];
      const t = clamp((p - k0[0]) / h, 0, 1);
      const t2 = t * t, t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
      const row = [p];
      for (let c = 1; c <= ch; c++) {
        const km = keys[Math.max(0, i - 1)], kp = keys[Math.min(n - 1, i + 2)];
        let m0, m1;
        if (i === 0) m0 = (k1[c] - k0[c]) / h;
        else m0 = (k1[c] - km[c]) / (k1[0] - km[0]);
        if (i + 1 === n - 1) m1 = (k1[c] - k0[c]) / h;
        else m1 = (kp[c] - k0[c]) / (kp[0] - k0[0]);
        row.push(h00 * k0[c] + h10 * h * m0 + h01 * k1[c] + h11 * h * m1);
      }
      rows.push(row);
    }
    return rows;
  }

  function keysEval(keys, p) {
    const n = keys.length;
    if (p <= keys[0][0]) return keys[0].slice(1);
    if (p >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (i < n - 2 && p > keys[i + 1][0]) i++;
    const k0 = keys[i], k1 = keys[i + 1];
    const h = k1[0] - k0[0];
    const t = (p - k0[0]) / h, t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const out = [];
    for (let c = 1; c < keys[0].length; c++) {
      const km = keys[Math.max(0, i - 1)], kp = keys[Math.min(n - 1, i + 2)];
      const m0 = i === 0 ? (k1[c] - k0[c]) / h : (k1[c] - km[c]) / (k1[0] - km[0]);
      const m1 = i + 1 === n - 1 ? (k1[c] - k0[c]) / h : (kp[c] - k0[c]) / (kp[0] - k0[0]);
      out.push(h00 * k0[c] + h10 * h * m0 + h01 * k1[c] + h11 * h * m1);
    }
    return out;
  }

  // ------------------------------------------------------------------
  //  Geometry helpers
  // ------------------------------------------------------------------
  const _m4 = new THREE.Matrix4();
  const _v = new THREE.Vector3();

  function makeSweepIndices(ringCount, radial) {
    const sideTris = (ringCount - 1) * radial * 2;
    const tris = sideTris + radial * 4; // 2 caps
    const idx = new Uint32Array(tris * 3);
    let o = 0;
    for (let i = 0; i < ringCount - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const j1 = (j + 1) % radial;
        const a = i * radial + j, b = i * radial + j1, c = (i + 1) * radial + j, d = (i + 1) * radial + j1;
        idx[o++] = a; idx[o++] = b; idx[o++] = c;
        idx[o++] = b; idx[o++] = d; idx[o++] = c;
      }
    }
    const cs = ringCount * radial, ce = cs + 1;
    for (let j = 0; j < radial; j++) {
      const j1 = (j + 1) % radial;
      idx[o++] = cs; idx[o++] = j1; idx[o++] = j;            // start cap (outward = -T)
      idx[o++] = ce; idx[o++] = (ringCount - 1) * radial + j; idx[o++] = (ringCount - 1) * radial + j1; // end cap (+T)
    }
    return idx;
  }

  function applyRest(x, y, z, out, arr, off) {
    if (out) {
      _v.set(x, y, z).applyMatrix4(out);
      arr[off] = _v.x; arr[off + 1] = _v.y; arr[off + 2] = _v.z;
    } else {
      arr[off] = x; arr[off + 1] = y; arr[off + 2] = z;
    }
  }

  /* Build a smooth swept tube.
     sections: [{c:[x,y,z], a:[x,y,z], b:[x,y,z], ra, rb, n}] with a × b pointing along the sweep.
     opts: { radial, restMatrix, coatOffset:[x,y,z], colorFn(sectionIndex, j, theta, x,y,z) } */
  function buildSweep(sections, radial, opts) {
    opts = opts || {};
    const S = sections.length;
    const nVerts = S * radial + 2;
    const pos = new Float32Array(nVerts * 3);
    const coat = new Float32Array(nVerts * 3);
    const col = new Float32Array(nVerts * 3);
    const restM = opts.restMatrix || null;
    const off = opts.coatOffset || null;
    const colorFn = opts.colorFn || null;
    for (let i = 0; i < S; i++) {
      const sec = sections[i];
      const [cx, cy, cz] = sec.c, [ax, ay, az] = sec.a, [bx, by, bz] = sec.b;
      const ra = sec.ra, rb = sec.rb, ne = sec.n || 2;
      for (let j = 0; j < radial; j++) {
        const th = (j / radial) * TAU;
        let cc = Math.cos(th), ss = Math.sin(th);
        if (ne !== 2) {
          const e = 2 / ne;
          cc = Math.sign(cc) * Math.pow(Math.abs(cc), e);
          ss = Math.sign(ss) * Math.pow(Math.abs(ss), e);
        }
        const x = cx + ax * ra * cc + bx * rb * ss;
        const y = cy + ay * ra * cc + by * rb * ss;
        const z = cz + az * ra * cc + bz * rb * ss;
        const vi = i * radial + j;
        pos[vi * 3] = x; pos[vi * 3 + 1] = y; pos[vi * 3 + 2] = z;
        if (off) {
          coat[vi * 3] = x + off[0]; coat[vi * 3 + 1] = y + off[1]; coat[vi * 3 + 2] = z + off[2];
        } else {
          applyRest(x, y, z, restM, coat, vi * 3);
        }
        if (colorFn) {
          const c = colorFn(i, j, th, x, y, z, S);
          col[vi * 3] = c[0]; col[vi * 3 + 1] = c[1]; col[vi * 3 + 2] = c[2];
        } else {
          col[vi * 3] = 1; col[vi * 3 + 1] = 1; col[vi * 3 + 2] = 1;
        }
      }
    }
    // cap centers
    const cs = S * radial, ce = cs + 1;
    for (const [ci, sec] of [[cs, sections[0]], [ce, sections[S - 1]]]) {
      const [x, y, z] = sec.c;
      pos[ci * 3] = x; pos[ci * 3 + 1] = y; pos[ci * 3 + 2] = z;
      if (off) {
        coat[ci * 3] = x + off[0]; coat[ci * 3 + 1] = y + off[1]; coat[ci * 3 + 2] = z + off[2];
      } else {
        applyRest(x, y, z, restM, coat, ci * 3);
      }
      col[ci * 3] = colorFn ? colorFn(0, 0, 0, x, y, z, S)[0] : 1;
      col[ci * 3 + 1] = colorFn ? colorFn(0, 0, 0, x, y, z, S)[1] : 1;
      col[ci * 3 + 2] = colorFn ? colorFn(0, 0, 0, x, y, z, S)[2] : 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aCoatPos', new THREE.BufferAttribute(coat, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(makeSweepIndices(S, radial), 1));
    geo.computeVertexNormals();
    geo.setAttribute('aCoatNrm', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
    return geo;
  }

  // update only positions of a dynamic sweep (aCoatPos / aCoatNrm stay at rest so pattern never swims)
  function writeSweepPositions(geo, sections, radial, opts) {
    opts = opts || {};
    const pos = geo.attributes.position.array;
    const S = sections.length;
    const radialMod = opts.radialMod || null;
    for (let i = 0; i < S; i++) {
      const sec = sections[i];
      const [cx, cy, cz] = sec.c, [ax, ay, az] = sec.a, [bx, by, bz] = sec.b;
      for (let j = 0; j < radial; j++) {
        const th = (j / radial) * TAU;
        let ra = sec.ra, rb = sec.rb;
        if (radialMod) {
          const m = radialMod(i, j, th, S);
          ra *= m; rb *= m;
        }
        const x = cx + ax * ra * Math.cos(th) + bx * rb * Math.sin(th);
        const y = cy + ay * ra * Math.cos(th) + by * rb * Math.sin(th);
        const z = cz + az * ra * Math.cos(th) + bz * rb * Math.sin(th);
        const vi = (i * radial + j) * 3;
        pos[vi] = x; pos[vi + 1] = y; pos[vi + 2] = z;
      }
    }
    const cs = S * radial, ce = cs + 1;
    const c0 = sections[0].c, c1 = sections[S - 1].c;
    pos[cs * 3] = c0[0]; pos[cs * 3 + 1] = c0[1]; pos[cs * 3 + 2] = c0[2];
    pos[ce * 3] = c1[0]; pos[ce * 3 + 1] = c1[1]; pos[ce * 3 + 2] = c1[2];
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // frames for a chain of centers mostly lying in the XY plane, bending in Z
  function planarFrames(centers) {
    const n = centers.length;
    const frames = new Array(n);
    const T = new THREE.Vector3(), B = new THREE.Vector3(), A = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p0 = centers[Math.max(0, i - 1)], p1 = centers[Math.min(n - 1, i + 1)];
      T.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
      // lateral basis B is world Z orthogonalised against T
      B.set(-T.x * T.z, -T.y * T.z, 1 - T.z * T.z);
      if (B.lengthSq() < 1e-6) B.set(0, 1, 0);
      B.normalize();
      A.crossVectors(B, T).normalize(); // dorsal / normal axis
      frames[i] = { T: T.clone(), A: A.clone(), B: B.clone() };
    }
    return frames;
  }
  function sectionsFromPlanar(centers, rAs, rBs, frames, ne) {
    return centers.map((c, i) => ({
      c, a: [frames[i].A.x, frames[i].A.y, frames[i].A.z],
      b: [frames[i].B.x, frames[i].B.y, frames[i].B.z],
      ra: rAs[i], rb: rBs[i], n: ne || 2.05
    }));
  }

  function buildEllipsoid(rx, ry, rz, mat, opts) {
    opts = opts || {};
    const geo = new THREE.SphereGeometry(1, opts.ws || 24, opts.hs || 16);
    geo.scale(rx, ry, rz);
    if (opts.rotZ) geo.rotateZ(opts.rotZ);
    if (opts.rotX) geo.rotateX(opts.rotX);
    if (opts.rotY) geo.rotateY(opts.rotY);
    if (opts.pos) geo.translate(opts.pos[0], opts.pos[1], opts.pos[2]);
    addCoatAttrs(geo, opts.restMatrix || null);
    const mesh = new THREE.Mesh(geo, mat);
    return mesh;
  }

  function addCoatAttrs(geo, restMatrix) {
    const pos = geo.attributes.position;
    const coat = new Float32Array(pos.count * 3);
    if (restMatrix) {
      for (let i = 0; i < pos.count; i++) {
        _v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(restMatrix);
        coat[i * 3] = _v.x; coat[i * 3 + 1] = _v.y; coat[i * 3 + 2] = _v.z;
      }
    } else {
      coat.set(pos.array);
    }
    geo.setAttribute('aCoatPos', new THREE.BufferAttribute(coat, 3));
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.setAttribute('aCoatNrm', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
    if (!geo.attributes.color) {
      const col = new Float32Array(pos.count * 3).fill(1);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    return geo;
  }

  // tube along a smooth Catmull-Rom curve, for mouth lines, ossicones etc.
  function sweepCurve(points, radii, radial, opts) {
    opts = opts || {};
    const curve = new THREE.CatmullRomCurve3(points.map(p => V3(p[0], p[1], p[2])), false, 'centripetal');
    const count = opts.count || Math.max(8, points.length * 4);
    const pts = [];
    for (let i = 0; i < count; i++) {
      const p = curve.getPoint(i / (count - 1));
      pts.push(p);
    }
    const centers = pts.map(p => [p.x, p.y, p.z]);
    const frames = planarFrames(centers);
    // For curves that leave the XY plane (ossicones are lateral), recompute frames using cross products
    if (opts.frames3d) {
      const prevB = new THREE.Vector3(0, 0, 1);
      for (let i = 0; i < count; i++) {
        const T = frames[i].T;
        const B = prevB.clone().addScaledVector(T, -prevB.dot(T));
        if (B.lengthSq() < 1e-6) B.set(0, 0, 1).addScaledVector(T, -T.z);
        B.normalize();
        prevB.copy(B);
        const A = new THREE.Vector3().crossVectors(B, T).normalize();
        frames[i] = { T, A, B };
      }
    }
    const sections = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const r = typeof radii === 'function' ? radii(t, i) : lerp(radii[0], radii[1], t);
      const r2 = r;
      sections.push({
        c: centers[i],
        a: [frames[i].A.x, frames[i].A.y, frames[i].A.z],
        b: [frames[i].B.x, frames[i].B.y, frames[i].B.z],
        ra: r, rb: r2, n: 2
      });
    }
    return buildSweep(sections, radial, opts);
  }

  // ------------------------------------------------------------------
  //  Coat material — triplanar sampling of the seamless coat texture in "rest" animal space
  // ------------------------------------------------------------------
  function makeCoatMaterial(tex, opts) {
    opts = opts || {};
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: opts.roughness ?? 0.86, metalness: 0.0,
      vertexColors: true, side: opts.side || THREE.FrontSide
    });
    const fade = opts.fade || null;
    const uniforms = {
      uCoatMap: { value: tex },
      uFurMap: { value: opts.furMap || null },
      uFurFreq: { value: opts.furFreq ?? 26.0 },
      uFurBump: { value: opts.furBump ?? 0.018 },
      uTriFreq: { value: opts.freq ?? 0.95 },
      uFadeAxis: { value: new THREE.Vector3().fromArray(fade ? fade.axis : [0, 1, 0]) },
      uFadeDir: { value: fade ? fade.dir : 1 },
      uFadeMin: { value: fade ? fade.min : 0 },
      uFadeMax: { value: fade ? fade.max : 1 },
      uFadeColor: { value: new THREE.Color(fade ? fade.color : '#ffffff') },
      uFadeAmount: { value: fade ? (fade.amount ?? 1) : 0 }
    };
    mat.userData.coatUniforms = uniforms;
    mat.onBeforeCompile = function (shader) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aCoatPos;\nattribute vec3 aCoatNrm;\nvarying vec3 vCoatPos;\nvarying vec3 vCoatNrm;\nvarying vec3 vCoatView;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoatPos = aCoatPos;\nvCoatNrm = aCoatNrm;\nvCoatView = (modelViewMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uCoatMap;
          uniform sampler2D uFurMap;
          uniform float uFurFreq;
          uniform float uFurBump;
          uniform float uTriFreq;
          uniform vec3 uFadeAxis;
          uniform float uFadeDir;
          uniform float uFadeMin;
          uniform float uFadeMax;
          uniform vec3 uFadeColor;
          uniform float uFadeAmount;
          varying vec3 vCoatPos;
          varying vec3 vCoatNrm;
          varying vec3 vCoatView;
          vec4 sampleCoat(vec3 p, vec3 n, float f) {
            vec3 w = pow(abs(normalize(n)), vec3(5.0));
            w /= (w.x + w.y + w.z + 1e-5);
            vec3 q = p * f;
            vec3 cx = texture2D(uCoatMap, q.zy).rgb;
            vec3 cy = texture2D(uCoatMap, q.xz).rgb;
            vec3 cz = texture2D(uCoatMap, q.xy).rgb;
            return vec4(cx * w.x + cy * w.y + cz * w.z, 1.0);
          }
          float furHeight(vec3 p, vec3 n) {
            vec3 w = pow(abs(normalize(n)), vec3(5.0));
            w /= (w.x + w.y + w.z + 1e-5);
            vec3 q = p * uFurFreq;
            return texture2D(uFurMap, q.zy).r * w.x + texture2D(uFurMap, q.xz).r * w.y + texture2D(uFurMap, q.xy).r * w.z;
          }`)
        .replace('#include <map_fragment>', `
          vec4 coatCol = sampleCoat(vCoatPos, vCoatNrm, uTriFreq);
          float coatFurTint = furHeight(vCoatPos, vCoatNrm);
          coatCol.rgb *= 0.978 + 0.044 * coatFurTint;
          float coatCoord = dot(vCoatPos, uFadeAxis);
          float coatFade = smoothstep(uFadeMin, uFadeMax, uFadeDir * coatCoord) * uFadeAmount;
          coatCol.rgb = mix(coatCol.rgb, uFadeColor, coatFade);
          diffuseColor.rgb *= coatCol.rgb;
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          {
            float furH = furHeight(vCoatPos, vCoatNrm);
            vec3 fDx = dFdx(vCoatView);
            vec3 fDy = dFdy(vCoatView);
            float fDet = dot(fDx, cross(fDy, normal));
            vec3 fR1 = cross(fDy, normal);
            vec3 fR2 = cross(normal, fDx);
            vec3 fGrad = sign(fDet) * (dFdx(furH) * fR1 + dFdy(furH) * fR2);
            normal = normalize(abs(fDet) * normal - fGrad * uFurBump);
          }
        `);
    };
    mat.extensions = { derivatives: true };
    mat.customProgramCacheKey = function () { return 'giraffe-triplanar-coat-fur-v1'; };
    return mat;
  }

  // ------------------------------------------------------------------
  //  Giraffe shape data
  // ------------------------------------------------------------------
  const GAIT = GT.GAIT = {
    cycle: 1.7,       // seconds per full stride cycle
    speed: 0.86,      // metres per second
    duty: 0.62,       // fraction of the cycle each foot spends on the ground
    offsets: { HR: 0.0, FR: 0.07, HL: 0.5, FL: 0.57 } // pacing walk with slight fore-lag
  };
  GAIT.stride = GAIT.speed * GAIT.cycle;
  GAIT.halfSweep = (GAIT.stride * GAIT.duty) / 2;

  // Torso sections: [x, centreY, halfHeight, halfWidth]
  // High withers over the forelegs, a back that slopes down to the croup,
  // a deep chest and a tucked-up flank.
  const TORSO_KEYS = [
    [-1.28, 2.38, 0.015, 0.015],
    [-1.255, 2.40, 0.105, 0.075],
    [-1.20, 2.43, 0.225, 0.18],
    [-1.10, 2.46, 0.33, 0.28],
    [-0.95, 2.48, 0.42, 0.35],
    [-0.76, 2.50, 0.475, 0.402],
    [-0.54, 2.535, 0.455, 0.42],
    [-0.26, 2.545, 0.50, 0.432],
    [0.06, 2.555, 0.54, 0.438],
    [0.34, 2.595, 0.585, 0.438],
    [0.58, 2.655, 0.635, 0.438],
    [0.78, 2.645, 0.615, 0.424],
    [0.96, 2.605, 0.535, 0.374],
    [1.095, 2.56, 0.425, 0.30],
    [1.185, 2.54, 0.265, 0.185],
    [1.235, 2.53, 0.10, 0.07],
    [1.25, 2.53, 0.01, 0.01]
  ];

  // Neck centreline: [s, x, y, halfDepth (sagittal), halfWidth (lateral)]
  // The top of the neck bends forward and tapers into the skull so the poll flows
  // into the back of the head without an exposed cap or step.
  const NECK_KEYS = [
    [0.00, 0.62, 2.72, 0.54, 0.345],
    [0.12, 0.74, 2.99, 0.475, 0.318],
    [0.28, 0.88, 3.34, 0.392, 0.272],
    [0.45, 1.03, 3.69, 0.332, 0.234],
    [0.62, 1.19, 4.03, 0.288, 0.206],
    [0.76, 1.33, 4.33, 0.258, 0.188],
    [0.86, 1.45, 4.55, 0.232, 0.175],
    [0.925, 1.54, 4.71, 0.200, 0.160],
    [0.965, 1.595, 4.83, 0.155, 0.142],
    [0.990, 1.625, 4.88, 0.095, 0.105],
    [1.00, 1.640, 4.895, 0.040, 0.050]
  ];

  // Head local profile: [hx, centreY, halfHeight, halfWidth]
  // The rear of the cranium starts low on the nape and grows forward/upward along
  // the dorsal neck line before rounding into the crown, so the poll flows out of
  // the neck instead of forming a shelf or a separate bump.
  const HEAD_KEYS = [
    [-0.190, -0.088, 0.016, 0.024],
    [-0.184, -0.078, 0.040, 0.048],
    [-0.174, -0.060, 0.068, 0.075],
    [-0.158, -0.036, 0.100, 0.105],
    [-0.134, -0.012, 0.130, 0.128],
    [-0.105, 0.012, 0.160, 0.145],
    [-0.072, 0.022, 0.182, 0.155],
    [-0.030, 0.018, 0.200, 0.156],
    [0.020, 0.012, 0.204, 0.160],
    [0.07, 0.012, 0.208, 0.158],
    [0.17, -0.002, 0.204, 0.172],
    [0.26, -0.026, 0.186, 0.160],
    [0.36, -0.052, 0.152, 0.128],
    [0.47, -0.072, 0.123, 0.102],
    [0.57, -0.088, 0.110, 0.100],
    [0.66, -0.104, 0.105, 0.103],
    [0.725, -0.118, 0.088, 0.090],
    [0.756, -0.124, 0.050, 0.060],
    [0.772, -0.126, 0.012, 0.020]
  ];

  const HEAD_ORIGIN = [1.617, 4.863, 0];
  const HEAD_ANGLE = -23 * Math.PI / 180;
  const HEAD_EMBED = 0.04; // distance the skull sits back inside the top of the neck

  // Tail: [s, x, y, radius]; s [0, 0.88] is skin, [0.88, 1.19] is the tuft
  const TAIL_KEYS = [
    [0.00, -1.05, 2.72, 0.080],
    [0.10, -1.24, 2.57, 0.070],
    [0.24, -1.39, 2.30, 0.057],
    [0.40, -1.45, 1.98, 0.046],
    [0.58, -1.445, 1.62, 0.038],
    [0.76, -1.415, 1.25, 0.032],
    [0.88, -1.385, 0.99, 0.030],
    [0.93, -1.375, 0.92, 0.050],
    [1.00, -1.345, 0.76, 0.076],
    [1.07, -1.315, 0.59, 0.062],
    [1.14, -1.29, 0.44, 0.034],
    [1.19, -1.28, 0.34, 0.007]
  ];

  const DOWN = new THREE.Vector3(0, -1, 0);

  // ------------------------------------------------------------------
  //  Giraffe class
  // ------------------------------------------------------------------
  class Giraffe {
    constructor(coatTex) {
      this.coatTex = coatTex;
      this.group = new THREE.Group();
      this.group.name = 'Giraffe';
      this.body = new THREE.Group();
      this.body.name = 'BodyRig';
      this.group.add(this.body);
      this.reach = { frontMax: 0, hindMax: 0, clamped: 0 };
      this.buildMaterials();
      this.buildTorso();
      this.buildNeck();
      this.buildMane();
      this.buildTail();
      this.buildHead();
      this.buildLegs();
      this.buildContactShadows();
      this.buildDustFx();
      this.update(0);
    }

    buildDustFx() {
      this.fx = new THREE.Group();
      this.fx.name = 'HoofDust';
      this.dustPool = [];
      const disc = GT.makeSoftDisc(64);
      for (let i = 0; i < 26; i++) {
        const mat = new THREE.SpriteMaterial({
          map: disc, color: 0xd9c19a, transparent: true, opacity: 0,
          depthWrite: false, toneMapped: true
        });
        const sprite = new THREE.Sprite(mat);
        sprite.visible = false;
        this.fx.add(sprite);
        this.dustPool.push({
          sprite, active: false, born: 0, life: 1, gravity: 0.25,
          pos: new THREE.Vector3(), vel: new THREE.Vector3(), baseScale: 0.2, growth: 0.4
        });
      }
      this.dustCursor = 0;
    }

    spawnHoofDust(x, z, t) {
      for (let k = 0; k < 3; k++) {
        const p = this.dustPool[this.dustCursor++ % this.dustPool.length];
        p.active = true;
        p.born = t;
        p.life = 0.65 + Math.random() * 0.45;
        p.gravity = 0.12 + Math.random() * 0.18;
        p.pos.set(x + (Math.random() - 0.5) * 0.34, 0.045 + Math.random() * 0.08, z + (Math.random() - 0.5) * 0.28);
        p.vel.set((Math.random() - 0.5) * 0.48, 0.18 + Math.random() * 0.4, (Math.random() - 0.5) * 0.48);
        p.baseScale = 0.14 + Math.random() * 0.13;
        p.growth = 0.22 + Math.random() * 0.3;
        p.sprite.position.copy(p.pos);
        p.sprite.scale.setScalar(p.baseScale);
        p.sprite.material.opacity = 0;
        p.sprite.visible = true;
      }
    }

    updateDust(t) {
      for (const p of this.dustPool) {
        if (!p.active) continue;
        const age = t - p.born;
        if (age < 0 || age > p.life) {
          p.active = false;
          p.sprite.visible = false;
          continue;
        }
        const u = age / p.life;
        const fadeIn = smoothstep(0.0, 0.12, u);
        p.sprite.position.set(
          p.pos.x + p.vel.x * age,
          p.pos.y + p.vel.y * age - p.gravity * age * age,
          p.pos.z + p.vel.z * age
        );
        p.sprite.scale.setScalar(p.baseScale * (1 + u * 2.2));
        p.sprite.material.opacity = 0.22 * fadeIn * (1 - u) * (1 - u);
      }
    }

    buildContactShadows() {
      const tex = GT.makeSoftDisc(64);
      const geo = new THREE.PlaneGeometry(0.52, 0.78);
      geo.rotateX(-Math.PI / 2);
      this.contactShadows = [];
      for (let i = 0; i < 4; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: tex, color: 0x1a120b, transparent: true, opacity: 0.24,
          depthWrite: false, toneMapped: true
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 2;
        mesh.position.y = 0.004;
        this.group.add(mesh);
        this.contactShadows.push(mesh);
      }
    }

    buildMaterials() {
      const retic = this.coatTex.retic, fine = this.coatTex.fine, fur = this.coatTex.fur;
      this.matBody = makeCoatMaterial(retic, { freq: 1.12, roughness: 0.92, furMap: fur, furFreq: 48, furBump: 0.0023 });
      this.matLegUpper = makeCoatMaterial(retic, { freq: 1.12, roughness: 0.92, furMap: fur, furFreq: 52, furBump: 0.0020 });
      this.matLegLower = makeCoatMaterial(fine, {
        freq: 1.82, roughness: 0.91, furMap: fur, furFreq: 60, furBump: 0.0017,
        fade: { axis: [0, 1, 0], dir: -1, min: -1.22, max: -0.36, color: '#c5b08f', amount: 0.92 }
      });
      this.matPastern = makeCoatMaterial(fine, {
        freq: 1.95, roughness: 0.91, furMap: fur, furFreq: 62, furBump: 0.0015,
        fade: { axis: [0, 1, 0], dir: -1, min: -0.66, max: -0.22, color: '#cdb998', amount: 1.0 }
      });
      this.matHead = makeCoatMaterial(fine, {
        freq: 1.52, roughness: 0.86, furMap: fur, furFreq: 58, furBump: 0.0015,
        fade: { axis: [1, 0, 0], dir: 1, min: 2.003, max: 2.243, color: '#bea17e', amount: 0.86 }
      });
      this.matEarOuter = makeCoatMaterial(fine, { freq: 2.0, roughness: 0.86, side: THREE.DoubleSide, furMap: fur, furFreq: 64, furBump: 0.0010 });
      this.matEarInner = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, vertexColors: true, side: THREE.DoubleSide });
      this.matTailSkin = this.matBody;

      this.matMane = new THREE.MeshStandardMaterial({ color: 0x4f2d1a, roughness: 0.96, vertexColors: true, side: THREE.DoubleSide });
      this.matTuft = new THREE.MeshStandardMaterial({ color: 0x2f1c12, roughness: 1.0, vertexColors: true, side: THREE.DoubleSide });
      this.matFuzz = new THREE.MeshStandardMaterial({ color: 0x2b1a11, roughness: 1.0, flatShading: true });
      this.matHoof = new THREE.MeshStandardMaterial({ color: 0x2b231d, roughness: 0.62, metalness: 0.0 });
      this.matCoronet = new THREE.MeshStandardMaterial({ color: 0x6a5645, roughness: 0.86 });
      this.matNose = new THREE.MeshStandardMaterial({ color: 0x1f1612, roughness: 0.45 });
      this.matMouth = new THREE.MeshStandardMaterial({ color: 0x2c1a15, roughness: 0.8 });
      this.matEye = new THREE.MeshPhysicalMaterial({
        color: 0x150c07, roughness: 0.12, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.1
      });
      this.matIris = new THREE.MeshPhysicalMaterial({
        color: 0x35200f, roughness: 0.22, metalness: 0.0, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 0.8
      });
      this.matPupil = new THREE.MeshPhysicalMaterial({
        color: 0x050302, roughness: 0.08, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 1.2
      });
      this.matEyeRim = new THREE.MeshStandardMaterial({ color: 0x281810, roughness: 0.82 });
      this.matLid = new THREE.MeshStandardMaterial({ color: 0x54402f, roughness: 0.88 });
      this.matGlint = new THREE.MeshBasicMaterial({ color: 0xfff3df, transparent: true, opacity: 0.7, toneMapped: false, depthWrite: false });

      // head rest matrix
      const c = Math.cos(HEAD_ANGLE), s = Math.sin(HEAD_ANGLE);
      this.F = V3(c, s, 0); this.U = V3(-s, c, 0); this.Z = V3(0, 0, 1);
      this.M_rest = new THREE.Matrix4().makeBasis(this.F, this.U, this.Z).setPosition(HEAD_ORIGIN[0], HEAD_ORIGIN[1], HEAD_ORIGIN[2]);
    }

    // ---------------- torso ----------------
    buildTorso() {
      const N = 46, R = 36;
      const rows = sampleKeys(TORSO_KEYS, N);
      const sections = rows.map(r => ({
        c: [r[0], r[1], 0], a: [0, 1, 0], b: [0, 0, 1],
        ra: Math.max(0.004, r[2]), rb: Math.max(0.004, r[3]), n: 2.18
      }));
      const geo = buildSweep(sections, R, {
        colorFn: (i, j, th) => {
          const s = Math.sin(th);
          const under = smoothstep(0.0, -0.9, s);
          const k = 0.945 + 0.055 * under;
          return [k, k * 0.985 + 0.015 * under, k * 0.96 + 0.04 * under];
        }
      });
      this.torsoMesh = new THREE.Mesh(geo, this.matBody);
      this.torsoMesh.castShadow = true; this.torsoMesh.receiveShadow = true;
      this.body.add(this.torsoMesh);
      // muscular neck-base / withers mass that melts the neck into the shoulder hump
      const shoulders = buildEllipsoid(0.35, 0.23, 0.33, this.matBody, {
        pos: [0.64, 2.96, 0], rotZ: -0.48, ws: 28, hs: 20
      });
      shoulders.castShadow = true; shoulders.receiveShadow = true;
      this.body.add(shoulders);
    }

    // ---------------- neck (dynamic) ----------------
    buildNeck() {
      this.neckN = 42; this.neckR = 28;
      this.neckRestRows = sampleKeys(NECK_KEYS, this.neckN);
      const restCenters = this.neckRestRows.map(r => [r[1], r[2], 0]);
      const restRa = this.neckRestRows.map(r => r[3]);
      const restRb = this.neckRestRows.map(r => r[4]);
      const frames = planarFrames(restCenters);
      const sections = sectionsFromPlanar(restCenters, restRa, restRb, frames, 2.06);
      const geo = buildSweep(sections, this.neckR, {
        colorFn: (i, j, th) => {
          const s = Math.sin(th);
          const under = smoothstep(0.0, -0.85, s);
          const k = 0.94 + 0.06 * under;
          return [k, k, k];
        }
      });
      this.neckGeo = geo;
      this.neckMesh = new THREE.Mesh(geo, this.matBody);
      this.neckMesh.castShadow = true; this.neckMesh.receiveShadow = true;
      this.neckMesh.frustumCulled = false;
      this.body.add(this.neckMesh);
      this.neckTip = { c: [NECK_KEYS[NECK_KEYS.length - 1][1], NECK_KEYS[NECK_KEYS.length - 1][2], 0], T: V3(0.47, 0.88, 0), A: V3(-0.88, 0.47, 0), B: V3(0, 0, 1) };
    }

    // ---------------- mane (dynamic comb along the dorsal line of the neck) ----------------
    buildMane() {
      // sample subset of neck rings for the mane
      const N = this.neckN;
      this.maneIdx = [];
      for (let i = 2; i < N; i++) {
        if (this.neckRestRows[i][0] <= 0.945) this.maneIdx.push(i); // follows the nape up to the poll, stopping before it tucks into the skull
      }
      const M = this.maneIdx.length;
      const vertsPer = 3;
      const nV = M * vertsPer;
      const pos = new Float32Array(nV * 3);
      const col = new Float32Array(nV * 3);
      const idx = new Uint32Array((M - 1) * 6 * 3 * 2 + 12);
      const rng = GT.mulberry32(404);
      this.maneJag = [];
      for (let k = 0; k < M; k++) {
        const s = this.neckRestRows[this.maneIdx[k]][0];
        const baseH = 0.017 + 0.062 * Math.sin(Math.PI * clamp((s - 0.02) / 0.96, 0, 1)) ** 0.72;
        const jag = 0.80 + 0.20 * (k % 2 === 0 ? 1 : 0.55) + 0.10 * rng();
        this.maneJag.push({ h: baseH * jag, tilt: (rng() - 0.5) * 0.018, lean: 0.008 + 0.014 * rng() });
        for (let r = 0; r < 3; r++) {
          const vi = (k * 3 + r) * 3;
          const shade = r === 1 ? 1.0 : 0.58;
          col[vi] = shade; col[vi + 1] = shade * 0.94; col[vi + 2] = shade * 0.9;
        }
      }
      // faces: three-sided prism-ish tuft (left base, top, right base)
      let o = 0;
      function tri(a, b, c) { idx[o++] = a; idx[o++] = b; idx[o++] = c; }
      for (let k = 0; k < M - 1; k++) {
        const L0 = k * 3, T0 = k * 3 + 1, R0 = k * 3 + 2;
        const L1 = (k + 1) * 3, T1 = (k + 1) * 3 + 1, R1 = (k + 1) * 3 + 2;
        tri(L0, L1, T1); tri(L0, T1, T0);
        tri(R0, T0, T1); tri(R0, T1, R1);
        tri(T0, T1, L0 + 0); // (keeps underside closed enough; double sided)
        tri(T0, T1, R0 + 0);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(new THREE.BufferAttribute(idx.subarray(0, o), 1));
      geo.computeVertexNormals();
      this.maneGeo = geo;
      this.maneMesh = new THREE.Mesh(geo, this.matMane);
      this.maneMesh.castShadow = true;
      this.maneMesh.frustumCulled = false;
      this.body.add(this.maneMesh);
    }

    updateMane(frames, centers, rAs, rBs) {
      const pos = this.maneGeo.attributes.position.array;
      const M = this.maneIdx.length;
      for (let k = 0; k < M; k++) {
        const ni = this.maneIdx[k];
        const f = frames[ni], c = centers[ni];
        const rA = rAs[ni], rB = rBs[ni];
        const j = this.maneJag[k];
        // base sits on dorsal surface
        const bd = rA * 0.986;
        const L = [c[0] + f.A.x * bd - f.B.x * 0.034, c[1] + f.A.y * bd - f.B.y * 0.034, c[2] + f.A.z * bd - f.B.z * 0.034];
        const R = [c[0] + f.A.x * bd + f.B.x * 0.034, c[1] + f.A.y * bd + f.B.y * 0.034, c[2] + f.A.z * bd + f.B.z * 0.034];
        const out = rA + j.h;
        // tips lean slightly backwards along the neck (toward -T) and alternate sideways
        const T = [c[0] + f.A.x * out - f.T.x * j.lean + f.B.x * j.tilt,
                   c[1] + f.A.y * out - f.T.y * j.lean + f.B.y * j.tilt,
                   c[2] + f.A.z * out - f.T.z * j.lean + f.B.z * j.tilt];
        const o0 = (k * 3) * 3;
        pos[o0] = L[0]; pos[o0 + 1] = L[1]; pos[o0 + 2] = L[2];
        pos[o0 + 3] = T[0]; pos[o0 + 4] = T[1]; pos[o0 + 5] = T[2];
        pos[o0 + 6] = R[0]; pos[o0 + 7] = R[1]; pos[o0 + 8] = R[2];
      }
      this.maneGeo.attributes.position.needsUpdate = true;
      this.maneGeo.computeVertexNormals();
    }

    // ---------------- tail (dynamic skin + tuft) ----------------
    buildTail() {
      const setup = (pMin, pMax, N, R, mat, tuple) => {
        const rows = sampleKeys(TAIL_KEYS, N, pMin, pMax);
        const centers = rows.map(r => [r[1], r[2], 0]);
        const radii = rows.map(r => r[3]);
        const frames = planarFrames(centers);
        const sections = sectionsFromPlanar(centers, radii, radii, frames, 2.0);
        const geo = buildSweep(sections, R, {
          colorFn: mat === this.matTuft ? (i, j, th, x, y, z, S) => {
            const t = i / (S - 1);
            const k = 0.58 + 0.42 * Math.sin(Math.PI * clamp(t * 1.05, 0, 1)) + 0.06 * Math.sin(i * 2.1 + j * 1.7);
            return [Math.min(1.1, k * 1.01), k * 0.9, k * 0.82];
          } : null
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
        this.body.add(mesh);
        return { geo, rows, radii, R, N, centers, rest: rows, mesh };
      };
      this.tailSkin = setup(0, 0.88, 26, 14, this.matTailSkin);
      this.tailTuft = setup(0.88, 1.19, 22, 16, this.matTuft);
    }

    tailCenters(rows, t, isTuft) {
      const ph = TAU * (t / GAIT.cycle);
      const out = [];
      const base = isTuft ? 0.88 : 0.0;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const s = r[0];
        const zSway = (0.185 * Math.sin(ph - 1.62) + 0.045 * Math.sin(2 * ph + 0.4) + 0.035 * Math.sin(t * 0.62 + 1.1)) * Math.pow(s, 1.45);
        const xSway = (0.075 * Math.sin(ph - 1.25) + 0.024 * Math.sin(t * 0.45 + 0.2)) * Math.pow(s, 1.7);
        const ySway = 0.014 * Math.sin(2 * ph + 0.2) * s * s;
        // gentle idle swish that occasionally flicks the tail tip
        const flick = Math.pow(Math.max(0, Math.sin(t * 0.53 + 0.4)), 10) * 0.07 * Math.pow(Math.max(0, s - 0.55), 1.4);
        out.push([r[1] + xSway, r[2] + ySway + flick * 0.2, zSway + flick]);
      }
      return out;
    }

    updateTail(t) {
      const upd = (tail, isTuft) => {
        const centers = this.tailCenters(tail.rows, t, isTuft);
        const frames = planarFrames(centers);
        const sections = sectionsFromPlanar(centers, tail.radii, tail.radii, frames, 2.0);
        const R = tail.R;
        writeSweepPositions(tail.geo, sections, R, {
          radialMod: isTuft ? (i, j, th, S) => {
            const tt = i / (S - 1);
            const s = 0.88 + tt * 0.31;
            const f = smoothstep(0.89, 0.99, s) * (1 - smoothstep(1.11, 1.185, s) * 0.45);
            return 1 + f * (0.32 * Math.sin(3 * th + s * 36 + 0.8) + 0.18 * Math.sin(7 * th - s * 23) + 0.10 * Math.sin(13 * th + 1.3) + 0.06 * Math.sin(5 * th + s * 58));
          } : null
        });
      };
      upd(this.tailSkin, false);
      upd(this.tailTuft, true);
    }

    // ---------------- head ----------------
    buildHead() {
      this.headGroup = new THREE.Group();
      this.headGroup.name = 'Head';
      this.body.add(this.headGroup);
      this.eyes = [];
      this.ears = [];
      const M = this.M_rest;

      // skull sweep: broad forehead, prominent cheeks, tapering to a soft muzzle
      {
        const N = 40, R = 36;
        const rows = sampleKeys(HEAD_KEYS, N);
        const sections = rows.map(r => ({
          c: [r[0], r[1], 0], a: [0, 1, 0], b: [0, 0, 1],
          ra: Math.max(0.003, r[2]), rb: Math.max(0.003, r[3]), n: 2.28
        }));
        const geo = buildSweep(sections, R, { restMatrix: M });
        const mesh = new THREE.Mesh(geo, this.matHead);
        mesh.castShadow = true; mesh.receiveShadow = true;
        this.headGroup.add(mesh);
      }
      // soft-tissue volumes: chin pad, cheeks, brows and forehead boss.
      // They share the continuous triplanar coat coordinates of the skull.
      {
        const chin = buildEllipsoid(0.128, 0.056, 0.086, this.matHead, {
          restMatrix: M, pos: [0.605, -0.168, 0], ws: 24, hs: 16
        });
        chin.castShadow = true; this.headGroup.add(chin);
        for (const side of [-1, 1]) {
          const cheek = buildEllipsoid(0.118, 0.094, 0.080, this.matHead, {
            restMatrix: M, pos: [0.265, -0.096, side * 0.086], ws: 20, hs: 14
          });
          cheek.castShadow = true; this.headGroup.add(cheek);
        }
        // subtle median forehead boss (adult bull characteristic)
        const boss = buildEllipsoid(0.050, 0.030, 0.052, this.matHead, {
          restMatrix: M, pos: [0.145, 0.176, 0], ws: 18, hs: 12
        });
        this.headGroup.add(boss);
      }
      // mouth line following the lower edge of the muzzle
      {
        const pts = [];
        const hxs = [0.40, 0.48, 0.56, 0.63, 0.69, 0.735];
        for (let i = 0; i < hxs.length; i++) {
          const hx = hxs[i];
          const [cy, rV, rZ] = keysEval(HEAD_KEYS, hx);
          const zf = 0.84 - i * 0.018;
          const z = zf * rZ;
          const y = cy - rV * Math.pow(1 - Math.pow(zf, 2.28), 1 / 2.28) + 0.004;
          pts.push([hx, y, z]);
        }
        const hxTip = 0.752;
        const [cyT, rVT] = keysEval(HEAD_KEYS, hxTip);
        const ordered = [];
        for (let i = pts.length - 1; i >= 0; i--) ordered.push([pts[i][0], pts[i][1], -pts[i][2]]);
        ordered.push([0.762, cyT - rVT * 0.62, 0.028]);
        ordered.push([0.770, cyT - rVT * 0.70, 0]);
        for (let i = 0; i < pts.length; i++) ordered.push(pts[i]);
        const geo = sweepCurve(ordered, t => 0.0048 + 0.0024 * Math.sin(Math.PI * t), 8, { count: 48 });
        const mesh = new THREE.Mesh(geo, this.matMouth);
        this.headGroup.add(mesh);
      }
      // nostrils: large dark comma-shaped slits on the sides of the muzzle
      for (const side of [-1, 1]) {
        const n = V3(0.42, 0.14, side).normalize();
        const nose = buildEllipsoid(0.044, 0.026, 0.014, this.matNose, { ws: 20, hs: 12 });
        nose.position.set(0.677, -0.072, side * 0.081).addScaledVector(n, 0.006);
        nose.quaternion.setFromUnitVectors(V3(0, 0, 1), n);
        nose.rotateZ(side * 0.58);
        this.headGroup.add(nose);
      }

      // eyes: glossy dark-brown, set into the sides of the skull beneath a soft hooded lid
      const ballGeo = new THREE.SphereGeometry(1, 32, 24);
      const irisGeo = new THREE.SphereGeometry(1, 24, 16);
      const rimGeo = new THREE.TorusGeometry(0.0445, 0.009, 10, 36);
      const glintGeo = new THREE.SphereGeometry(1, 12, 8);
      for (const side of [-1, 1]) {
        const n = V3(0.36, 0.05, side * 1.0).normalize();
        const center = V3(0.206, 0.034, side * 0.142).addScaledVector(n, 0.003);
        const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), n);
        const eg = new THREE.Group();
        eg.position.copy(center); eg.quaternion.copy(q);
        const ball = new THREE.Mesh(ballGeo, this.matEye);
        ball.scale.set(0.054, 0.045, 0.032); ball.position.z = 0.003;
        eg.add(ball);
        // warm iris and deep pupil give the eye structure instead of a black bead
        const iris = new THREE.Mesh(irisGeo, this.matIris);
        iris.scale.set(0.028, 0.026, 0.010); iris.position.set(0.002, 0.001, 0.0285);
        eg.add(iris);
        const pupil = new THREE.Mesh(irisGeo, this.matPupil);
        pupil.scale.set(0.013, 0.016, 0.0055); pupil.position.set(0.002, 0.001, 0.0350);
        eg.add(pupil);
        const rim = new THREE.Mesh(rimGeo, this.matEyeRim);
        rim.scale.set(1.13, 0.90, 1.15); rim.position.z = 0.009;
        eg.add(rim);
        // soft tapering upper eyelid that hugs the eyeball like a hood
        const lidMesh = buildEllipsoid(0.046, 0.014, 0.027, this.matLid, { ws: 20, hs: 12 });
        const lid = new THREE.Group();
        lid.add(lidMesh);
        lid.position.set(0.002, 0.032, 0.010);
        lid.rotation.z = 0.12;
        eg.add(lid);
        const glint = new THREE.Mesh(glintGeo, this.matGlint);
        glint.scale.set(0.0048, 0.0054, 0.0022); glint.position.set(-0.010, 0.012, 0.0415);
        eg.add(glint);
        this.headGroup.add(eg);
        this.eyes.push({ group: eg, lid, glint, lidY: lid.position.y });
      }

      // ossicones with fuzzy dark hair tufts
      const hairGeo = new THREE.ConeGeometry(0.013, 0.052, 5, 1);
      hairGeo.translate(0, 0.026, 0);
      for (const side of [-1, 1]) {
        const pts = [
          [0.076, 0.150, side * 0.064],
          [0.072, 0.232, side * 0.074],
          [0.056, 0.310, side * 0.092],
          [0.042, 0.372, side * 0.106],
          [0.036, 0.400, side * 0.111]
        ];
        const geo = sweepCurve(pts, t => lerp(0.046, 0.030, Math.pow(t, 0.85)) * (1 - 0.40 * smoothstep(0.9, 1.0, t)), 16, {
          count: 24, frames3d: true, restMatrix: M
        });
        const oss = new THREE.Mesh(geo, this.matHead);
        oss.castShadow = true;
        this.headGroup.add(oss);
        const base = buildEllipsoid(0.056, 0.038, 0.050, this.matHead, {
          restMatrix: M, pos: [0.076, 0.174, side * 0.065], ws: 16, hs: 12
        });
        this.headGroup.add(base);
        // irregular hair clumps
        this.headGroup.add(this.makeFuzz(V3(0.036, 0.408, side * 0.110), 0.044, 0.052, 0.042, 13 + side, 0.24));
        this.headGroup.add(this.makeFuzz(V3(0.024, 0.392, side * 0.124), 0.032, 0.040, 0.030, 29 + side, 0.28));
        this.headGroup.add(this.makeFuzz(V3(0.050, 0.388, side * 0.098), 0.030, 0.038, 0.030, 41 + side, 0.28));
        // loose hair strands softening the silhouette
        const srng = GT.mulberry32(700 + (side > 0 ? 3 : 0));
        for (let k = 0; k < 20; k++) {
          const a = srng() * TAU, rad = 0.018 + srng() * 0.034;
          const spike = new THREE.Mesh(hairGeo, this.matFuzz);
          const px = 0.035 + Math.cos(a) * rad * 0.82 - 0.012 * (rad / 0.05);
          const pz = side * 0.110 + Math.sin(a) * rad;
          const py = 0.398 + srng() * 0.030 + Math.cos(a * 1.7) * 0.007;
          spike.position.set(px, py, pz);
          spike.scale.setScalar(0.50 + srng() * 0.55);
          spike.rotation.set(Math.sin(a) * 0.92 + 0.26, a, -Math.cos(a) * 0.92 - 0.40 + side * 0.14 * Math.sin(a));
          spike.castShadow = false;
          this.headGroup.add(spike);
        }
      }

      // ears
      for (const side of [-1, 1]) this.buildEar(side);
    }

    makeFuzz(pos, rx, ry, rz, seed, rough) {
      const geo = new THREE.IcosahedronGeometry(1, 2);
      const p = geo.attributes.position;
      const r = rough || 0.16;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const s = 1 + r * Math.sin(x * 11.1 + seed) * Math.sin(y * 9.3 + seed * 1.7) +
          r * 0.7 * Math.sin(z * 15.0 + seed * 2.3 + x * 4.0) +
          r * 0.45 * Math.sin((x + y + z) * 23.0 + seed * 3.1);
        p.setXYZ(i, x * rx * s, y * ry * s, z * rz * s);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.matFuzz);
      mesh.position.copy(pos);
      mesh.rotation.set(seed * 0.37, seed * 0.71, seed * 0.23);
      mesh.castShadow = true;
      return mesh;
    }

    buildEar(side) {
      const p = V3(0.016, 0.102, side * 0.112);
      const dirE = V3(-0.10, 0.31, side * 0.95).normalize();
      const zHint = V3(0.58, 0.21, side * 0.78).normalize();
      const xE = new THREE.Vector3().crossVectors(dirE, zHint).normalize();
      const zE = new THREE.Vector3().crossVectors(xE, dirE).normalize();
      const qEar = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xE, dirE, zE));
      const T_ear = new THREE.Matrix4().compose(p, qEar, V3(1, 1, 1));
      const M_ear = new THREE.Matrix4().multiplyMatrices(this.M_rest, T_ear);

      const L = 0.355, W = 0.084; // W = half width at widest
      const cup = 0.046;
      const makeLeaf = (inner) => {
        const nu = 18, nv = 12;
        const pos = [], col = [], coat = [], idx = [];
        const cRim = new THREE.Color('#6a4a36').toArray();
        const cMid = new THREE.Color('#cdac90').toArray();
        const cEdge = new THREE.Color('#4b3528').toArray();
        for (let iu = 0; iu <= nu; iu++) {
          const u = iu / nu;
          const wprof = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, 0.0001, 0.9999), 0.68)), 0.76);
          const w = W * wprof * (inner ? 0.84 : 1.04);
          const lenK = inner ? 0.94 : 1.0;
          const y = (u * lenK + (inner ? 0.024 : 0.0)) * L;
          for (let iv = 0; iv <= nv; iv++) {
            const v = (iv / nv) * 2 - 1;
            const x = v * w;
            const depth = -cup * (1 - v * v) * wprof * (inner ? 0.62 : 1.0);
            const curl = -0.040 * u * u + (inner ? 0.012 : -0.004);
            const z = depth + curl;
            pos.push(x, y, z);
            if (inner) {
              const edge = Math.pow(Math.abs(v), 1.7);
              const tipD = smoothstep(0.72, 1.0, u);
              const baseD = 1 - smoothstep(0.0, 0.2, u);
              const kMid = 0.80 + 0.20 * Math.pow(1 - Math.abs(v), 0.6) - tipD * 0.18;
              let r = lerp(cRim[0], cMid[0], kMid), g = lerp(cRim[1], cMid[1], kMid), b = lerp(cRim[2], cMid[2], kMid);
              const ed = Math.max(edge * 0.58, baseD * 0.6);
              r = lerp(r, cEdge[0], ed); g = lerp(g, cEdge[1], ed); b = lerp(b, cEdge[2], ed);
              col.push(r, g, b);
            } else {
              const k = 0.88 + 0.12 * (1 - Math.abs(v));
              col.push(k, k, k);
            }
            coat.push(x, y, z);
          }
        }
        for (let iu = 0; iu < nu; iu++) {
          for (let iv = 0; iv < nv; iv++) {
            const a = iu * (nv + 1) + iv, b = a + 1, c = a + (nv + 1), d = c + 1;
            if (inner) { idx.push(a, c, b, b, c, d); } else { idx.push(a, b, c, b, d, c); }
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setAttribute('aCoatPos', new THREE.Float32BufferAttribute(coat, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        geo.setAttribute('aCoatNrm', new THREE.BufferAttribute(new Float32Array(geo.attributes.normal.array), 3));
        if (!inner) {
          const arr = geo.attributes.aCoatPos.array;
          for (let i = 0; i < arr.length; i += 3) {
            _v.set(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(M_ear);
            arr[i] = _v.x; arr[i + 1] = _v.y; arr[i + 2] = _v.z;
          }
          const nrm = geo.attributes.aCoatNrm.array;
          const nm = new THREE.Matrix3().getNormalMatrix(M_ear);
          for (let i = 0; i < nrm.length; i += 3) {
            _v.set(nrm[i], nrm[i + 1], nrm[i + 2]).applyMatrix3(nm).normalize();
            nrm[i] = _v.x; nrm[i + 1] = _v.y; nrm[i + 2] = _v.z;
          }
        }
        return geo;
      };
      const pivot = new THREE.Group();
      pivot.position.copy(p);
      pivot.quaternion.copy(qEar);
      const outer = new THREE.Mesh(makeLeaf(false), this.matEarOuter);
      const inner = new THREE.Mesh(makeLeaf(true), this.matEarInner);
      outer.castShadow = true;
      pivot.add(outer, inner);
      this.headGroup.add(pivot);
      this.ears.push({ pivot, qBase: qEar.clone(), side });
    }

    // ---------------- legs ----------------
    buildLegs() {
      // rest data for each leg
      const legDefs = [
        { name: 'FR', front: true, side: 1, offset: GAIT.offsets.FR, A: [0.76, 2.64, 0.27], F: [0.84, 0.32, 0.32], L1: 1.195, L2: 1.14 },
        { name: 'FL', front: true, side: -1, offset: GAIT.offsets.FL, A: [0.76, 2.64, -0.27], F: [0.84, 0.32, -0.32], L1: 1.195, L2: 1.14 },
        { name: 'HR', front: false, side: 1, offset: GAIT.offsets.HR, A: [-0.62, 2.64, 0.27], F: [-0.84, 0.32, 0.32], L1: 1.595, L2: 0.79 },
        { name: 'HL', front: false, side: -1, offset: GAIT.offsets.HL, A: [-0.62, 2.64, -0.27], F: [-0.84, 0.32, -0.32], L1: 1.595, L2: 0.79 }
      ];
      this.legs = [];

      // shared hoof geometry (canonical around fetlock origin, bottom at y = -0.32)
      const hoofToeKeys = [
        [-0.155, 0.016, 0.060, 0.042],
        [-0.190, 0.016, 0.076, 0.045],
        [-0.255, 0.015, 0.088, 0.047],
        [-0.296, 0.013, 0.091, 0.046],
        [-0.312, 0.011, 0.085, 0.043],
        [-0.32, 0.008, 0.060, 0.032]
      ];
      const makeHoofHalf = (zc) => {
        const rows = sampleKeys(hoofToeKeys, 14);
        const sections = rows.map(r => ({
          c: [r[1], r[0], zc], a: [1, 0, 0], b: [0, 0, 1], ra: Math.max(0.004, r[2]), rb: Math.max(0.004, r[3]), n: 2.25
        }));
        return buildSweep(sections, 16, {});
      };
      const hoofGeoR = makeHoofHalf(0.032), hoofGeoL = makeHoofHalf(-0.032);
      const coronetRows = sampleKeys([
        [-0.148, 0.016, 0.064, 0.074],
        [-0.168, 0.016, 0.070, 0.080],
        [-0.190, 0.016, 0.071, 0.081],
        [-0.204, 0.015, 0.064, 0.073]
      ], 8);
      const coronetSecs = coronetRows.map(r => ({ c: [r[1], r[0], 0], a: [1, 0, 0], b: [0, 0, 1], ra: r[2], rb: r[3], n: 2.2 }));
      const coronetGeo = buildSweep(coronetSecs, 20, {});
      // pastern: coat coords fixed at fetlock height 0.32 so the cream gradient works
      const pasternRows = sampleKeys([
        [0.06, 0.0, 0.057, 0.050],
        [0.00, 0.0, 0.062, 0.055],
        [-0.05, 0.005, 0.058, 0.055],
        [-0.10, 0.011, 0.062, 0.060],
        [-0.14, 0.015, 0.070, 0.068],
        [-0.165, 0.016, 0.074, 0.072]
      ], 10);
      const pasternSecs = pasternRows.map(r => ({ c: [r[1], r[0], 0], a: [1, 0, 0], b: [0, 0, 1], ra: r[2], rb: r[3], n: 2.05 }));
      const pasternGeo = buildSweep(pasternSecs, 18, { coatOffset: [0, 0.32, 0] });
      this.hoofGeos = { hoofGeoR, hoofGeoL, coronetGeo, pasternGeo };

      for (const def of legDefs) {
        // --- segment profiles: keys [s, centreX, halfForward(ra), halfLateral(rb)]
        let upKeys, lowKeys;
        if (def.front) {
          upKeys = [
            [-0.070, 0.00, 0.045, 0.038],
            [-0.035, 0.00, 0.135, 0.105],
            [0.00, 0.00, 0.210, 0.165],
            [0.055, -0.01, 0.262, 0.195],
            [0.17, -0.015, 0.246, 0.178],
            [0.33, -0.008, 0.196, 0.142],
            [0.52, 0.000, 0.148, 0.110],
            [0.70, 0.004, 0.114, 0.088],
            [0.84, 0.006, 0.100, 0.080],
            [0.93, 0.008, 0.108, 0.086],
            [0.978, 0.010, 0.122, 0.097],
            [1.00, 0.008, 0.082, 0.070]
          ];
          lowKeys = [
            [0.00, 0.004, 0.105, 0.086],
            [0.032, 0.006, 0.124, 0.099],
            [0.08, 0.004, 0.108, 0.086],
            [0.155, 0.000, 0.084, 0.069],
            [0.30, 0.000, 0.068, 0.058],
            [0.55, 0.000, 0.061, 0.054],
            [0.80, 0.000, 0.061, 0.054],
            [0.925, 0.000, 0.070, 0.062],
            [0.982, 0.003, 0.084, 0.072],
            [1.00, 0.004, 0.068, 0.058]
          ];
        } else {
          upKeys = [
            [-0.060, 0.00, 0.050, 0.040],
            [-0.030, 0.00, 0.160, 0.125],
            [0.00, 0.00, 0.270, 0.180],
            [0.05, -0.010, 0.315, 0.220],
            [0.16, -0.014, 0.302, 0.212],
            [0.30, -0.006, 0.252, 0.178],
            [0.45, 0.004, 0.182, 0.136],
            [0.62, 0.006, 0.128, 0.098],
            [0.79, 0.004, 0.093, 0.076],
            [0.91, 0.000, 0.089, 0.074],
            [0.972, -0.004, 0.104, 0.084],
            [1.00, -0.006, 0.072, 0.061]
          ];
          lowKeys = [
            [0.00, -0.020, 0.102, 0.080],
            [0.04, -0.032, 0.122, 0.094],
            [0.09, -0.028, 0.112, 0.086],
            [0.18, -0.012, 0.083, 0.067],
            [0.32, 0.000, 0.066, 0.056],
            [0.56, 0.000, 0.058, 0.052],
            [0.80, 0.000, 0.060, 0.054],
            [0.92, 0.000, 0.071, 0.062],
            [0.982, 0.002, 0.084, 0.071],
            [1.00, 0.003, 0.068, 0.058]
          ];
        }
        const restA = V3(def.A[0], def.A[1], def.A[2]);
        // approximate rest knee/hock position for coat coordinates
        const restF = V3(def.F[0], def.F[1], def.F[2]);
        const restK = this.solveIK(restA, restF, def.L1, def.L2, def.front ? 1 : -1).K;
        const makeSeg = (keys, L, R, coatOffset, mat) => {
          const rows = sampleKeys(keys, Math.max(18, Math.round(L * 18)));
          const sections = rows.map(r => ({
            c: [r[1], -r[0] * L, 0], a: [1, 0, 0], b: [0, 0, 1],
            ra: Math.max(0.004, r[2]), rb: Math.max(0.004, r[3]), n: 2.06
          }));
          const geo = buildSweep(sections, R, { coatOffset: [coatOffset.x, coatOffset.y, coatOffset.z] });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true; mesh.receiveShadow = true;
          this.group.add(mesh);
          return mesh;
        };
        const upMesh = makeSeg(upKeys, def.L1, 24, restA, this.matLegUpper);
        const lowMesh = makeSeg(lowKeys, def.L2, 20, restK, this.matLegLower);

        // hoof group (pivot at fetlock)
        const hoofGroup = new THREE.Group();
        const pastern = new THREE.Mesh(pasternGeo, this.matPastern);
        pastern.castShadow = true; pastern.receiveShadow = true;
        const toeL = new THREE.Mesh(hoofGeoL, this.matHoof); toeL.castShadow = true;
        const toeR = new THREE.Mesh(hoofGeoR, this.matHoof); toeR.castShadow = true;
        const crown = new THREE.Mesh(coronetGeo, this.matCoronet); crown.castShadow = false;
        hoofGroup.add(pastern, toeL, toeR, crown);
        this.group.add(hoofGroup);

        const leg = {
          def, A: restA.clone(), F: restF.clone(), L1: def.L1, L2: def.L2, front: def.front, side: def.side,
          upMesh, lowMesh, hoofGroup, bendSign: def.front ? 1 : -1,
          footCenterX: def.F[0], footCenterZ: def.F[2], liftHeight: def.front ? 0.255 : 0.235
        };
        this.legs.push(leg);
      }

    }

    // full-cycle foot trajectory in root-local space relative to the foot's centre
    footSample(phase, leg) {
      const duty = GAIT.duty;
      const p = ((phase - leg.def.offset) % 1 + 1) % 1;
      const half = GAIT.halfSweep;
      if (p < duty) {
        const u = p / duty;
        return { dx: half * (1 - 2 * u), lift: 0, pitch: 0, swing: false, p };
      }
      const u = (p - duty) / (1 - duty);
      const u2 = u * u, u3 = u2 * u;
      const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      const slope = -GAIT.speed * GAIT.cycle * (1 - duty);
      const dx = h00 * -half + h10 * slope + h01 * half + h11 * slope;
      const lift = leg.liftHeight * Math.pow(Math.sin(Math.PI * u), 1.28);
      const pitch = -0.50 * Math.sin(2 * Math.PI * u) * Math.pow(Math.sin(Math.PI * u), 0.55) + 0.09 * Math.sin(Math.PI * u);
      return { dx, lift, pitch, swing: true, p, u };
    }

    solveIK(A, T, L1, L2, bendSign) {
      const vx = T.x - A.x, vy = T.y - A.y, vz = T.z - A.z;
      const rawD = Math.sqrt(vx * vx + vy * vy + vz * vz);
      const maxD = L1 + L2 - 0.0015;
      const minD = Math.abs(L1 - L2) + 0.02;
      const d = clamp(rawD, minD, maxD);
      const ux = vx / rawD, uy = vy / rawD, uz = vz / rawD;
      // bend direction = projection of desired forward/back axis onto plane perpendicular to u
      let wx = bendSign, wy = 0, wz = 0;
      const dot = wx * ux + wy * uy + wz * uz;
      wx -= ux * dot; wy -= uy * dot; wz -= uz * dot;
      const wl = Math.hypot(wx, wy, wz);
      if (wl > 1e-5) { wx /= wl; wy /= wl; wz /= wl; } else { wx = bendSign; wy = 0; wz = 0; }
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const K = V3(A.x + ux * a + wx * h, A.y + uy * a + wy * h, A.z + uz * a + wz * h);
      const T2 = V3(A.x + ux * d, A.y + uy * d, A.z + uz * d);
      return { K, T: T2, clamped: rawD > maxD, rawD, stretch: rawD / (L1 + L2) };
    }

    // ---------------- per-frame animation ----------------
    update(t) {
      const ph = TAU * (t / GAIT.cycle);
      const phi = t / GAIT.cycle;
      const duty = GAIT.duty;

      // -- body weight shift & sway --
      const sway = Math.sin(ph - TAU * 0.095);
      const zBody = 0.070 * sway;
      const yBob = -0.034 + 0.028 * Math.cos(2 * (ph - TAU * 0.33));
      const roll = 0.032 * sway + 0.006 * Math.sin(ph + 0.9);
      const yaw = 0.016 * Math.sin(ph - TAU * 0.30);
      const pitch = 0.006 * Math.sin(2 * (ph - TAU * 0.08));
      this.body.position.set(0, yBob, zBody);
      this.body.rotation.set(roll, yaw, pitch, 'XYZ');
      this.body.updateMatrix();
      const bq = this.body.quaternion;
      const bodyLocal = (v) => V3(v.x, v.y, v.z).applyQuaternion(bq).add(this.body.position);

      // -- neck kinematics (counter-sway, gentle idle, walking pendulum) --
      const idle1 = Math.sin(t * 0.37 + 0.4), idle2 = Math.sin(t * 0.23 + 1.7);
      const zTip = -0.185 * sway + 0.032 * idle1 + 0.014 * idle2;
      const xTip = 0.050 * Math.cos(2 * ph + 0.5) + 0.020 * Math.sin(ph + 0.3) + 0.022 * Math.sin(t * 0.29 + 0.8);
      const yTip = 0.020 * Math.cos(2 * ph - 0.6) + 0.010 * Math.sin(t * 0.41);
      const rows = this.neckRestRows;
      const centers = [], rAs = [], rBs = [];
      for (let i = 0; i < this.neckN; i++) {
        const r = rows[i], s = r[0];
        const sp = Math.pow(s, 1.55);
        const z = zTip * sp + 0.052 * Math.sin(Math.PI * s) * Math.sin(ph + 0.75) + 0.016 * Math.sin(Math.PI * s) * Math.sin(t * 0.33 + 2.0);
        const x = r[1] + xTip * Math.pow(s, 1.7) + 0.012 * Math.sin(Math.PI * s) * Math.sin(2 * ph + 1.1);
        const y = r[2] + yTip * Math.pow(s, 1.8);
        centers.push([x, y, z]); rAs.push(r[3]); rBs.push(r[4]);
      }
      const nFrames = planarFrames(centers);
      const nSecs = sectionsFromPlanar(centers, rAs, rBs, nFrames, 2.06);
      writeSweepPositions(this.neckGeo, nSecs, this.neckR);
      this.updateMane(nFrames, centers, rAs, rBs);
      const tipC = centers[centers.length - 1], tipF = nFrames[nFrames.length - 1];
      this.neckTip.c = tipC; this.neckTip.T = tipF.T; this.neckTip.A = tipF.A; this.neckTip.B = tipF.B;

      // -- head orientation: mostly stabilised, with a soft nod and curious look --
      const tipSlope = Math.atan2(tipF.T.z, Math.hypot(tipF.T.x, tipF.T.y));
      const nod = 0.026 * Math.cos(2 * ph + 0.65) + 0.012 * Math.sin(ph - 0.2) + 0.012 * Math.sin(t * 0.31 + 0.5);
      const look = 0.065 * Math.sin(t * 0.27 + 1.2) + 0.025 * Math.sin(t * 0.19 + 0.3);
      const headYaw = -0.55 * tipSlope + look + 0.02 * sway;
      const headRoll = 0.022 * sway + 0.012 * Math.sin(t * 0.41 + 0.8);
      this.headGroup.position.set(tipC[0] - tipF.T.x * HEAD_EMBED, tipC[1] - tipF.T.y * HEAD_EMBED, tipC[2] - tipF.T.z * HEAD_EMBED);
      this.headGroup.rotation.set(headRoll, headYaw, HEAD_ANGLE + nod, 'YXZ');

      // -- blinking & ear flicks --
      const blinkCycle = (t * 0.215 + 0.12) % 1; // about every 4.6 s
      let blink = 0;
      if (blinkCycle < 0.045) blink = Math.sin((blinkCycle / 0.045) * Math.PI);
      for (const eye of this.eyes) {
        eye.lid.position.y = eye.lidY - blink * 0.046;
        eye.lid.scale.y = 1 + blink * 0.55;
        eye.group.scale.y = 1 - 0.16 * blink;
        eye.glint.visible = blink < 0.35;
      }
      for (const ear of this.ears) {
        const s = ear.side;
        const twitchA = Math.pow(Math.max(0, Math.sin(t * 0.83 + (s > 0 ? 0.0 : 1.9))), 34);
        const twitchB = Math.pow(Math.max(0, Math.sin(t * 0.57 + (s > 0 ? 2.3 : 4.1))), 26);
        const flick = twitchA + twitchB * 0.7;
        const bounce = 0.035 * Math.sin(2 * ph + (s > 0 ? 0.3 : 1.4)) + 0.025 * Math.sin(ph + s);
        const e = new THREE.Euler(-0.10 * flick + bounce, 0.05 * flick, s * (0.14 * flick + 0.03 * Math.sin(t * 0.47 + s)) + bounce * 0.6, 'XYZ');
        ear.pivot.quaternion.copy(ear.qBase).multiply(new THREE.Quaternion().setFromEuler(e));
      }

      // -- tail --
      this.updateTail(t);

      // -- legs: IK to planted / swinging feet --
      const tmpA = new THREE.Vector3();
      for (let li = 0; li < this.legs.length; li++) {
        const leg = this.legs[li];
        const def = leg.def;
        const A = bodyLocal(leg.A); // anchor rides on the swaying body
        const fs = this.footSample(phi, leg);
        const foot = V3(leg.footCenterX + fs.dx, leg.F.y + fs.lift, leg.footCenterZ + (fs.swing ? 0 : 0));
        // slightly narrower track during swing for a natural arc
        if (fs.swing) foot.z += -Math.sign(leg.footCenterZ) * 0.012 * Math.sin(Math.PI * (fs.u || 0));
        const sol = this.solveIK(A, foot, leg.L1, leg.L2, leg.bendSign);
        if (sol.rawD > leg.L1 + leg.L2) {
          this.reach.clamped++;
          if (leg.front) this.reach.frontMax = Math.max(this.reach.frontMax, sol.stretch);
          else this.reach.hindMax = Math.max(this.reach.hindMax, sol.stretch);
        }
        const K = sol.K, T = sol.T;
        // upper segment
        leg.upMesh.position.copy(A);
        leg.upMesh.quaternion.setFromUnitVectors(DOWN, tmpA.copy(K).sub(A).normalize());
        // lower segment
        leg.lowMesh.position.copy(K);
        leg.lowMesh.quaternion.setFromUnitVectors(DOWN, tmpA.copy(T).sub(K).normalize());
        // hoof
        leg.hoofGroup.position.copy(T);
        leg.hoofGroup.rotation.set(0, 0, fs.pitch);
        // soft contact shadow that anchors the foot to the ground plane
        const cs = this.contactShadows[li];
        const liftFade = 1 - clamp(fs.lift / 0.34, 0, 1);
        cs.position.set(T.x, 0.004, T.z);
        cs.material.opacity = 0.26 * liftFade;
        cs.scale.setScalar(0.82 + 0.18 * (1 - clamp(fs.lift / 0.3, 0, 1)));
        // a little savanna dust as each hoof lands
        if (leg.wasSwing === true && fs.swing === false) {
          this.spawnHoofDust(this.group.position.x + T.x, T.z, t);
        }
        leg.wasSwing = fs.swing;
      }
      this.updateDust(t);
    }
  }

  GT.Giraffe = Giraffe;
})();
