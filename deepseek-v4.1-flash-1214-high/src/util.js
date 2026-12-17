/* Shared maths, random and geometry helpers. Everything is procedural — no external assets. */
(function (global) {
  'use strict';

  const U = {};

  // ---------- deterministic randomness ----------
  U.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  U.rand = function (rng, a, b) {
    return a + (b - a) * rng();
  };

  U.pick = function (rng, arr) {
    return arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  };

  // ---------- scalar helpers ----------
  U.clamp = function (v, a, b) {
    return Math.max(a, Math.min(b, v));
  };
  U.lerp = function (a, b, t) {
    return a + (b - a) * t;
  };
  U.smoothstep = function (a, b, v) {
    const t = U.clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  U.smoother = function (t) {
    t = U.clamp(t, 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };
  U.easeInOut = function (t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  };
  U.damp = function (current, target, lambda, dt) {
    return U.lerp(current, target, 1 - Math.exp(-lambda * dt));
  };
  U.mod = function (a, n) {
    return ((a % n) + n) % n;
  };
  U.fract = function (x) {
    return x - Math.floor(x);
  };

  // ---------- Catmull-Rom sampling ----------
  // keys: array of objects with numeric fields; returns function(t) -> interpolated object.
  U.catmull = function (keys, fields) {
    const n = keys.length;
    const cr = function (p0, p1, p2, p3, t) {
      const t2 = t * t;
      const t3 = t2 * t;
      return (
        0.5 *
        (2 * p1 +
          (-p0 + p2) * t +
          (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
          (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      );
    };
    return function (t, out) {
      out = out || {};
      const ft = U.clamp(t, 0, 1) * (n - 1);
      const i = Math.min(n - 2, Math.floor(ft));
      const lt = ft - i;
      const k0 = keys[Math.max(0, i - 1)];
      const k1 = keys[i];
      const k2 = keys[i + 1];
      const k3 = keys[Math.min(n - 1, i + 2)];
      for (let f = 0; f < fields.length; f++) {
        const name = fields[f];
        if (typeof k1[name] === 'number') {
          out[name] = cr(k0[name], k1[name], k2[name], k3[name], lt);
        }
      }
      return out;
    };
  };

  // ---------- 2D value noise / fbm (seeded, periodic optional) ----------
  U.makeNoise2D = function (seed) {
    const rng = U.mulberry32(seed);
    const size = 256;
    const grid = new Float32Array(size * size);
    for (let i = 0; i < grid.length; i++) grid[i] = rng();
    const at = function (x, y) {
      return grid[(U.mod(y, size) | 0) * size + (U.mod(x, size) | 0)];
    };
    const noise = function (x, y, period) {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      let x0 = xi,
        x1 = xi + 1,
        y0 = yi,
        y1 = yi + 1;
      if (period) {
        x0 = U.mod(x0, period);
        x1 = U.mod(x1, period);
        y0 = U.mod(y0, period);
        y1 = U.mod(y1, period);
        // period is in grid cells, wrap cell indices
        const a = grid[(U.mod(y0, size) | 0) * size + (U.mod(x0, size) | 0)];
        const b = grid[(U.mod(y0, size) | 0) * size + (U.mod(x1, size) | 0)];
        const c = grid[(U.mod(y1, size) | 0) * size + (U.mod(x0, size) | 0)];
        const d = grid[(U.mod(y1, size) | 0) * size + (U.mod(x1, size) | 0)];
        // Use wrapped indices consistently for non-periodic too.
        return U.lerp(U.lerp(a, b, u), U.lerp(c, d, u), v);
      }
      const a = at(x0, y0),
        b = at(x1, y0),
        c = at(x0, y1),
        d = at(x1, y1);
      return U.lerp(U.lerp(a, b, u), U.lerp(c, d, u), v);
    };
    const fbm = function (x, y, octaves, gain, lacunarity) {
      let amp = 0.5,
        freq = 1,
        sum = 0,
        norm = 0;
      gain = gain === undefined ? 0.5 : gain;
      lacunarity = lacunarity === undefined ? 2 : lacunarity;
      for (let o = 0; o < (octaves || 4); o++) {
        sum += amp * noise(x * freq, y * freq);
        norm += amp;
        amp *= gain;
        freq *= lacunarity;
      }
      return sum / norm;
    };
    return { noise: noise, fbm: fbm };
  };

  U.srgbToLinear = function (v) {
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };

  // Gaussian bumps applied along vertex normals, addressed in UV space. v is treated as periodic.
  U.addSurfaceBumps = function (geo, bumps) {
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    if (!uv) return geo;
    for (let b = 0; b < bumps.length; b++) {
      const bp = bumps[b];
      for (let i = 0; i < pos.count; i++) {
        const du = uv.getX(i) - bp.u;
        let dv = Math.abs(uv.getY(i) - bp.v);
        if (dv > 0.5) dv = 1 - dv;
        const g = Math.exp(-((du * du) / (2 * bp.su * bp.su) + (dv * dv) / (2 * bp.sv * bp.sv)));
        if (g < 0.002) continue;
        const k = bp.amp * g;
        pos.setXYZ(i, pos.getX(i) + nor.getX(i) * k, pos.getY(i) + nor.getY(i) * k, pos.getZ(i) + nor.getZ(i) * k);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  };

  // ---------- canvas helpers ----------
  U.canvas = function (w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  U.hexToRgb = function (hex) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(function (c) { return c + c; }).join('') : h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  U.rgb = function (c, a) {
    return 'rgba(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ',' + (a === undefined ? 1 : a) + ')';
  };

  U.mixRgb = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };

  U.shade = function (hex, f) {
    const c = U.hexToRgb(hex);
    return U.rgb([U.clamp(c[0] * f, 0, 255), U.clamp(c[1] * f, 0, 255), U.clamp(c[2] * f, 0, 255)]);
  };

  // ---------- three.js geometry helpers ----------

  // Generic lofted organic surface.
  // keys: [{ c: [x,y,z], a: thickness radius along left-normal of curve, b: lateral radius (Z), e?: superellipse exponent }]
  // The curve lives in the XY plane; +Z is lateral. u = along curve, v = around section (seam at ventral/bottom).
  // Rings are sampled through Catmull-Rom for smooth silhouettes.
  U.makeSweepLoft = function (keys, opts) {
    opts = opts || {};
    const rings = opts.rings || 36;
    const radial = opts.radial || 28;
    const defE = opts.exponent || 2.15;
    const sample = U.catmull(keys, ['a', 'b']);
    const nKeys = keys.length;
    const c0 = keys.map(function (k) { return k.c[0]; });
    const c1 = keys.map(function (k) { return k.c[1]; });
    const c2 = keys.map(function (k) { return k.c[2] || 0; });
    const cr = function (arr, t) {
      const ft = U.clamp(t, 0, 1) * (nKeys - 1);
      const i = Math.min(nKeys - 2, Math.floor(ft));
      const lt = ft - i;
      const p0 = arr[Math.max(0, i - 1)],
        p1 = arr[i],
        p2 = arr[i + 1],
        p3 = arr[Math.min(nKeys - 1, i + 2)];
      const t2 = lt * lt,
        t3 = t2 * lt;
      return (
        0.5 *
        (2 * p1 + (-p0 + p2) * lt + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
      );
    };

    const cols = radial + 1;
    const positions = new Float32Array(rings * cols * 3);
    const normals = new Float32Array(rings * cols * 3);
    const uvs = new Float32Array(rings * cols * 2);
    const indices = [];

    const C = { a: 0, b: 0 };
    const eps = 0.002;
    for (let i = 0; i < rings; i++) {
      const t = i / (rings - 1);
      const cx = cr(c0, t),
        cy = cr(c1, t),
        cz = cr(c2, t);
      sample(t, C);
      const ta = Math.max(0, t - eps),
        tb = Math.min(1, t + eps);
      // tangent in XY
      let tx = cr(c0, tb) - cr(c0, ta),
        ty = cr(c1, tb) - cr(c1, ta);
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nx = -ty,
        ny = tx;
      const a = Math.max(0.0005, C.a),
        b = Math.max(0.0005, C.b);
      const e = (keys[Math.min(nKeys - 1, Math.round(t * (nKeys - 1)))].e || defE);
      const pw = 2 / e;
      for (let j = 0; j < cols; j++) {
        const v = j / radial;
        const th = -Math.PI / 2 + v * Math.PI * 2;
        const sn = Math.sin(th),
          cs = Math.cos(th);
        const sy = Math.sign(sn) * Math.pow(Math.abs(sn), pw);
        const sz = Math.sign(cs) * Math.pow(Math.abs(cs), pw);
        const px = cx + nx * a * sy;
        const py = cy + ny * a * sy;
        const pz = cz + b * sz;
        const k = (i * cols + j) * 3;
        positions[k] = px;
        positions[k + 1] = py;
        positions[k + 2] = pz;
        normals[k] = nx * sn;
        normals[k + 1] = ny * sn;
        normals[k + 2] = cs;
        const uk = (i * cols + j) * 2;
        uvs[uk] = t;
        uvs[uk + 1] = v;
      }
    }
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * cols + j,
          b = (i + 1) * cols + j,
          c = i * cols + j + 1,
          d = (i + 1) * cols + j + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };

  // Closed rounded tip helpers for simple custom shapes.
  U.mergeGeometries = function (geoms) {
    // Minimal non-indexed merge (positions, normals, uvs, colors if all have them).
    let total = 0;
    const hasColor = geoms.every(function (g) { return g.getAttribute('color'); });
    const converted = geoms.map(function (g) {
      const ng = g.index ? g.toNonIndexed() : g;
      total += ng.getAttribute('position').count;
      return ng;
    });
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    const col = hasColor ? new Float32Array(total * 3) : null;
    let o = 0;
    for (let i = 0; i < converted.length; i++) {
      const g = converted[i];
      const p = g.getAttribute('position');
      const n = g.getAttribute('normal');
      const u = g.getAttribute('uv');
      for (let j = 0; j < p.count; j++) {
        pos[(o + j) * 3] = p.getX(j);
        pos[(o + j) * 3 + 1] = p.getY(j);
        pos[(o + j) * 3 + 2] = p.getZ(j);
        if (n) {
          nor[(o + j) * 3] = n.getX(j);
          nor[(o + j) * 3 + 1] = n.getY(j);
          nor[(o + j) * 3 + 2] = n.getZ(j);
        }
        if (u) {
          uv[(o + j) * 2] = u.getX(j);
          uv[(o + j) * 2 + 1] = u.getY(j);
        }
        if (hasColor) {
          const c = g.getAttribute('color');
          col[(o + j) * 3] = c.getX(j);
          col[(o + j) * 3 + 1] = c.getY(j);
          col[(o + j) * 3 + 2] = c.getZ(j);
        }
      }
      o += p.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (hasColor) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  };

  // Smoothstep profile function helper: returns radius (or value) along t
  U.piecewise = function (arr) {
    // arr: [[t, value], ...]
    return function (t) {
      if (t <= arr[0][0]) return arr[0][1];
      for (let i = 0; i < arr.length - 1; i++) {
        const a = arr[i],
          b = arr[i + 1];
        if (t <= b[0]) {
          const k = U.smoothstep(a[0], b[0], t);
          return U.lerp(a[1], b[1], k);
        }
      }
      return arr[arr.length - 1][1];
    };
  };

  global.GUtil = U;
})(window);
