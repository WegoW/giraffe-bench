/* Procedural canvas textures: giraffe coat patterns, savanna ground, dust and bark. */
(function (global) {
  'use strict';

  const U = global.GUtil;
  const T = {};

  // ----- periodic value noise for tileable textures -----
  function makePeriodicNoise(seed) {
    const rng = U.mulberry32(seed);
    const grid = new Float32Array(256 * 256);
    for (let i = 0; i < grid.length; i++) grid[i] = rng();
    function pnoise(x, y, period) {
      const xi = Math.floor(x),
        yi = Math.floor(y);
      const xf = x - xi,
        yf = y - yi;
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      const x0 = U.mod(xi, period),
        x1 = U.mod(xi + 1, period);
      const y0 = U.mod(yi, period),
        y1 = U.mod(yi + 1, period);
      const at = function (ix, iy) {
        return grid[(U.mod(iy, 256) | 0) * 256 + (U.mod(ix, 256) | 0)];
      };
      return U.lerp(U.lerp(at(x0, y0), at(x1, y0), u), U.lerp(at(x0, y1), at(x1, y1), u), v);
    }
    function fbm(x, y, period, octaves, gain) {
      let amp = 0.5,
        freq = 1,
        sum = 0,
        norm = 0;
      gain = gain === undefined ? 0.5 : gain;
      for (let o = 0; o < octaves; o++) {
        sum += amp * pnoise(x * freq, y * freq, period * freq);
        norm += amp;
        freq *= 2;
        amp *= gain;
      }
      return sum / norm;
    }
    return { pnoise: pnoise, fbm: fbm };
  }

  function canvasTexture(canvas, opts) {
    opts = opts || {};
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = !!opts.flipY;
    tex.wrapS = opts.wrapS === undefined ? THREE.RepeatWrapping : opts.wrapS;
    tex.wrapT = opts.wrapT === undefined ? THREE.RepeatWrapping : opts.wrapT;
    tex.anisotropy = Math.min(16, opts.anisotropy || window.GTxAniso || 8);
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (opts.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
    tex.needsUpdate = true;
    return tex;
  }
  T.canvasTexture = canvasTexture;

  // ============================================================
  // GIRAFFE COAT
  // ============================================================

  function paintGrain(ctx, w, h, seed, strength) {
    const n = makePeriodicNoise(seed + 77);
    const gw = 160, gh = 160;
    const c = U.canvas(gw, gh);
    const g = c.getContext('2d');
    const img = g.createImageData(gw, gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const nz = n.fbm((x / gw) * 24, (y / gh) * 24, 24, 3, 0.6);
        const val = Math.floor(128 + (nz - 0.5) * 255);
        const k = (y * gw + x) * 4;
        img.data[k] = val;
        img.data[k + 1] = val;
        img.data[k + 2] = val;
        img.data[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalAlpha = strength;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(c, 'repeat');
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function paintBase(ctx, w, h, rng, base, baseLight, baseDark, blotches) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < (blotches || 26); i++) {
      const x = rng() * w, y = rng() * h, r = U.rand(rng, w * 0.06, w * 0.22);
      const col = rng() < 0.5 ? baseLight : baseDark;
      for (let ox = -w; ox <= w; ox += w) {
        for (let oy = -h; oy <= h; oy += h) {
          if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue;
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          g.addColorStop(0, U.rgb(U.hexToRgb(col), 1));
          g.addColorStop(1, U.rgb(U.hexToRgb(col), 0));
          ctx.globalAlpha = 0.26;
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  const COAT = {
    base: '#d7be96',
    baseLight: '#e0c9a2',
    baseDark: '#bda37b',
    patches: [
      [108, 63, 38],   // warm chestnut
      [97, 55, 33],    // deep russet
      [119, 71, 44],   // tawny chestnut
      [89, 51, 32],    // dark umber
      [114, 67, 41],
      [103, 59, 36]
    ]
  };
  T.COAT = COAT;

  // Voronoi-based giraffe coat: irregular rounded polygons separated by cream channels.
  // Canvas x = along the body part. Canvas y = around the circumference, or top -> bottom for legs.
  // opts: { w,h,seed,cols,rows,wrapY,palette,base,baseLight,baseDark,gap,corner,jitter,
  //         skip(xn,yn,col,row)->probability, sizeAt(xn,yn)->scale, blotches, extra(ctx,w,h,rng) }
  T.makeCoatTexture = function (opts) {
    const w = opts.w, h = opts.h;
    const rng = U.mulberry32(opts.seed);
    const c = U.canvas(w, h);
    const ctx = c.getContext('2d');
    paintBase(ctx, w, h, rng, opts.base || COAT.base, opts.baseLight || COAT.baseLight, opts.baseDark || COAT.baseDark, opts.blotches);
    // warm low-frequency variation in the base coat
    {
      const n = makePeriodicNoise(opts.seed + 13);
      const gw = 128, gh = 128;
      const gc = U.canvas(gw, gh);
      const g = gc.getContext('2d');
      const img = g.createImageData(gw, gh);
      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          const v = n.fbm((x / gw) * 5, (y / gh) * 4, 5, 3, 0.55);
          const k = (y * gw + x) * 4;
          img.data[k] = 150; img.data[k + 1] = 104; img.data[k + 2] = 62;
          img.data[k + 3] = Math.max(0, (v - 0.48) * 220);
        }
      }
      g.putImageData(img, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = ctx.createPattern(gc, 'repeat');
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    const cols = opts.cols, rows = opts.rows;
    const dx = w / cols, dy = h / rows;
    const cellSpan = Math.max(dx, dy);
    const wrapY = opts.wrapY !== false;
    const jitter = opts.jitter === undefined ? 0.36 : opts.jitter;
    const gap = opts.gap === undefined ? 7.0 : opts.gap;
    const corner = opts.corner === undefined ? 12.0 : opts.corner;
    const palette = opts.palette || COAT.patches;
    const skip = opts.skip || null;
    const sizeAt = opts.sizeAt || null;
    const nd = Math.min(dx, Math.sqrt((dx * dx) / 4 + dy * dy));

    // ---- sites on a jittered hex lattice ----
    const sites = [];
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const xn0 = U.mod((col + 0.5 + (r % 2) * 0.5) / cols, 1);
        const yn0 = (r + 0.5) / rows;
        let x = (col + 0.5 + (r % 2) * 0.5) * dx + U.rand(rng, -jitter, jitter) * dx;
        let y = (r + 0.5) * dy + U.rand(rng, -jitter, jitter) * dy * 0.86;
        x = U.mod(x, w);
        if (wrapY) y = U.mod(y, h);
        else y = U.clamp(y, 2, h - 2);
        const keep = skip ? rng() <= skip(xn0, yn0, col, r) : true;
        const size = (sizeAt ? sizeAt(xn0, yn0) : 1) * U.rand(rng, 0.87, 1.045);
        const pal = U.pick(rng, palette);
        const ph = [rng() * 6.283, rng() * 6.283, rng() * 6.283, rng() * 6.283];
        sites.push({ x: x, y: y, keep: keep, size: size, pal: pal, ph: ph, rngSeed: rng() });
      }
    }

    // ---- half-plane clipping for Voronoi cells ----
    function clip(poly, ax, ay, nx, ny) {
      const out = [];
      const n = poly.length;
      if (!n) return out;
      let prev = poly[n - 1];
      let prevD = (prev[0] - ax) * nx + (prev[1] - ay) * ny;
      for (let i = 0; i < n; i++) {
        const cur = poly[i];
        const curD = (cur[0] - ax) * nx + (cur[1] - ay) * ny;
        if (curD <= 0) {
          if (prevD > 0) {
            const t = prevD / (prevD - curD);
            out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
          }
          out.push(cur);
        } else if (prevD <= 0) {
          const t = prevD / (prevD - curD);
          out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
        }
        prev = cur;
        prevD = curD;
      }
      return out;
    }

    function roundedPath(poly, rPx) {
      const n = poly.length;
      if (n < 3) return false;
      ctx.beginPath();
      const ts = [];
      for (let i = 0; i < n; i++) {
        const p = poly[(i + n - 1) % n], v = poly[i], q = poly[(i + 1) % n];
        const l1 = Math.hypot(p[0] - v[0], p[1] - v[1]);
        const l2 = Math.hypot(q[0] - v[0], q[1] - v[1]);
        ts.push(Math.min(0.42, rPx / Math.max(1, Math.min(l1, l2))));
      }
      function corner(i) {
        const p = poly[(i + n - 1) % n], v = poly[i], q = poly[(i + 1) % n];
        return {
          ax: v[0] + (p[0] - v[0]) * ts[i], ay: v[1] + (p[1] - v[1]) * ts[i],
          bx: v[0] + (q[0] - v[0]) * ts[i], by: v[1] + (q[1] - v[1]) * ts[i],
          vx: v[0], vy: v[1]
        };
      }
      // start at midpoint between the incoming corner segment of vertex 0 and previous vertex
      const c0 = corner(0), cLast = corner(n - 1);
      ctx.moveTo((cLast.vx * 0 + c0.ax + cLast.ax) / 2, (c0.ay + cLast.ay) / 2);
      for (let i = 0; i < n; i++) {
        const ci = corner(i);
        ctx.lineTo(ci.ax, ci.ay);
        ctx.quadraticCurveTo(ci.vx, ci.vy, ci.bx, ci.by);
        const next = corner((i + 1) % n);
        ctx.lineTo(next.ax, next.ay);
      }
      ctx.closePath();
      return true;
    }

    const B = cellSpan * 3.2;
    const neighLimit = cellSpan * 3.6;
    const shiftsX = [-w, 0, w];
    const shiftsY = wrapY ? [-h, 0, h] : [0];

    for (let si = 0; si < sites.length; si++) {
      const s = sites[si];
      if (!s.keep) continue;
      // Voronoi cell around s using replicated neighbours
      let poly = [[s.x - B, s.y - B], [s.x + B, s.y - B], [s.x + B, s.y + B], [s.x - B, s.y + B]];
      for (let sj = 0; sj < sites.length; sj++) {
        const o = sites[sj];
        for (let sx = 0; sx < 3; sx++) {
          for (let sy = 0; sy < shiftsY.length; sy++) {
            if (sj === si && sx === 1 && sy === (wrapY ? 1 : 0)) continue;
            const qx = o.x + shiftsX[sx], qy = o.y + shiftsY[sy];
            const ox = qx - s.x, oy = qy - s.y;
            const od = Math.hypot(ox, oy);
            if (od < 0.0001 || od > neighLimit) continue;
            const mx = (s.x + qx) / 2, my = (s.y + qy) / 2;
            poly = clip(poly, mx, my, ox, oy);
            if (poly.length < 3) break;
          }
          if (poly.length < 3) break;
        }
        if (poly.length < 3) break;
      }
      if (poly.length < 3) continue;

      // centroid
      let cx = 0, cy = 0, area = 0;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const f = a[0] * b[1] - b[0] * a[1];
        area += f; cx += (a[0] + b[0]) * f; cy += (a[1] + b[1]) * f;
      }
      area *= 0.5;
      cx /= 6 * area; cy /= 6 * area;
      area = Math.abs(area);

      const sizeK = U.clamp(s.size, 0.2, 1.2);
      const rIn = Math.sqrt(area / Math.PI);
      const insetPx = gap * 0.5 + (1 - Math.min(1, sizeK)) * nd * 0.46;
      let scale = Math.max(0.2, 1 - insetPx / Math.max(4, rIn));
      // small organic asymmetry
      const offX = (U.fract(s.rngSeed * 7.3) - 0.5) * nd * 0.08;
      const offY = (U.fract(s.rngSeed * 13.7) - 0.5) * nd * 0.08;
      const shrunk = poly.map(function (p) {
        const ang = Math.atan2(p[1] - cy, p[0] - cx);
        const wob = 1 + 0.034 * Math.sin(3 * ang + s.ph[0]) + 0.026 * Math.sin(5 * ang + s.ph[1]) + 0.018 * Math.sin(8 * ang + s.ph[2] + s.rngSeed * 9);
        return [cx + (p[0] - cx) * scale * wob + offX, cy + (p[1] - cy) * scale * wob + offY];
      });
      const ccx = cx + offX, ccy = cy + offY;
      const pal = s.pal;
      const light = 'rgb(' + Math.min(255, pal[0] + 26) + ',' + Math.min(255, pal[1] + 18) + ',' + Math.min(255, pal[2] + 12) + ')';
      const mid = 'rgb(' + pal[0] + ',' + pal[1] + ',' + pal[2] + ')';
      const dark = 'rgb(' + Math.round(pal[0] * 0.72) + ',' + Math.round(pal[1] * 0.67) + ',' + Math.round(pal[2] * 0.63) + ')';
      const rr = Math.sqrt(area) * 0.5;

      for (let tx = 0; tx < 3; tx++) {
        for (let ty = 0; ty < shiftsY.length; ty++) {
          const ox = shiftsX[tx], oy = shiftsY[ty];
          const gx = ccx + ox, gy = ccy + oy;
          if (gx + rr * 1.8 < 0 || gx - rr * 1.8 > w || gy + rr * 1.8 < 0 || gy - rr * 1.8 > h) continue;
          const shifted = shrunk.map(function (p) { return [p[0] + ox, p[1] + oy]; });
          if (!roundedPath(shifted, corner)) continue;
          // gradient: lighter toward the upper-left, deeper at the lower-right edge
          const grad = ctx.createRadialGradient(gx - rr * 0.30, gy - rr * 0.36, rr * 0.06, gx, gy, rr * 1.22);
          grad.addColorStop(0, light);
          grad.addColorStop(0.48, mid);
          grad.addColorStop(1, dark);
          ctx.globalAlpha = 0.975;
          ctx.fillStyle = grad;
          ctx.fill();
          // mottled interior
          ctx.save();
          ctx.clip();
          for (let m = 0; m < 3; m++) {
            const mxx = gx + (U.fract(s.ph[m] * 1.37 + m * 0.31) - 0.5) * rr * 1.25;
            const myy = gy + (U.fract(s.ph[m] * 2.11 + m * 0.73) - 0.5) * rr * 1.25;
            const mr = rr * U.fract(s.ph[(m + 1) % 3] * 3.3 + 0.2) * 0.55 + rr * 0.18;
            const mg = ctx.createRadialGradient(mxx, myy, 0, mxx, myy, mr);
            const darkBlob = m % 2 === 0;
            mg.addColorStop(0, darkBlob ? 'rgba(54,28,12,0.20)' : 'rgba(255,214,160,0.12)');
            mg.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = mg;
            ctx.fillRect(gx - rr * 1.6, gy - rr * 1.6, rr * 3.2, rr * 3.2);
          }
          ctx.restore();
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = 'rgba(64,34,16,0.55)';
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    }

    // grain and fine hair strokes
    paintGrain(ctx, w, h, opts.seed, opts.grain === undefined ? 0.24 : opts.grain);
    if (opts.extra) opts.extra(ctx, w, h, rng);
    return canvasTexture(c, { anisotropy: window.GTxAniso || 8 });
  };

  function hairStrokes(ctx, w, h, rng, count, lightA, darkA) {
    for (let i = 0; i < count; i++) {
      const x = rng() * w, y = rng() * h, l = 2 + rng() * 6;
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(255,238,205,' + (lightA || 0.06) + ')' : 'rgba(58,32,14,' + (darkA || 0.055) + ')';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rng() - 0.5) * 2.5, y + l * 0.5, x + (rng() - 0.5) * 3, y + l);
      ctx.stroke();
    }
  }

  T.makeTrunkTexture = function () {
    return T.makeCoatTexture({
      w: 768,
      h: 1024,
      seed: 101,
      cols: 9,
      rows: 10,
      base: '#d5bc93',
      baseLight: '#dec7a0',
      baseDark: '#bca179',
      gap: 4.6,
      corner: 12,
      jitter: 0.41,
      blotches: 34,
      sizeAt: function (x, y) {
        // slightly larger plates over the barrel, a little tighter near the tail and chest
        return 0.9 + 0.14 * Math.sin(y * Math.PI);
      },
      extra: function (ctx, w, h, rng) {
        hairStrokes(ctx, w, h, rng, 3600, 0.07, 0.06);
        // dappled tone: warm light along the top of the back (v≈0.5 -> y≈h/2)
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(74,48,28,0.24)');
        g.addColorStop(0.12, 'rgba(74,48,28,0.05)');
        g.addColorStop(0.45, 'rgba(255,236,200,0.05)');
        g.addColorStop(0.55, 'rgba(255,236,200,0.05)');
        g.addColorStop(0.88, 'rgba(74,48,28,0.05)');
        g.addColorStop(1, 'rgba(74,48,28,0.24)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    });
  };

  T.makeNeckTexture = function () {
    return T.makeCoatTexture({
      w: 768,
      h: 640,
      seed: 211,
      cols: 9,
      rows: 6,
      base: '#d6bd94',
      baseLight: '#dfc8a1',
      baseDark: '#bda27a',
      gap: 4.4,
      corner: 11,
      jitter: 0.41,
      blotches: 26,
      sizeAt: function (x, y) {
        // grand plates low on the neck, subtly smaller toward the head
        return 1.04 - 0.2 * x;
      },
      skip: function (x, y) {
        // a couple of naturally open cream plates on the throat seam
        return (y < 0.05 || y > 0.95) ? 0.14 : 1;
      },
      extra: function (ctx, w, h, rng) {
        hairStrokes(ctx, w, h, rng, 2600, 0.065, 0.055);
        // mane side slightly deeper in tone
        const g = ctx.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, 'rgba(70,44,26,0.22)');
        g.addColorStop(0.1, 'rgba(70,44,26,0.0)');
        g.addColorStop(0.9, 'rgba(70,44,26,0.0)');
        g.addColorStop(1, 'rgba(70,44,26,0.22)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
    });
  };

  T.makeHeadTexture = function () {
    return T.makeCoatTexture({
      w: 512,
      h: 512,
      seed: 307,
      cols: 6,
      rows: 6,
      base: '#d8bf96',
      baseLight: '#e0c9a2',
      baseDark: '#bfa47c',
      gap: 4.0,
      corner: 9,
      jitter: 0.39,
      blotches: 18,
      skip: function (x, y) {
        if (x > 0.66) return 0;
        if (x > 0.5) return 0.3 + (x - 0.5) * 1.4;
        // keep a little open ground around the eye line
        if (x > 0.2 && x < 0.33 && (Math.abs(y - 0.25) < 0.045 || Math.abs(y - 0.75) < 0.045)) return 0.1;
        return 1;
      },
      sizeAt: function (x, y) {
        return 1.0 - 0.42 * x;
      },
      extra: function (ctx, w, h, rng) {
        // pale, soft muzzle
        const g = ctx.createLinearGradient(w * 0.68, 0, w, 0);
        g.addColorStop(0, 'rgba(236,216,184,0)');
        g.addColorStop(0.6, 'rgba(224,201,166,0.5)');
        g.addColorStop(1, 'rgba(196,163,126,0.82)');
        ctx.fillStyle = g;
        ctx.fillRect(w * 0.68, 0, w * 0.32, h);
        // velvety dark nose smudge at the very tip
        const g2 = ctx.createLinearGradient(w * 0.94, 0, w, 0);
        g2.addColorStop(0, 'rgba(74,48,36,0)');
        g2.addColorStop(1, 'rgba(66,42,32,0.55)');
        ctx.fillStyle = g2;
        ctx.fillRect(w * 0.94, 0, w * 0.06, h);
        hairStrokes(ctx, w, h, rng, 1800, 0.08, 0.055);
      }
    });
  };

  // Legs: canvas y = top (proximal) -> bottom (distal). Plates thin out and shrink toward the hooves.
  T.makeLegTexture = function (kind, seed) {
    const upper = kind === 'upper';
    const w = upper ? 512 : 384, h = upper ? 768 : 768;
    const sd = seed || (upper ? 411 : 523);
    return T.makeCoatTexture({
      w: w,
      h: h,
      seed: sd,
      cols: upper ? 5 : 5,
      rows: upper ? 7 : 8,
      base: upper ? '#d2b98f' : '#d7bf97',
      baseLight: upper ? '#dcc49d' : '#dfc9a2',
      baseDark: upper ? '#b99e76' : '#c3aa82',
      gap: upper ? 4.8 : 4.0,
      corner: upper ? 10 : 8,
      jitter: 0.42,
      wrapY: false,
      blotches: upper ? 16 : 10,
      skip: function (x, y) {
        // y=0 top -> y=1 fetlock
        if (upper) {
          if (y < 0.8) return 1.0 - 0.12 * y;
          return 0.9 - (y - 0.8) * 3.8;
        }
        // lower legs: creamy with a few faint flecks near the knee, almost plain below
        return 0.3 * Math.pow(1 - y, 2.8) + 0.025;
      },
      sizeAt: function (x, y) {
        return upper ? 1.0 - 0.36 * Math.pow(y, 1.15) : Math.max(0.28, 0.85 - 1.1 * y);
      },
      extra: function (ctx, w, h, rng) {
        const g = ctx.createLinearGradient(0, 0, 0, h);
        if (upper) {
          g.addColorStop(0, 'rgba(64,40,20,0.18)');
          g.addColorStop(0.3, 'rgba(64,40,20,0.02)');
          g.addColorStop(0.72, 'rgba(244,228,196,0)');
          g.addColorStop(1, 'rgba(244,228,196,0.5)');
        } else {
          g.addColorStop(0, 'rgba(240,224,194,0.0)');
          g.addColorStop(0.45, 'rgba(244,230,206,0.2)');
          g.addColorStop(1, 'rgba(247,236,216,0.62)');
        }
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        hairStrokes(ctx, w, h, rng, upper ? 1500 : 1000, 0.075, 0.05);
      }
    });
  };

  // Small spotted texture for joint knobs (spherical UVs).
  T.makeJointTexture = function (seed, base, density) {
    return T.makeCoatTexture({
      w: 256,
      h: 256,
      seed: seed,
      cols: 3,
      rows: 4,
      base: base || '#d8c098',
      baseLight: '#e0caa4',
      baseDark: '#bfa57e',
      gap: 3.8,
      corner: 8,
      jitter: 0.34,
      blotches: 8,
      skip: function () {
        return density === undefined ? 0.5 : density;
      },
      sizeAt: function () {
        return 0.82;
      }
    });
  };

  // ============================================================
  // SAVANNA GROUND
  // ============================================================
  T.makeGroundTexture = function () {
    const S = 1024;
    const c = U.canvas(S, S);
    const ctx = c.getContext('2d');
    const n = makePeriodicNoise(9001);
    const n2 = makePeriodicNoise(9002);
    const img = ctx.createImageData(S, S);
    const pal = {
      dry: U.hexToRgb('#c9aa69'),
      gold: U.hexToRgb('#d8ba79'),
      pale: U.hexToRgb('#e0c589'),
      olive: U.hexToRgb('#97905b'),
      earth: U.hexToRgb('#b09163'),
      green: U.hexToRgb('#858556'),
      dark: U.hexToRgb('#8c764e')
    };
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const m1 = n.fbm(u * 4, v * 4, 4, 4, 0.55);
        const m2 = n2.fbm(u * 8, v * 8, 8, 4, 0.58);
        const m3 = n.fbm(u * 16 + 3.7, v * 16 + 1.3, 16, 3, 0.55);
        const fine = n2.pnoise(u * 96, v * 96, 96);
        let col = U.mixRgb(pal.olive, pal.dry, U.smoothstep(0.34, 0.64, m1));
        col = U.mixRgb(col, pal.gold, U.smoothstep(0.42, 0.72, m2) * 0.85);
        col = U.mixRgb(col, pal.pale, U.smoothstep(0.58, 0.82, m3) * 0.55);
        col = U.mixRgb(col, pal.earth, U.smoothstep(0.62, 0.86, 1 - m1) * 0.5);
        col = U.mixRgb(col, pal.green, U.smoothstep(0.56, 0.82, n.fbm(u * 6 + 3.1, v * 6 + 1.7, 6, 3, 0.5)) * 0.35);
        const grain = (fine - 0.5) * 30 + (n2.fbm(u * 120, v * 120, 120, 2, 0.5) - 0.5) * 36;
        const k = (y * S + x) * 4;
        img.data[k] = U.clamp(col[0] + grain, 0, 255);
        img.data[k + 1] = U.clamp(col[1] + grain * 0.92, 0, 255);
        img.data[k + 2] = U.clamp(col[2] + grain * 0.7, 0, 255);
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const rng = U.mulberry32(771);
    // soft tonal patches (wrapped)
    for (let i = 0; i < 30; i++) {
      const x = rng() * S, y = rng() * S, r = U.rand(rng, 40, 150);
      const col = rng() < 0.45 ? 'rgba(226,205,150,0.22)' : (rng() < 0.5 ? 'rgba(105,105,64,0.17)' : 'rgba(164,132,88,0.2)');
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          const rgb = col.match(/[\d.]+/g);
          g.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + rgb[3] + ')');
          g.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    }
    // short grass flecks & seed specks — kept small so distant mipmaps stay smooth
    const fleckCols = ['#e2ca8c', '#c8ad70', '#a49a63', '#888453', '#eed69c', '#b59a62', '#797448'];
    for (let i = 0; i < 7000; i++) {
      const x = rng() * S, y = rng() * S, r = U.rand(rng, 0.7, 2.3);
      const dx = U.rand(rng, -2.2, 2.2), dy = U.rand(rng, -2.6, 2.6);
      ctx.strokeStyle = U.pick(rng, fleckCols);
      ctx.globalAlpha = U.rand(rng, 0.14, 0.34);
      ctx.lineWidth = U.rand(rng, 0.6, 1.2);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // dry tufts (tiny rosettes) and pebbles
    for (let i = 0; i < 520; i++) {
      const x = rng() * S, y = rng() * S, len = U.rand(rng, 2.5, 6.5);
      const col = rng() < 0.5 ? 'rgba(99,96,58,0.42)' : 'rgba(226,204,150,0.42)';
      for (let b = 0; b < 4; b++) {
        const a = -Math.PI / 2 + (b - 1.5) * 0.45 + U.rand(rng, -0.2, 0.2);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 160; i++) {
      const x = rng() * S, y = rng() * S, r = U.rand(rng, 1.0, 3.2);
      ctx.fillStyle = rng() < 0.5 ? 'rgba(108,92,70,0.5)' : 'rgba(204,186,152,0.45)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.7, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    paintGrain(ctx, S, S, 9003, 0.2);
    return canvasTexture(c, { anisotropy: window.GTxAniso || 16, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
  };

  // Dusty track overlay with feathered, noisy edges (alpha texture).
  T.makeDirtTexture = function () {
    const W = 1024, H = 512;
    const c = U.canvas(W, H);
    const ctx = c.getContext('2d');
    const n = makePeriodicNoise(5005);
    const n2 = makePeriodicNoise(5006);
    const img = ctx.createImageData(W, H);
    const colA = U.hexToRgb('#b89565'),
      colB = U.hexToRgb('#9d7f58'),
      colC = U.hexToRgb('#cba978'),
      colD = U.hexToRgb('#876a49');
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const u = x / W, v = y / H;
        const low = n.fbm(u * 4, v * 3 + 0.3, 4, 3, 0.55);
        const mid = n2.fbm(u * 12, v * 6, 12, 4, 0.58);
        const fine = n2.pnoise(u * 96, v * 48, 96);
        let col = U.mixRgb(colB, colA, U.smoothstep(0.3, 0.68, mid));
        col = U.mixRgb(col, colC, U.smoothstep(0.55, 0.82, low) * 0.7);
        col = U.mixRgb(col, colD, U.smoothstep(0.62, 0.82, 1 - mid) * 0.4);
        const grain = (fine - 0.5) * 30;
        const k = (y * W + x) * 4;
        img.data[k] = U.clamp(col[0] + grain, 0, 255);
        img.data[k + 1] = U.clamp(col[1] + grain * 0.9, 0, 255);
        img.data[k + 2] = U.clamp(col[2] + grain * 0.72, 0, 255);
        const dy = Math.abs(v - 0.5) * 2;
        const edgeNoise = (n.fbm(u * 5, v * 2 + 7, 5, 3, 0.5) - 0.5) * 0.34;
        const a = 1 - U.smoothstep(0.36 + edgeNoise, 0.9 + edgeNoise, dy);
        // broken, patchy earth so grass shows through
        const patch = 0.22 + 0.56 * U.smoothstep(0.34, 0.7, low * 0.62 + mid * 0.38);
        img.data[k + 3] = 255 * U.clamp(a * patch, 0, 1);
      }
    }
    ctx.putImageData(img, 0, 0);
    const rng = U.mulberry32(611);
    for (let i = 0; i < 360; i++) {
      const x = rng() * W, y = H * 0.5 + (rng() - 0.5) * H * 0.62;
      const rx = U.rand(rng, 1.0, 3.8), ry = rx * U.rand(rng, 0.35, 0.8);
      ctx.fillStyle = rng() < 0.55 ? 'rgba(86,64,44,0.3)' : 'rgba(224,196,152,0.3)';
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = canvasTexture(c, { anisotropy: window.GTxAniso || 16, flipY: true });
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  T.makeDustTexture = function () {
    const S = 128;
    const c = U.canvas(S, S);
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,242,218,0.85)');
    g.addColorStop(0.35, 'rgba(238,214,176,0.45)');
    g.addColorStop(0.7, 'rgba(214,188,150,0.14)');
    g.addColorStop(1, 'rgba(210,180,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    const rng = U.mulberry32(88);
    for (let i = 0; i < 40; i++) {
      const x = S / 2 + (rng() - 0.5) * S * 0.6,
        y = S / 2 + (rng() - 0.5) * S * 0.6,
        r = U.rand(rng, 4, 16);
      const gg = ctx.createRadialGradient(x, y, 0, x, y, r);
      gg.addColorStop(0, 'rgba(255,240,215,0.07)');
      gg.addColorStop(1, 'rgba(255,240,215,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    return tex;
  };

  T.makeBarkTexture = function () {
    const W = 256,
      H = 512;
    const c = U.canvas(W, H);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#5b4938';
    ctx.fillRect(0, 0, W, H);
    const rng = U.mulberry32(313);
    for (let i = 0; i < 90; i++) {
      const x = rng() * W;
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(32,25,19,0.45)' : 'rgba(140,116,88,0.28)';
      ctx.lineWidth = U.rand(rng, 1, 5);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      let cx = x;
      for (let y = 0; y <= H; y += 32) {
        cx += (rng() - 0.5) * 16;
        ctx.lineTo(cx, y);
      }
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = rng() * W,
        y = rng() * H;
      ctx.fillStyle = rng() < 0.5 ? 'rgba(160,136,104,0.20)' : 'rgba(26,20,15,0.28)';
      ctx.beginPath();
      ctx.ellipse(x, y, U.rand(rng, 3, 12), U.rand(rng, 6, 22), (rng() - 0.5) * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    paintGrain(ctx, W, H, 314, 0.25);
    return canvasTexture(c, { anisotropy: 4 });
  };

  // Feathery acacia leaf spray for canopy cards (alpha-tested).
  T.makeLeafSprayTexture = function () {
    const S = 128;
    const c = U.canvas(S, S);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const rng = U.mulberry32(8081);
    const cols = ['#8f9b5e', '#768650', '#a3a86a', '#657549', '#b2ad72', '#84905a'];
    for (let i = 0; i < 95; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.62) * 48;
      const x = 64 + Math.cos(a) * rad, y = 64 + Math.sin(a) * rad * 0.92;
      const len = U.rand(rng, 7, 14), w = len * U.rand(rng, 0.28, 0.42);
      const ang = a + (rng() - 0.5) * 2.2;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = U.pick(rng, cols);
      ctx.globalAlpha = U.rand(rng, 0.82, 1.0);
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.quadraticCurveTo(0, -w, len / 2, 0);
      ctx.quadraticCurveTo(0, w, -len / 2, 0);
      ctx.fill();
      ctx.restore();
    }
    // a few tiny twiglets
    ctx.strokeStyle = 'rgba(84,76,50,0.7)';
    for (let i = 0; i < 6; i++) {
      const a = rng() * 6.283;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 40);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, window.GTxAniso || 4);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  // Fine fur-grain bump map for the coat.
  T.makeCoatBumpTexture = function () {
    const S = 256;
    const c = U.canvas(S, S);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, S, S);
    const rng = U.mulberry32(6161);
    for (let i = 0; i < 5200; i++) {
      const x = rng() * S, y = rng() * S;
      const len = U.rand(rng, 3, 10), ang = Math.PI / 2 + U.rand(rng, -0.55, 0.55);
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len;
      const bright = rng() < 0.5;
      ctx.strokeStyle = bright ? 'rgba(255,255,255,' + U.rand(rng, 0.08, 0.22) + ')' : 'rgba(0,0,0,' + U.rand(rng, 0.08, 0.22) + ')';
      ctx.lineWidth = U.rand(rng, 0.6, 1.2);
      for (let ox = -S; ox <= S; ox += S) {
        for (let oy = -S; oy <= S; oy += S) {
          const px = x + ox, py = y + oy;
          if (px + dx < -4 || px - dx > S + 4 || py + dy < -4 || py - dy > S + 4) continue;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.quadraticCurveTo(px + dx * 0.5 + (rng() - 0.5) * 2, py + dy * 0.5, px + dx, py + dy);
          ctx.stroke();
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
    tex.anisotropy = Math.min(8, window.GTxAniso || 4);
    tex.needsUpdate = true;
    return tex;
  };

  // Greyscale tileable detail map used to sharpen the ground under the main albedo.
  T.makeGroundDetailTexture = function () {
    const S = 256;
    const c = U.canvas(S, S);
    const ctx = c.getContext('2d');
    const n = makePeriodicNoise(4242);
    const n2 = makePeriodicNoise(4243);
    const img = ctx.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const a = n.fbm(u * 8, v * 8, 8, 4, 0.55);
        const b = n2.fbm(u * 40, v * 40, 40, 2, 0.5);
        const val = U.clamp(0.5 + (a - 0.5) * 1.25 + (b - 0.5) * 0.7, 0, 1);
        const k = (y * S + x) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = val * 255;
        img.data[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // sparse dry blades baked into the detail map
    const rng = U.mulberry32(988);
    for (let i = 0; i < 900; i++) {
      const x = rng() * S, y = rng() * S;
      const len = U.rand(rng, 1.5, 4.5), ang = -Math.PI / 2 + U.rand(rng, -0.8, 0.8);
      ctx.strokeStyle = rng() < 0.5 ? 'rgba(255,255,255,0.28)' : 'rgba(20,20,20,0.24)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.flipY = false;
    tex.anisotropy = Math.min(16, window.GTxAniso || 8);
    tex.needsUpdate = true;
    return tex;
  };

  // Small equirectangular environment for glossy eyes and hooves (golden sky + warm earth).
  T.makeEnvTexture = function () {
    const W = 1024, H = 512;
    const c = U.canvas(W, H);
    const ctx = c.getContext('2d');
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.56);
    sky.addColorStop(0, '#2e5f9a');
    sky.addColorStop(0.45, '#7faed4');
    sky.addColorStop(0.82, '#ffd2a2');
    sky.addColorStop(1, '#ffc082');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.56);
    const grd = ctx.createLinearGradient(0, H * 0.54, 0, H);
    grd.addColorStop(0, '#b89364');
    grd.addColorStop(0.25, '#8e6f4d');
    grd.addColorStop(1, '#4e3c2c');
    ctx.fillStyle = grd;
    ctx.fillRect(0, H * 0.54, W, H * 0.46);
    // warm sun glow
    const sx = W * 0.63, sy = H * 0.24;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, 150);
    glow.addColorStop(0, 'rgba(255,250,235,1)');
    glow.addColorStop(0.07, 'rgba(255,236,200,0.98)');
    glow.addColorStop(0.24, 'rgba(255,180,110,0.55)');
    glow.addColorStop(1, 'rgba(255,150,90,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    // warm horizon band
    const band = ctx.createLinearGradient(0, H * 0.42, 0, H * 0.6);
    band.addColorStop(0, 'rgba(255,180,120,0)');
    band.addColorStop(0.5, 'rgba(255,178,110,0.45)');
    band.addColorStop(1, 'rgba(255,190,130,0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, H * 0.4, W, H * 0.22);
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  global.GTextures = T;
})(window);
