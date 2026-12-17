/* Procedural textures — everything is generated at runtime so the page works offline from file:// */
(function () {
  'use strict';
  const GT = (window.GT = window.GT || {});
  const TAU = Math.PI * 2;

  // ---------- random & math helpers ----------
  GT.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function hslToRgb(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }

  function hash2(ix, iy) {
    let n = (ix * 374761393 + iy * 668265263) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  }

  // ---------- reticulated giraffe coat (seamless toroidal Voronoi) ----------
  function makeCoatCanvas(opts) {
    const size = opts.size || 1024;
    const G = opts.grid;
    const rng = GT.mulberry32(opts.seed || 1);
    const palette = opts.palette;
    const jitter = opts.jitter ?? 0.38;
    const lineW = opts.lineWidth ?? 0.1;
    const lineCol = opts.lineColor || [243, 229, 204];
    const grain = opts.grain ?? 7;
    const warpA = opts.warp ?? 0.11;
    const edgeDark = opts.edgeDark ?? 0.2;

    // seeds: one jittered point per grid cell, toroidal
    const sx = new Float32Array(G * G), sy = new Float32Array(G * G);
    const cAr = new Float32Array(G * G), cAg = new Float32Array(G * G), cAb = new Float32Array(G * G);
    const cBr = new Float32Array(G * G), cBg = new Float32Array(G * G), cBb = new Float32Array(G * G);
    const phase = new Float32Array(G * G);
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const k = j * G + i;
        sx[k] = i + 0.5 + (rng() - 0.5) * 2 * jitter;
        sy[k] = j + 0.5 + (rng() - 0.5) * 2 * jitter;
        const p = palette[Math.floor(rng() * palette.length)];
        const hue = p[0] + (rng() - 0.5) * 7;
        const sat = p[1] + (rng() - 0.5) * 6;
        const lig = p[2] + (rng() - 0.5) * 5;
        const a = hslToRgb(hue, sat, lig * 0.9);
        const b = hslToRgb(hue + 2.5, sat + 2, lig * 1.08);
        cAr[k] = a[0]; cAg[k] = a[1]; cAb[k] = a[2];
        cBr[k] = b[0]; cBg[k] = b[1]; cBb[k] = b[2];
        phase[k] = rng() * TAU;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const inv = G / size;
    const aa = 0.014;
    // Palette / per-pixel loop
    for (let py = 0; py < size; py++) {
      const v0 = (py + 0.5) * inv;
      for (let px = 0; px < size; px++) {
        const u0 = (px + 0.5) * inv;
        // periodic smooth warp for organic, hand-drawn cell borders
        const w1 = Math.sin(TAU * u0 / G);
        const w2 = Math.sin(TAU * v0 / G);
        const wu = u0 + warpA * Math.sin((TAU * (2 * v0 + 0.5 * w1)) / G + 0.7) + warpA * 0.38 * Math.sin((TAU * (3 * u0 + v0)) / G + 1.9);
        const wv = v0 + warpA * Math.sin((TAU * (2 * u0 + 0.5 * w2)) / G + 2.1) + warpA * 0.38 * Math.cos((TAU * (u0 + 3 * v0)) / G + 0.4);

        const ci = Math.floor(wu), cj = Math.floor(wv);
        let f1 = 1e9, f2 = 1e9, k1 = 0, ox = 0, oy = 0;
        for (let dj = -1; dj <= 1; dj++) {
          const jj = cj + dj;
          const wj = ((jj % G) + G) % G;
          const syOff = jj - wj;
          for (let di = -1; di <= 1; di++) {
            const ii = ci + di;
            const wi = ((ii % G) + G) % G;
            const k = wj * G + wi;
            const dx = wu - (sx[k] + (ii - wi));
            const dy = wv - (sy[k] + syOff);
            const d = dx * dx + dy * dy;
            if (d < f1) {
              f2 = f1; f1 = d; k1 = k; ox = dx; oy = dy;
            } else if (d < f2) {
              f2 = d;
            }
          }
        }
        const d1 = Math.sqrt(f1), d2 = Math.sqrt(f2);
        const gap = d2 - d1; // 0 on boundary
        // 1 inside patch, 0 in cream line
        let patch = (gap - lineW) / aa;
        patch = patch < 0 ? 0 : patch > 1 ? 1 : patch;
        patch = patch * patch * (3 - 2 * patch);

        // patch mottling
        const ph = phase[k1];
        const mott = 0.5 + 0.5 * Math.sin(ph + ox * 2.9 + oy * 1.7) * Math.cos(oy * 3.4 - ox * 1.3 + ph * 0.6);
        let pr = cAr[k1] + (cBr[k1] - cAr[k1]) * mott;
        let pg = cAg[k1] + (cBg[k1] - cAg[k1]) * mott;
        let pb = cAb[k1] + (cBb[k1] - cAb[k1]) * mott;
        // slightly darker rim just inside the cream border
        let rim = (gap - lineW) / (lineW * 1.9);
        rim = rim < 0 ? 0 : rim > 1 ? 1 : rim;
        rim = 1 - rim;
        rim = rim * rim;
        const dk = 1 - edgeDark * rim;
        pr *= dk; pg *= dk; pb *= dk;

        // fine hair grain (non-periodic, reads as fur not tiling)
        const g = (hash2(px + 17, py + 31) - 0.5) * grain + (hash2(px * 3 + 7, py * 3 + 5) - 0.5) * grain * 0.45;
        // gentle large-scale warmth waves
        const wave = Math.sin(TAU * u0 / G + 0.4) * Math.sin(TAU * v0 / G + 1.1);
        const cr = lineCol[0] + wave * 5 + g * 0.7;
        const cg = lineCol[1] + wave * 4 + g * 0.65;
        const cb = lineCol[2] + wave * 3 + g * 0.6;

        const idx = (py * size + px) * 4;
        data[idx] = lerp(cr, pr + g, patch);
        data[idx + 1] = lerp(cg, pg + g, patch);
        data[idx + 2] = lerp(cb, pb + g * 0.9, patch);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  function canvasTexture(canvas, opts) {
    opts = opts || {};
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  }

  GT.makeCoatTextures = function () {
    // Reticulated coat: deep liver-chestnut polygons divided by a fine cream net.
    const retic = canvasTexture(makeCoatCanvas({
      size: 1024,
      grid: 5,
      seed: 23,
      jitter: 0.38,
      lineWidth: 0.062,
      lineColor: [208, 191, 164],
      grain: 10,
      warp: 0.105,
      edgeDark: 0.34,
      palette: [
        [10, 52, 26], [13, 55, 29], [16, 54, 31], [9, 48, 24],
        [14, 56, 28], [18, 52, 32], [12, 50, 27], [20, 53, 33]
      ]
    }));
    // Finer coat for head, ears and lower limbs: a little lighter and tawnier.
    const fine = canvasTexture(makeCoatCanvas({
      size: 1024,
      grid: 7,
      seed: 57,
      jitter: 0.37,
      lineWidth: 0.082,
      lineColor: [212, 198, 176],
      grain: 9,
      warp: 0.10,
      edgeDark: 0.24,
      palette: [
        [14, 48, 30], [17, 50, 33], [12, 45, 28], [19, 51, 35],
        [15, 47, 32], [21, 46, 36], [13, 50, 29], [18, 52, 34]
      ]
    }));
    // Fine, seamless fur grain used as a triplanar micro-bump on the coat.
    const furSize = 512;
    const fc = document.createElement('canvas');
    fc.width = fc.height = furSize;
    const fctx = fc.getContext('2d');
    const fimg = fctx.createImageData(furSize, furSize);
    const fd = fimg.data;
    for (let y = 0; y < furSize; y++) {
      const v = (y + 0.5) / furSize;
      for (let x = 0; x < furSize; x++) {
        const u = (x + 0.5) / furSize;
        const grain = fbm(u, v, 32, 32, 3, 4241, 0.58);
        const fiber = fbm(u, v, 128, 24, 3, 1709, 0.55);
        const speck = fbm(u, v, 64, 64, 2, 871, 0.5);
        let n = 0.5 + (grain - 0.5) * 1.0 + (fiber - 0.5) * 0.75 + (speck - 0.5) * 0.45;
        n = clamp(n, 0, 1);
        const idx = (y * furSize + x) * 4;
        fd[idx] = fd[idx + 1] = fd[idx + 2] = n * 255;
        fd[idx + 3] = 255;
      }
    }
    fctx.putImageData(fimg, 0, 0);
    const fur = new THREE.CanvasTexture(fc);
    fur.wrapS = fur.wrapT = THREE.RepeatWrapping;
    fur.colorSpace = THREE.NoColorSpace;
    fur.minFilter = THREE.LinearMipmapLinearFilter;
    fur.magFilter = THREE.LinearFilter;
    fur.generateMipmaps = true;
    return { retic, fine, fur };
  };

  // ---------- periodic value noise for ground ----------
  function hash3(ix, iy, seed) {
    let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967296;
  }
  function vnoise(x, y, px, py, seed) {
    // x,y in [0,1) tile coordinates, px/py integer periods
    const fx = x * px, fy = y * py;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const ax = ((x0 % px) + px) % px, ay = ((y0 % py) + py) % py;
    const bx = (ax + 1) % px, by = (ay + 1) % py;
    const v00 = hash3(ax, ay, seed), v10 = hash3(bx, ay, seed);
    const v01 = hash3(ax, by, seed), v11 = hash3(bx, by, seed);
    return lerp(lerp(v00, v10, sx), lerp(v01, v11, sx), sy);
  }
  function fbm(x, y, px, py, oct, seed, gain) {
    let amp = 1, sum = 0, norm = 0;
    gain = gain || 0.5;
    for (let o = 0; o < oct; o++) {
      sum += amp * vnoise(x, y, px * (1 << o), py * (1 << o), seed + o * 131);
      norm += amp;
      amp *= gain;
    }
    return sum / norm;
  }

  GT.makeGroundTextures = function () {
    // --- detail tile: sun-dried savanna turf. Soft soil/grass patches underneath,
    //     then thousands of short painterly grass strokes for crisp near-field detail. ---
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const earth = [142, 116, 82];
    const gold = [188, 160, 102];
    const olive = [128, 132, 82];
    const deep = [96, 106, 66];
    const dust = [172, 146, 104];
    for (let y = 0; y < size; y++) {
      const v = (y + 0.5) / size;
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size;
        const n1 = fbm(u, v, 4, 4, 4, 11, 0.52);
        const n2 = fbm(u, v, 7, 7, 4, 47, 0.55);
        const n3 = fbm(u, v, 5, 5, 3, 307, 0.5);
        const n4 = fbm(u, v, 24, 24, 2, 131, 0.55);
        const a1 = smoothstep(0.28, 0.66, n1);
        const a2 = smoothstep(0.42, 0.72, n2);
        const a3 = smoothstep(0.54, 0.78, n3);
        const aDust = smoothstep(0.52, 0.8, n1 * 0.5 + n2 * 0.5);

        let r = lerp(earth[0], gold[0], a1), g = lerp(earth[1], gold[1], a1), b = lerp(earth[2], gold[2], a1);
        r = lerp(r, olive[0], a2 * 0.58); g = lerp(g, olive[1], a2 * 0.58); b = lerp(b, olive[2], a2 * 0.58);
        r = lerp(r, deep[0], a3 * 0.38); g = lerp(g, deep[1], a3 * 0.38); b = lerp(b, deep[2], a3 * 0.38);
        r = lerp(r, dust[0], aDust * 0.24); g = lerp(g, dust[1], aDust * 0.24); b = lerp(b, dust[2], aDust * 0.24);
        const gr = (hash2(x + 5, y + 9) - 0.5) * 13 + (n4 - 0.5) * 15;
        const idx = (y * size + x) * 4;
        d[idx] = r + gr; d[idx + 1] = g + gr * 0.92; d[idx + 2] = b + gr * 0.8; d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // painterly grass strokes, tiled by wrapping across edges
    const rng = GT.mulberry32(7331);
    const sets = [
      [[204, 180, 120], [192, 168, 108], [214, 194, 138], [180, 156, 98], [222, 202, 144], [164, 142, 90]], // straw / gold
      [[128, 138, 82], [114, 128, 74], [146, 148, 90], [102, 116, 68], [156, 154, 96], [90, 106, 62]],      // olive
      [[158, 132, 92], [144, 120, 82], [174, 148, 106], [128, 104, 72], [112, 90, 64], [186, 162, 120]],    // earth
      [[86, 96, 62], [76, 86, 54], [100, 104, 66], [68, 80, 50], [112, 112, 72], [58, 70, 44]]              // deep green
    ];
    ctx.lineCap = 'round';
    const drawWrapped = (x, y, len, drawFn) => {
      const m = len + 6;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox * size, yy = y + oy * size;
          if (xx < -m || xx > size + m || yy < -m || yy > size + m) continue;
          drawFn(xx, yy);
        }
      }
    };
    // soft shadow strokes first
    for (let i = 0; i < 2600; i++) {
      const x = rng() * size, y = rng() * size;
      const len = 3 + rng() * 9, ang = rng() * TAU, bend = (rng() - 0.5) * len;
      const nx = -Math.sin(ang) * bend, ny = Math.cos(ang) * bend;
      ctx.strokeStyle = `rgba(35,30,20,${0.10 + rng() * 0.16})`;
      ctx.lineWidth = 0.9 + rng() * 2.0;
      ctx.beginPath();
      drawWrapped(x, y, len, (xx, yy) => {
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(xx + Math.cos(ang) * len * 0.5 + nx, yy + Math.sin(ang) * len * 0.5 + ny, xx + Math.cos(ang) * len, yy + Math.sin(ang) * len);
      });
      ctx.stroke();
    }
    // grass / straw strokes
    const nStrokes = 19000;
    for (let i = 0; i < nStrokes; i++) {
      const x = rng() * size, y = rng() * size;
      const pick = rng();
      const gi = pick < 0.52 ? 0 : pick < 0.76 ? 1 : pick < 0.90 ? 2 : 3;
      const set = sets[gi];
      const col = set[Math.floor(rng() * set.length)];
      const shade = 0.86 + rng() * 0.26;
      const len = 3 + rng() * (gi === 0 ? 11 : 8);
      const ang = rng() * TAU, bend = (rng() - 0.5) * len * 0.9;
      const nx = -Math.sin(ang) * bend, ny = Math.cos(ang) * bend;
      ctx.strokeStyle = `rgba(${Math.round(col[0] * shade)},${Math.round(col[1] * shade)},${Math.round(col[2] * shade)},${0.36 + rng() * 0.46})`;
      ctx.lineWidth = 0.8 + rng() * 1.9;
      ctx.beginPath();
      drawWrapped(x, y, len, (xx, yy) => {
        ctx.moveTo(xx, yy);
        ctx.quadraticCurveTo(xx + Math.cos(ang) * len * 0.5 + nx, yy + Math.sin(ang) * len * 0.5 + ny, xx + Math.cos(ang) * len, yy + Math.sin(ang) * len);
      });
      ctx.stroke();
    }
    // bright dry stalks
    for (let i = 0; i < 2200; i++) {
      const x = rng() * size, y = rng() * size;
      const len = 5 + rng() * 10, ang = rng() * TAU;
      ctx.strokeStyle = `rgba(234,214,164,${0.26 + rng() * 0.36})`;
      ctx.lineWidth = 0.8 + rng() * 0.9;
      ctx.beginPath();
      drawWrapped(x, y, len, (xx, yy) => {
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx + Math.cos(ang) * len, yy + Math.sin(ang) * len);
      });
      ctx.stroke();
    }
    const detail = canvasTexture(c, {});
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;

    // --- macro variation tile (linear multipliers around mid grey) ---
    const ms = 256;
    const mc = document.createElement('canvas');
    mc.width = mc.height = ms;
    const mctx = mc.getContext('2d');
    const mimg = mctx.createImageData(ms, ms);
    const md = mimg.data;
    for (let y = 0; y < ms; y++) {
      const v = (y + 0.5) / ms;
      for (let x = 0; x < ms; x++) {
        const u = (x + 0.5) / ms;
        const n = fbm(u, v, 3, 3, 4, 701, 0.55);
        const n2 = fbm(u, v, 7, 7, 3, 919, 0.5);
        const val = clamp(0.46 + (n - 0.5) * 0.85 + (n2 - 0.5) * 0.20, 0.22, 0.74);
        const idx = (y * ms + x) * 4;
        // neutral with a subtle warm/cool tint so large patches feel alive
        const warm = (n2 - 0.5) * 0.18;
        md[idx] = clamp(val + warm, 0, 1) * 255;
        md[idx + 1] = clamp(val * 0.99 + warm * 0.15, 0, 1) * 255;
        md[idx + 2] = clamp(val * 0.95 - warm * 0.45, 0, 1) * 255;
        md[idx + 3] = 255;
      }
    }
    mctx.putImageData(mimg, 0, 0);
    const macro = canvasTexture(mc, { linear: true });
    macro.wrapS = macro.wrapT = THREE.RepeatWrapping;
    return { detail, macro };
  };

  // ---------- equirectangular sky for image-based lighting ----------
  GT.makeEnvTexture = function (sunDir) {
    const w = 1024, h = 512;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const sd = sunDir.clone().normalize();
    const sunAz = Math.atan2(sd.z, sd.x);
    const sunEl = Math.asin(clamp(sd.y, -1, 1));
    const zenith = [66, 124, 182];
    const mid = [140, 188, 222];
    const horizon = [255, 232, 202];
    const haze = [236, 214, 180];
    const groundLo = [112, 96, 64];
    const groundHi = [84, 80, 52];
    for (let y = 0; y < h; y++) {
      const v = 1 - (y + 0.5) / h; // 0 bottom .. 1 top (matches canvas y down)
      const elev = (v - 0.5) * Math.PI;
      // equirect: v = asin(y)/PI + .5 => y = sin(elev)
      const sy = Math.sin(elev);
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const az = (u - 0.5) * TAU;
        const cx = Math.cos(elev) * Math.cos(az), cz = Math.cos(elev) * Math.sin(az), cy = sy;
        let r, g, b;
        if (cy >= 0) {
          const t1 = Math.pow(clamp(cy, 0, 1), 0.55);
          const t0 = smoothstep(0.0, 0.22, cy);
          // mid → zenith
          r = lerp(mid[0], zenith[0], t1); g = lerp(mid[1], zenith[1], t1); b = lerp(mid[2], zenith[2], t1);
          // horizon glow → mid
          r = lerp(horizon[0], r, t0); g = lerp(horizon[1], g, t0); b = lerp(horizon[2], b, t0);
        } else {
          const t = smoothstep(0.0, 0.35, -cy);
          r = lerp(haze[0], groundLo[0], t); g = lerp(haze[1], groundLo[1], t); b = lerp(haze[2], groundLo[2], t);
          if (-cy > 0.35) {
            const t2 = smoothstep(0.35, 0.9, -cy);
            r = lerp(r, groundHi[0], t2); g = lerp(g, groundHi[1], t2); b = lerp(b, groundHi[2], t2);
          }
        }
        // sun: angular distance
        const dot = clamp(cx * sd.x + cy * sd.y + cz * sd.z, -1, 1);
        const ang = Math.acos(dot);
        const glow1 = Math.exp(-ang * ang / 0.0028);       // tight halo
        const glow2 = Math.exp(-ang * ang / 0.05);         // broad warm halo
        const disk = smoothstep(0.035, 0.022, ang);
        r += 255 * (glow1 * 0.9 + glow2 * 0.35) + disk * 255;
        g += 238 * (glow1 * 0.85 + glow2 * 0.3) + disk * 238;
        b += 200 * (glow1 * 0.7 + glow2 * 0.2) + disk * 195;
        const idx = (y * w + x) * 4;
        d[idx] = clamp(r, 0, 255); d[idx + 1] = clamp(g, 0, 255); d[idx + 2] = clamp(b, 0, 255); d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  // ---------- soft round sprite for dust motes ----------
  GT.makeSoftDisc = function (size) {
    size = size || 64;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  // ---------- canopy leaf-cluster alpha mask (for feathery acacia canopies) ----------
  GT.makeLeafAlpha = function () {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, s, s);
    const rng = GT.mulberry32(99);
    ctx.fillStyle = '#fff';
    // clustered leaf sprays with gaps between them
    for (let k = 0; k < 11; k++) {
      const cx = rng() * s, cy = rng() * s;
      const n = 20 + Math.floor(rng() * 16);
      for (let i = 0; i < n; i++) {
        const a = rng() * TAU, d = Math.pow(rng(), 0.7) * 17;
        const x = (cx + Math.cos(a) * d * 1.3 + s) % s, y = (cy + Math.sin(a) * d + s) % s;
        const rx = 2.2 + rng() * 4.4, ry = 1.2 + rng() * 2.4, rot = rng() * Math.PI;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const xx = x + ox * s, yy = y + oy * s;
          if (xx < -8 || xx > s + 8 || yy < -8 || yy > s + 8) continue;
          ctx.beginPath();
          ctx.ellipse(xx, yy, rx, ry, rot, 0, TAU);
          ctx.fill();
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    return t;
  };
})();
