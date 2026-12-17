/* ==========================================================================
   GIRAFFA — a procedural savanna portrait
   One HTML file, a local copy of three.js, no server required.
   ========================================================================== */
(function () {
  'use strict';

  // --------------------------------------------------------------------------
  // Small utilities
  // --------------------------------------------------------------------------
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function bilinearNoise(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = hash2(xi, yi, seed);
    const b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed);
    const d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }

  function fbm(x, y, seed, octaves) {
    let sum = 0, amp = 0.5, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += bilinearNoise(x * freq, y * freq, seed + i * 17) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.03;
    }
    return sum / norm;
  }

  function canvas2D(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return { canvas: c, ctx: c.getContext('2d', { willReadFrequently: true }) };
  }

  function makeCanvasTexture(canvas, renderer, repeatX, repeatY) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX || 1, repeatY || 1);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  // --------------------------------------------------------------------------
  // Giraffe hide: a toroidal Voronoi field, painted like oak-leaf rosettes.
  // --------------------------------------------------------------------------
  function makeHideTexture(renderer) {
    const W = 1280, H = 1024;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x1a4f9c21);
    const cols = 8, rows = 7;
    const sites = [];

    // A toroidal, strongly jittered site field. The irregularity is the
    // difference between a giraffe and a net of hexagons.
    for (let gy = 0; gy < rows; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const sx = ((gx + 0.06 + rnd() * 0.88) / cols) * W;
        const sy = ((gy + 0.06 + rnd() * 0.88) / rows) * H;
        const warm = rnd();
        sites.push({
          x: sx,
          y: sy,
          r: lerp(89, 132, warm),
          g: lerp(57, 82, rnd()),
          b: lerp(30, 43, rnd()),
          phase: rnd() * TAU,
          fleck: rnd() * TAU,
          edgeTone: 0.8 + rnd() * 0.22
        });
      }
    }

    const img = ctx.createImageData(W, H);
    const data = img.data;
    const cream = [189, 161, 123];
    const nSites = sites.length;
    const cellSize = W / cols;
    let p = 0;

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let f1 = 1e12, f2 = 1e12, winner = 0;
        const ux = x / W;
        const uy = y / H;
        const warpX = Math.sin(uy * TAU * 3.0 + 0.7) * 17 +
          Math.sin(ux * TAU * 2.0 - uy * TAU * 5.0 + 2.1) * 9;
        const warpY = Math.sin(ux * TAU * 4.0 + 1.2) * 15 +
          Math.sin(ux * TAU * 5.0 + uy * TAU * 2.0 - 0.4) * 8;
        const wx = x + warpX;
        const wy = y + warpY;
        for (let i = 0; i < nSites; i++) {
          const s = sites[i];
          let dx = wx - s.x;
          let dy = wy - s.y;
          if (dx > W * 0.5) dx -= W; else if (dx < -W * 0.5) dx += W;
          if (dy > H * 0.5) dy -= H; else if (dy < -H * 0.5) dy += H;
          const d2 = dx * dx + dy * dy;
          if (d2 < f1) {
            f2 = f1;
            f1 = d2;
            winner = i;
          } else if (d2 < f2) {
            f2 = d2;
          }
        }

        const gap = f2 - f1;
        // Periodic wobble keeps the pattern seam-free when it repeats.
        const wobble =
          Math.sin((x / W) * TAU * 3.0 + (y / H) * TAU * 2.0 + 1.3) * 130 +
          Math.sin((x / W) * TAU * 7.0 - (y / H) * TAU * 5.0 + 0.4) * 95 +
          Math.sin((y / H) * TAU * 9.0 + 2.2) * 65;
        const edge = 770 + wobble + (hash2(x, y, 3) - 0.5) * 260;

        // Fibreglass-fine coat grain, with a directional bias.
        const grain = hash2(x, y, 9) - 0.5;
        const fibre = Math.sin((x * 0.43 + y * 1.27) * 0.55) * 1.4;
        let r, g, b;

        if (gap < edge) {
          // The pale seams that net the coat together. The seam is a warm
          // buff, never white, and darkens where it slips into the patch.
          const seamWidth = clamp(gap / edge, 0, 1);
          const n = grain * 13 + fibre;
          const warmShade = 2 + Math.sin((x / W) * TAU * 11.0 + (y / H) * TAU * 7.0) * 2.5;
          r = cream[0] + n + warmShade;
          g = cream[1] + n * 0.88;
          b = cream[2] + n * 0.7 - 1;
          if (seamWidth > 0.70) {
            const k = (seamWidth - 0.70) / 0.30;
            r -= 12 * k; g -= 12 * k; b -= 10 * k;
          }
        } else {
          const s = sites[winner];
          const depth = clamp((gap - edge) / 2200, 0, 1);
          const q = clamp(Math.sqrt(f1) / (cellSize * 0.72), 0, 1);
          const mottle =
            Math.sin(x * 0.037 + s.phase) * 6.5 +
            Math.sin(y * 0.061 - s.phase * 0.7) * 4.2 +
            Math.sin((x + y) * 0.014 + s.fleck) * 5.0 +
            grain * 11;

          // Darker, lightly waved interior; slightly lifted in the centre.
          const centreLift = (1 - q) * 5.0;
          r = s.r * s.edgeTone + mottle - (1 - depth) * 8 + centreLift;
          g = s.g * s.edgeTone + mottle * 0.72 - (1 - depth) * 5 + centreLift * 0.7;
          b = s.b * s.edgeTone + mottle * 0.42 + centreLift * 0.4;

          // Hair-scale freckling and fine dark pigment lines.
          if (hash2(x * 0.5 | 0, y * 0.5 | 0, 71) > 0.987) {
            r *= 0.80; g *= 0.78; b *= 0.80;
          }
          const stripe = Math.sin(x * 0.15 + y * 0.035 + s.fleck);
          if (stripe > 0.95) { r *= 0.93; g *= 0.93; b *= 0.93; }
          if (stripe < -0.965) { r += 7; g += 4; b += 2; }
        }

        data[p++] = clamp(r, 0, 255);
        data[p++] = clamp(g, 0, 255);
        data[p++] = clamp(b, 0, 255);
        data[p++] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);

    // A fine veil of long hairs catches the low sun.
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 2300; i++) {
      const x = rnd() * W;
      const y = rnd() * H;
      const a = rnd() * TAU;
      ctx.strokeStyle = rnd() > 0.55
        ? 'rgba(248, 223, 182, .045)'
        : 'rgba(38, 22, 11, .04)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * (2 + rnd() * 9), y + Math.sin(a) * (2 + rnd() * 9));
      ctx.stroke();
    }
    ctx.restore();

    return makeCanvasTexture(canvas, renderer, 1, 1);
  }

  function makeLegTexture(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0xacde3401);

    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#b99062');
    base.addColorStop(0.38, '#c7a678');
    base.addColorStop(0.72, '#d4bb91');
    base.addColorStop(1, '#dcc8a2');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    // Small rosettes become sparser and fainter toward the hoof.
    for (let i = 0; i < 76; i++) {
      const x = rnd() * W, y = rnd() * H;
      const rad = 5 + rnd() * 16;
      const alpha = (0.25 + rnd() * 0.38) * (1 - Math.pow(y / H, 1.5) * 0.86);
      ctx.beginPath();
      const verts = 8 + (rnd() * 5 | 0);
      for (let v = 0; v <= verts; v++) {
        const a = v / verts * TAU;
        const rr = rad * (0.70 + rnd() * 0.34);
        const px = x + Math.cos(a) * rr;
        const py = y + Math.sin(a) * rr * 0.82;
        if (v === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = `rgba(94, 48, 25, ${alpha})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(228, 204, 166, ${alpha * 0.9})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Tiny satellite flecks between the rosettes.
    for (let i = 0; i < 95; i++) {
      const x = rnd() * W, y = rnd() * H;
      const alpha = (0.10 + rnd() * 0.28) * (1 - Math.pow(y / H, 1.4) * 0.8);
      ctx.fillStyle = `rgba(94, 52, 27, ${alpha})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 1.2 + rnd() * 4.0, 1 + rnd() * 2.7, rnd() * TAU, 0, TAU);
      ctx.fill();
    }

    // Fine coat speckle and hair.
    for (let i = 0; i < 12000; i++) {
      const x = rnd() * W, y = rnd() * H;
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,245,222,.055)' : 'rgba(70,44,24,.04)';
      ctx.fillRect(x, y, 1, 1);
    }
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 1800; i++) {
      const x = rnd() * W, y = rnd() * H;
      const len = 2 + rnd() * 9;
      ctx.strokeStyle = `rgba(255, 240, 207, ${0.02 + rnd() * 0.035})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 2, y + len);
      ctx.stroke();
    }
    return makeCanvasTexture(canvas, renderer, 1, 1);
  }

  function makeMuzzleTexture(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x7654fe22);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#b28c66');
    grad.addColorStop(0.6, '#c5a27c');
    grad.addColorStop(1, '#d9bd99');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < 11000; i++) {
      const x = rnd() * W, y = rnd() * H;
      ctx.fillStyle = rnd() > 0.5
        ? `rgba(255, 238, 210, ${rnd() * 0.055})`
        : `rgba(73, 47, 28, ${rnd() * 0.055})`;
      ctx.fillRect(x, y, 1 + (rnd() * 1.5 | 0), 1);
    }
    // Whisker pores around the muzzle.
    for (let i = 0; i < 130; i++) {
      const x = rnd() * W, y = H * (0.49 + rnd() * 0.45);
      ctx.fillStyle = 'rgba(57, 35, 20, .12)';
      ctx.beginPath();
      ctx.arc(x, y, 0.7 + rnd() * 1.4, 0, TAU);
      ctx.fill();
    }
    return makeCanvasTexture(canvas, renderer, 1, 1);
  }

  function makeHairTexture(renderer) {
    const W = 1024, H = 256;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x6a11c0de);
    ctx.clearRect(0, 0, W, H);

    // Dense undercoat at the root.
    const rootGrad = ctx.createLinearGradient(0, H, 0, H - 42);
    rootGrad.addColorStop(0, 'rgba(18, 12, 7, 1)');
    rootGrad.addColorStop(0.6, 'rgba(34, 23, 13, .9)');
    rootGrad.addColorStop(1, 'rgba(38, 26, 15, 0)');
    ctx.fillStyle = rootGrad;
    ctx.fillRect(0, H - 42, W, 42);

    // Thousands of individual hairs with slightly different lengths and
    // directions. Alpha-testing the card leaves a soft, broken silhouette.
    for (let i = 0; i < 3400; i++) {
      const x0 = rnd() * W;
      const len = H * (0.34 + rnd() * 0.66);
      const y0 = H + 2;
      const y1 = y0 - len;
      const bend = (rnd() - 0.5) * 34 + Math.sin(x0 * 0.07) * 3;
      const width = 0.55 + rnd() * 1.7;
      const shade = rnd();
      const r = 40 + shade * 48;
      const g = 29 + shade * 35;
      const b = 16 + shade * 22;
      const a = 0.62 + rnd() * 0.38;
      ctx.strokeStyle = `rgba(${r},${g},${b},${a})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(
        x0 + bend * 0.12, y0 - len * 0.40,
        x0 + bend * 0.7, y0 - len * 0.77,
        x0 + bend, y1
      );
      ctx.stroke();
    }

    // A few pale sunlit hairs.
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 260; i++) {
      const x0 = rnd() * W;
      const len = H * (0.3 + rnd() * 0.5);
      const bend = (rnd() - 0.5) * 30;
      ctx.strokeStyle = `rgba(158, 119, 73, ${0.12 + rnd() * 0.30})`;
      ctx.lineWidth = 0.6 + rnd() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x0, H);
      ctx.quadraticCurveTo(x0 + bend * 0.2, H - len * 0.55, x0 + bend, H - len);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function makeHeadTexture(renderer, hideImage) {
    const W = 1024, H = 1024;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x4ea2c11);

    // Start from a crop of the body coat and dissolve it into the plain,
    // leathery muzzle around the mid-point of the face.
    ctx.drawImage(hideImage, 0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.33;
    ctx.fillStyle = '#6b4227';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const muzzleTop = H * 0.55;
    const grad = ctx.createLinearGradient(0, muzzleTop, 0, H * 0.84);
    grad.addColorStop(0.00, 'rgba(100, 72, 49, 0)');
    grad.addColorStop(0.18, 'rgba(108, 78, 53, .25)');
    grad.addColorStop(0.48, 'rgba(118, 86, 58, .84)');
    grad.addColorStop(0.76, 'rgba(127, 94, 64, .98)');
    grad.addColorStop(1.00, 'rgba(123, 90, 61, 1)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, muzzleTop, W, H - muzzleTop);

    // Ragged tongues of cream reach back into the patterned forehead.
    for (let i = 0; i < 34; i++) {
      const x = rnd() * W;
      const y = muzzleTop + (rnd() - 0.5) * 48;
      const len = 22 + rnd() * 75;
      const wide = 4 + rnd() * 22;
      const g = ctx.createLinearGradient(0, y, 0, y - len);
      g.addColorStop(0, 'rgba(124, 91, 63, .55)');
      g.addColorStop(1, 'rgba(124, 91, 63, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y - len * 0.5, wide, len * 0.5, (rnd() - 0.5) * 0.25, 0, TAU);
      ctx.fill();
    }

    // Nostril shadow and a warm, dark nose leather at the very tip.
    const noseGrad = ctx.createLinearGradient(0, H * 0.78, 0, H);
    noseGrad.addColorStop(0, 'rgba(90, 64, 45, 0)');
    noseGrad.addColorStop(0.55, 'rgba(84, 59, 41, .46)');
    noseGrad.addColorStop(1, 'rgba(56, 39, 28, .86)');
    ctx.fillStyle = noseGrad;
    ctx.fillRect(0, H * 0.78, W, H * 0.22);

    // Lip striations, whisker pores, and tiny muzzle freckles.
    ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const x = rnd() * W;
      const y = H * (0.66 + rnd() * 0.24);
      ctx.strokeStyle = `rgba(110, 75, 51, ${0.025 + rnd() * 0.06})`;
      ctx.lineWidth = 0.8 + rnd() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 8 - rnd() * 25, y);
      ctx.quadraticCurveTo(x, y + (rnd() - 0.5) * 8, x + 8 + rnd() * 25, y + (rnd() - 0.5) * 4);
      ctx.stroke();
    }
    for (let i = 0; i < 600; i++) {
      const x = rnd() * W;
      const y = H * (0.60 + rnd() * 0.38);
      ctx.fillStyle = rnd() > 0.45
        ? `rgba(78, 52, 36, ${0.04 + rnd() * 0.13})`
        : `rgba(240, 210, 170, ${0.03 + rnd() * 0.08})`;
      const r = 0.6 + rnd() * 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.7), 0, 0, TAU);
      ctx.fill();
    }

    // Soft banding in the pale lip flesh.
    ctx.strokeStyle = 'rgba(246, 221, 187, .14)';
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 9; i++) {
      const y = H * (0.82 + i * 0.016);
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= W; x += 64) {
        ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3.5);
      }
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function makeEarTexture(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x33e1a9b);
    const grad = ctx.createLinearGradient(0, H, 0, 0);
    grad.addColorStop(0, '#8d6247');
    grad.addColorStop(0.45, '#956e51');
    grad.addColorStop(1, '#64432f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Small, irregular speckles and hair pores — not the broad rosettes of
    // the body. These read as fine ear skin at any distance.
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H;
      const r = 1.2 + rnd() * 7.5;
      ctx.fillStyle = `rgba(76, 42, 25, ${0.06 + rnd() * 0.26})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.45 + rnd() * 0.7), rnd() * TAU, 0, TAU);
      ctx.fill();
    }
    for (let i = 0; i < 7000; i++) {
      const x = rnd() * W, y = rnd() * H;
      ctx.strokeStyle = rnd() > 0.5
        ? `rgba(64, 38, 24, ${0.025 + rnd() * 0.07})`
        : `rgba(240, 209, 174, ${0.02 + rnd() * 0.05})`;
      ctx.lineWidth = 0.7;
      const len = 2 + rnd() * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 2, y - len);
      ctx.stroke();
    }

    return makeCanvasTexture(canvas, renderer, 1, 1);
  }

  function makeTuftTexture(renderer) {
    const W = 256, H = 256;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0x71f00d);
    ctx.clearRect(0, 0, W, H);
    const cx = W * 0.5;

    // A soft root mass.
    const root = ctx.createRadialGradient(cx, H - 24, 2, cx, H - 24, 58);
    root.addColorStop(0, 'rgba(21, 14, 8, 1)');
    root.addColorStop(0.55, 'rgba(34, 23, 13, .94)');
    root.addColorStop(1, 'rgba(40, 27, 15, 0)');
    ctx.fillStyle = root;
    ctx.beginPath();
    ctx.ellipse(cx, H - 24, 58, 34, 0, 0, TAU);
    ctx.fill();

    for (let i = 0; i < 640; i++) {
      const startX = cx + (rnd() - 0.5) * 28;
      const baseY = H - 10 - rnd() * 12;
      const spread = (startX - cx) * (1.4 + rnd() * 2.0);
      const len = 70 + rnd() * 155;
      const bend = (rnd() - 0.5) * 44;
      const shade = rnd();
      const r = 23 + shade * 44;
      const g = 16 + shade * 31;
      const b = 9 + shade * 17;
      ctx.strokeStyle = `rgba(${r},${g},${b},${0.64 + rnd() * 0.36})`;
      ctx.lineWidth = 0.5 + rnd() * 1.6;
      ctx.beginPath();
      ctx.moveTo(startX, baseY);
      ctx.bezierCurveTo(
        startX + spread * 0.25 + bend * 0.1, baseY - len * 0.34,
        startX + spread * 0.75 + bend * 0.7, baseY - len * 0.74,
        cx + spread + bend, baseY - len
      );
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function makeBarkTexture(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0xb4a7c12);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#5a4b3a');
    grad.addColorStop(0.5, '#403326');
    grad.addColorStop(1, '#554434');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Deep vertical fissures.
    for (let i = 0; i < 80; i++) {
      const x = rnd() * W;
      const w = 1 + rnd() * 5;
      const y = rnd() * H;
      const len = 80 + rnd() * 320;
      ctx.strokeStyle = `rgba(23, 18, 13, ${0.18 + rnd() * 0.45})`;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(
        x + (rnd() - 0.5) * 18, y + len * 0.35,
        x + (rnd() - 0.5) * 25, y + len * 0.7,
        x + (rnd() - 0.5) * 20, y + len
      );
      ctx.stroke();
    }
    // Raised, sun-catching ridges between the cracks.
    for (let i = 0; i < 300; i++) {
      const x = rnd() * W, y = rnd() * H;
      const len = 12 + rnd() * 90;
      ctx.strokeStyle = `rgba(${150 + rnd() * 40 | 0}, ${126 + rnd() * 30 | 0}, ${94 + rnd() * 24 | 0}, ${0.05 + rnd() * 0.15})`;
      ctx.lineWidth = 0.7 + rnd() * 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rnd() - 0.5) * 8, y + len * 0.5, x + (rnd() - 0.5) * 5, y + len);
      ctx.stroke();
    }
    // Pale lichen patches.
    for (let i = 0; i < 120; i++) {
      const x = rnd() * W, y = rnd() * H;
      ctx.fillStyle = `rgba(${130 + rnd() * 45 | 0}, ${135 + rnd() * 45 | 0}, ${110 + rnd() * 40 | 0}, ${0.03 + rnd() * 0.10})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 2 + rnd() * 12, 1 + rnd() * 5, rnd() * TAU, 0, TAU);
      ctx.fill();
    }
    return makeCanvasTexture(canvas, renderer, 2, 5);
  }

  function makeFurBumpTexture(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const rnd = mulberry32(0x7771345);
    let p = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const grain = hash2(x, y, 131);
        let n = 128 + (grain - 0.5) * 60;
        n += Math.sin(y * 2.15 + x * 0.31) * 5;
        n += Math.sin(x * 3.17 - y * 0.2) * 3;
        d[p++] = n;
        d[p++] = n;
        d[p++] = n;
        d[p++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 5200; i++) {
      const x = rnd() * W, y = rnd() * H;
      const a = -Math.PI / 2 + (rnd() - 0.5) * 0.5;
      const len = 2 + rnd() * 10;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(180,180,180,.22)' : 'rgba(76,76,76,.18)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  // --------------------------------------------------------------------------
  // Ground textures
  // --------------------------------------------------------------------------
  function makeGroundTexture(renderer) {
    const W = 1024, H = 1024;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(0xb17a6613);

    ctx.fillStyle = '#877b4e';
    ctx.fillRect(0, 0, W, H);

    // Soft mottled earth, drawn wrapped so the tile has no seams.
    const palette = [
      [135, 117, 69], [117, 110, 64], [156, 137, 82], [94, 101, 58],
      [170, 151, 91], [124, 116, 67], [82, 83, 49], [102, 94, 55]
    ];
    for (let i = 0; i < 130; i++) {
      const x = rnd() * W, y = rnd() * H;
      const r = 30 + rnd() * 170;
      const col = palette[i % palette.length];
      const alpha = 0.08 + rnd() * 0.16;
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const g = ctx.createRadialGradient(x + ox * W, y + oy * H, 0, x + ox * W, y + oy * H, r);
          g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${alpha})`);
          g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x + ox * W - r, y + oy * H - r, r * 2, r * 2);
        }
      }
    }

    // Fine gravel and organic debris.
    for (let i = 0; i < 26000; i++) {
      const x = rnd() * W, y = rnd() * H;
      const v = rnd();
      let fill;
      if (v < 0.42) fill = 'rgba(64, 52, 33, .16)';
      else if (v < 0.73) fill = 'rgba(219, 188, 135, .13)';
      else fill = 'rgba(122, 92, 53, .18)';
      ctx.fillStyle = fill;
      const s = rnd() < 0.92 ? 1 : 2;
      ctx.fillRect(x, y, s, s);
    }

    // Short, dry grass strokes caught in the earth.
    for (let i = 0; i < 20000; i++) {
      const x = rnd() * W, y = rnd() * H;
      const len = 2 + rnd() * 9;
      const a = -Math.PI * 0.5 + (rnd() - 0.5) * 0.9;
      const v = rnd();
      const col = v < 0.3 ? '176, 156, 91' : v < 0.65 ? '116, 116, 61' : '211, 183, 111';
      ctx.strokeStyle = `rgba(${col}, ${0.13 + rnd() * 0.25})`;
      ctx.lineWidth = 0.7 + rnd() * 0.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
      if (x < 12 || y < 12) {
        ctx.beginPath();
        ctx.moveTo(x + W, y + H);
        ctx.lineTo(x + W + Math.cos(a) * len, y + H + Math.sin(a) * len);
        ctx.stroke();
      }
    }

    // Pale, sun-bleached stones.
    for (let i = 0; i < 220; i++) {
      const x = rnd() * W, y = rnd() * H;
      const rx = 1 + rnd() * 5;
      ctx.fillStyle = `rgba(${172 + rnd() * 30 | 0}, ${158 + rnd() * 25 | 0}, ${130 + rnd() * 25 | 0}, ${0.22 + rnd() * 0.35})`;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, rx * (0.5 + rnd() * 0.5), rnd() * TAU, 0, TAU);
      ctx.fill();
    }

    return makeCanvasTexture(canvas, renderer, 23, 23);
  }

  function makeGroundBump(renderer) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const img = ctx.createImageData(W, H);
    const d = img.data;
    const rnd = mulberry32(0x8166aab);
    let p = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let n = 120 + fbm(x * 0.027, y * 0.027, 55, 4) * 90 + (rnd() - 0.5) * 16;
        d[p++] = n; d[p++] = n; d[p++] = n; d[p++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(18, 18);
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function makeGrassTexture(renderer, golden) {
    const W = 256, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(golden ? 0x38b1299 : 0x5a118d2);
    ctx.clearRect(0, 0, W, H);

    const count = golden ? 34 : 52;
    for (let i = 0; i < count; i++) {
      const x0 = 22 + rnd() * (W - 44);
      const baseY = H + 2;
      const h = 130 + rnd() * 345;
      const lean = (rnd() - 0.5) * 150;
      const w = 1.2 + rnd() * 3.2;
      const hue = golden
        ? (rnd() < 0.4 ? '178,151,85' : rnd() < 0.7 ? '205,180,116' : '142,129,76')
        : (rnd() < 0.4 ? '130,128,77' : rnd() < 0.7 ? '162,152,91' : '190,169,105');
      const alpha = 0.62 + rnd() * 0.34;
      ctx.fillStyle = `rgba(${hue},${alpha})`;
      ctx.beginPath();
      ctx.moveTo(x0 - w, baseY);
      ctx.quadraticCurveTo(x0 + lean * 0.2, baseY - h * 0.55, x0 + lean, baseY - h);
      ctx.quadraticCurveTo(x0 + lean * 0.16 + w * 0.4, baseY - h * 0.5, x0 + w, baseY);
      ctx.closePath();
      ctx.fill();
    }

    // Seed heads for the taller golden clumps.
    if (golden) {
      for (let i = 0; i < 12; i++) {
        const x = 28 + rnd() * (W - 56);
        const y = 115 + rnd() * 230;
        ctx.strokeStyle = 'rgba(190,154,83,.8)';
        ctx.lineWidth = 1;
        for (let j = 0; j < 7; j++) {
          ctx.beginPath();
          ctx.moveTo(x, y + 20);
          ctx.lineTo(x + (rnd() - 0.5) * 15, y + (rnd() - 0.5) * 13);
          ctx.stroke();
        }
      }
    }

    // Fine root darkening.
    const grad = ctx.createLinearGradient(0, H * 0.72, 0, H);
    grad.addColorStop(0, 'rgba(70,60,33,0)');
    grad.addColorStop(1, 'rgba(47,40,24,.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H * 0.72, W, H * 0.28);

    return makeCanvasTexture(canvas, renderer, 1, 1);
  }

  // --------------------------------------------------------------------------
  // Sky, terrain, light
  // --------------------------------------------------------------------------
  const sunDirection = new THREE.Vector3(-0.48, 0.300, -0.36).normalize();
  const fogColor = new THREE.Color(0xcfb99b);

  function terrainHeight(x, z) {
    const h =
      Math.sin(x * 0.062 + 0.7) * Math.cos(z * 0.053 - 0.4) * 0.16 +
      Math.sin((x + z) * 0.137 + 1.3) * 0.055 +
      Math.sin(x * 0.021 - z * 0.031) * 0.19;
    return h + 0.02;
  }

  function createSky(scene) {
    const uniforms = {
      uTop: { value: new THREE.Color(0x617d96) },
      uMid: { value: new THREE.Color(0xb7b8ac) },
      uHorizon: { value: new THREE.Color(0xf0cfa2) },
      uSunColor: { value: new THREE.Color(0xffd2a0) },
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        varying vec3 vWorldPosition;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = p * 2.03 + 13.7;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPosition - cameraPosition);
          float h = clamp(dir.y, -0.15, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
          col = mix(col, uTop, smoothstep(0.13, 0.78, h));

          float sun = clamp(dot(dir, uSunDir), 0.0, 1.0);
          col += uSunColor * pow(sun, 2400.0) * 8.0;
          col += uSunColor * pow(sun, 22.0) * 0.27;
          col += uSunColor * pow(sun, 5.0) * 0.055;

          // Thin, high cirrus caught in the last warmth.
          vec2 p = vec2(atan(dir.z, dir.x) * 3.2, dir.y * 8.5);
          float cloud = fbm(p * vec2(1.0, 3.4) + vec2(uTime * 0.0018, 0.0));
          cloud = smoothstep(0.49, 0.70, cloud) * smoothstep(0.10, 0.38, dir.y);
          vec3 cloudCol = mix(uHorizon, vec3(1.0, 0.91, 0.78), 0.48);
          col = mix(col, cloudCol, cloud * 0.20);

          // A warm breath of dust at the horizon.
          col = mix(col, vec3(0.82, 0.69, 0.52), smoothstep(0.035, -0.06, dir.y) * 0.24);
          // Dither the long gradient so it does not band.
          float dither = (hash(gl_FragCoord.xy * 0.73) - 0.5) * (1.0 / 255.0);
          gl_FragColor = vec4(col + dither, 1.0);
        }
      `
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(380, 48, 24), mat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    return { sky, uniforms };
  }

  function createEnvironmentMap(renderer) {
    const W = 1024, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#748da2');
    grad.addColorStop(0.36, '#b8beb2');
    grad.addColorStop(0.53, '#eacda8');
    grad.addColorStop(0.62, '#a58f6e');
    grad.addColorStop(1, '#5c5140');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Sun bloom in the equirect map.
    const sunX = ((Math.atan2(sunDirection.z, sunDirection.x) / TAU) + 0.5) * W;
    const sunY = (0.5 - Math.asin(sunDirection.y) / Math.PI) * H;
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, 150);
    glow.addColorStop(0, 'rgba(255, 241, 205, 1)');
    glow.addColorStop(0.12, 'rgba(255, 214, 157, .7)');
    glow.addColorStop(0.46, 'rgba(255, 184, 110, .16)');
    glow.addColorStop(1, 'rgba(255, 175, 100, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const tex = new THREE.CanvasTexture(canvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const env = pmrem.fromEquirectangular(tex).texture;
    tex.dispose();
    pmrem.dispose();
    return env;
  }

  function createGround(scene, renderer) {
    const size = 420;
    const seg = 220;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    const cA = new THREE.Color(0xa49666);
    const cB = new THREE.Color(0x827b50);
    const cC = new THREE.Color(0xb7a16b);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, terrainHeight(x, z));

      const n = fbm(x * 0.045 + 3.1, z * 0.045 - 1.7, 8, 4);
      const n2 = bilinearNoise(x * 0.009, z * 0.009, 27);
      col.copy(cA).lerp(cB, smoothstep(0.32, 0.68, n));
      col.lerp(cC, smoothstep(0.55, 0.9, n2) * 0.4);
      const shade = 0.88 + n * 0.28;
      colors[i * 3] = col.r * shade;
      colors[i * 3 + 1] = col.g * shade;
      colors[i * 3 + 2] = col.b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const map = makeGroundTexture(renderer);
    const bumpMap = makeGroundBump(renderer);
    const mat = new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.045,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      color: 0xffffff
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    ground.frustumCulled = false;
    scene.add(ground);
    return ground;
  }

  function createDistantLand(scene) {
    const rnd = mulberry32(0x72ab44c);
    const group = new THREE.Group();
    const matA = new THREE.MeshStandardMaterial({ color: 0x827c63, roughness: 1, metalness: 0 });
    const matB = new THREE.MeshStandardMaterial({ color: 0x8a8269, roughness: 1, metalness: 0 });
    const matC = new THREE.MeshStandardMaterial({ color: 0x77745d, roughness: 1, metalness: 0 });
    const mats = [matA, matB, matC];

    for (let i = 0; i < 30; i++) {
      const a = rnd() * TAU;
      const r = 155 + rnd() * 105;
      const geo = new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI * 0.5);
      const m = new THREE.Mesh(geo, mats[i % 3]);
      const sx = 32 + rnd() * 62;
      const sy = 1.5 + rnd() * 3.8;
      const sz = 24 + rnd() * 46;
      m.scale.set(sx, sy, sz);
      m.position.set(Math.cos(a) * r, -2.8, Math.sin(a) * r);
      m.rotation.y = rnd() * TAU;
      group.add(m);
    }

    scene.add(group);
    return group;
  }

  function makeBladeTuftGeometry(seed) {
    const positions = [], colors = [], indices = [];
    const rnd = mulberry32(seed);
    const cBase = new THREE.Color(0x3f3d22);
    const cMid = new THREE.Color(0x807642);
    const cTip = new THREE.Color(0xcdb273);
    let baseIndex = 0;

    for (let blade = 0; blade < 6; blade++) {
      const a = rnd() * TAU;
      const baseR = rnd() * 0.25;
      const bx = Math.cos(a) * baseR;
      const bz = Math.sin(a) * baseR;
      const leanA = a + (rnd() - 0.5) * 1.1;
      const height = 0.58 + rnd() * 0.42;
      const lean = 0.10 + rnd() * 0.27;
      const width = 0.018 + rnd() * 0.028;
      const perpX = Math.cos(leanA + Math.PI / 2);
      const perpZ = Math.sin(leanA + Math.PI / 2);
      const dirX = Math.cos(leanA);
      const dirZ = Math.sin(leanA);

      // Three levels give the blade a gentle curve while keeping the triangle
      // count low enough to carpet the whole plain.
      const levels = [
        { t: 0, w: width, curve: 0.0 },
        { t: 0.52, w: width * 0.58, curve: 0.22 },
        { t: 1.0, w: 0.001, curve: 1.0 }
      ];
      for (let li = 0; li < levels.length; li++) {
        const l = levels[li];
        const cx = bx + dirX * lean * l.curve;
        const cz = bz + dirZ * lean * l.curve;
        const y = height * l.t;
        const left = baseIndex + li * 2;
        if (li < 2) {
          positions.push(
            cx - perpX * l.w, y, cz - perpZ * l.w,
            cx + perpX * l.w, y, cz + perpZ * l.w
          );
        } else {
          positions.push(cx, y, cz, cx, y, cz);
        }
        const cc = li === 0 ? cBase : li === 1 ? cMid : cTip;
        const tinted = cc.clone().multiplyScalar(0.9 + rnd() * 0.2);
        colors.push(tinted.r, tinted.g, tinted.b, tinted.r, tinted.g, tinted.b);
      }
      const i0 = baseIndex;
      indices.push(
        i0, i0 + 1, i0 + 2,
        i0 + 1, i0 + 3, i0 + 2,
        i0 + 2, i0 + 3, i0 + 4
      );
      baseIndex += 6;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function createGrass(scene, renderer) {
    function tuftGeometry() {
      const positions = [];
      const uvs = [];
      const indices = [];
      let base = 0;
      const planes = 4;
      for (let i = 0; i < planes; i++) {
        const a = (i / planes) * Math.PI;
        const cx = Math.cos(a) * 0.38;
        const cz = Math.sin(a) * 0.38;
        // A slightly bent quad, wider at the base.
        positions.push(
          -cx, 0, -cz,
          cx, 0, cz,
          cx + Math.cos(a) * 0.22, 1, cz + Math.sin(a) * 0.22,
          -cx + Math.cos(a) * 0.22, 1, -cz + Math.sin(a) * 0.22
        );
        uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        base += 4;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    }

    const geo = tuftGeometry();
    const windUniform = { value: 0 };
    const shortTex = makeGrassTexture(renderer, false);
    const tallTex = makeGrassTexture(renderer, true);

    function makeMaterial(tex, hue) {
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.19,
        alphaToCoverage: true,
        emissive: 0x292413,
        emissiveIntensity: 0.22,
        transparent: false,
        side: THREE.DoubleSide,
        roughness: 1,
        metalness: 0,
        color: hue
      });
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWind = windUniform;
        shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float sway = pow(uv.y, 1.7);
           vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
           float w = sin(uWind * 1.15 + iPos.x * 0.31 + iPos.z * 0.23) * 0.06
                   + sin(uWind * 2.3 + iPos.z * 0.47) * 0.025;
           transformed.x += w * sway;
           transformed.z += w * 0.55 * sway;`
        );
      };
      return mat;
    }

    const shortMat = makeMaterial(shortTex, 0xd2c7a4);
    const tallMat = makeMaterial(tallTex, 0xd8c89f);

    const rnd = mulberry32(0x5eeda11);
    function buildField(count, mat, scaleMin, scaleMax, spreadA, spreadB, offsetR) {
      const mesh = new THREE.InstancedMesh(geo, mat, count);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      let idx = 0;
      for (let i = 0; i < count; i++) {
        const a = rnd() * TAU;
        const r = offsetR + Math.sqrt(rnd()) * spreadB;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        // Keep a little breathing room in the animal's immediate trail.
        if (Math.abs(Math.hypot(x, z) - 10.5) < 0.58 && rnd() < 0.6) continue;
        const s = scaleMin + rnd() * (scaleMax - scaleMin);
        dummy.position.set(x, terrainHeight(x, z) - 0.015, z);
        dummy.rotation.y = rnd() * TAU;
        dummy.scale.set(s * (0.75 + rnd() * 0.6), s, s * (0.75 + rnd() * 0.6));
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        const tint = 0.78 + rnd() * 0.34;
        color.setRGB(tint * (0.96 + rnd() * 0.08), tint, tint * (0.78 + rnd() * 0.12));
        mesh.setColorAt(idx, color);
        idx++;
      }
      mesh.count = idx;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      return mesh;
    }

    // The short sward is built from actual 3D blades rather than alpha cards;
    // close to the camera it reads like grass instead of a row of cutouts.
    const bladeGeo = makeBladeTuftGeometry(0x8ab144);
    const bladeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.98,
      metalness: 0
    });
    bladeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = windUniform;
      shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         float sway = sin(uWind * 1.25 + iPos.x * 0.27 + iPos.z * 0.33) * 0.055
                    + sin(uWind * 2.4 + iPos.z * 0.51) * 0.018;
         transformed.x += sway * position.y * position.y;
         transformed.z += sway * 0.55 * position.y * position.y;`
      );
    };

    const bladeMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, 44000);
    bladeMesh.receiveShadow = true;
    bladeMesh.castShadow = false;
    bladeMesh.frustumCulled = false;
    const bladeDummy = new THREE.Object3D();
    const bladeColor = new THREE.Color();
    let bi = 0;
    for (let i = 0; i < 44000; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 55;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const patch = bilinearNoise(x * 0.075 + 2.1, z * 0.075 - 1.4, 21);
      const goldenPatch = smoothstep(0.38, 0.78, bilinearNoise(x * 0.031, z * 0.031, 23));
      if (patch < 0.18 && rnd() < 0.55) continue;
      const s = (0.24 + rnd() * 0.34) * (0.86 + patch * 0.30);
      bladeDummy.position.set(x, terrainHeight(x, z) - 0.012, z);
      bladeDummy.rotation.y = rnd() * TAU;
      bladeDummy.scale.set(s * (0.8 + rnd() * 0.45), s * (0.85 + rnd() * 0.5), s * (0.8 + rnd() * 0.45));
      bladeDummy.updateMatrix();
      bladeMesh.setMatrixAt(bi, bladeDummy.matrix);
      const v = 0.70 + rnd() * 0.34 + patch * 0.12;
      bladeColor.setRGB(
        v * (0.96 + goldenPatch * 0.15 + rnd() * 0.05),
        v * (0.90 + goldenPatch * 0.03 + rnd() * 0.06),
        v * (0.62 - goldenPatch * 0.03 + rnd() * 0.08)
      );
      bladeMesh.setColorAt(bi, bladeColor);
      bi++;
    }
    bladeMesh.count = bi;
    bladeMesh.instanceMatrix.needsUpdate = true;
    if (bladeMesh.instanceColor) bladeMesh.instanceColor.needsUpdate = true;
    scene.add(bladeMesh);

    // Taller seed-head tufts, using the same 3D blade geometry at a larger
    // scale and warmer tint. They break up the low sward without the flat
    // crossed-card look.
    const tallMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, 7000);
    tallMesh.receiveShadow = true;
    tallMesh.castShadow = false;
    tallMesh.frustumCulled = false;
    const tallDummy = new THREE.Object3D();
    const tallColor = new THREE.Color();
    for (let i = 0; i < 7000; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rnd()) * 46;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const s = 0.46 + rnd() * 0.44;
      tallDummy.position.set(x, terrainHeight(x, z) - 0.012, z);
      tallDummy.rotation.y = rnd() * TAU;
      tallDummy.rotation.z = (rnd() - 0.5) * 0.08;
      tallDummy.scale.set(s * (0.75 + rnd() * 0.35), s, s * (0.75 + rnd() * 0.35));
      tallDummy.updateMatrix();
      tallMesh.setMatrixAt(i, tallDummy.matrix);
      const v = 0.9 + rnd() * 0.32;
      tallColor.setRGB(v, v * (0.88 + rnd() * 0.08), v * (0.6 + rnd() * 0.12));
      tallMesh.setColorAt(i, tallColor);
    }
    tallMesh.instanceMatrix.needsUpdate = true;
    if (tallMesh.instanceColor) tallMesh.instanceColor.needsUpdate = true;
    scene.add(tallMesh);

    const heroMesh = new THREE.InstancedMesh(bladeGeo, bladeMat, 1400);
    heroMesh.receiveShadow = true;
    heroMesh.castShadow = false;
    heroMesh.frustumCulled = false;
    const heroDummy = new THREE.Object3D();
    const heroColor = new THREE.Color();
    let heroCount = 0;
    for (let i = 0; i < 1400; i++) {
      const a = rnd() * TAU;
      const r = 2 + Math.sqrt(rnd()) * 28;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(Math.hypot(x, z) - 10.5) < 0.8) continue;
      const s = 0.85 + rnd() * 0.55;
      heroDummy.position.set(x, terrainHeight(x, z) - 0.012, z);
      heroDummy.rotation.y = rnd() * TAU;
      heroDummy.rotation.z = (rnd() - 0.5) * 0.12;
      heroDummy.scale.set(s * (0.7 + rnd() * 0.4), s, s * (0.7 + rnd() * 0.4));
      heroDummy.updateMatrix();
      heroMesh.setMatrixAt(heroCount, heroDummy.matrix);
      const v = 0.95 + rnd() * 0.30;
      heroColor.setRGB(v, v * (0.88 + rnd() * 0.06), v * (0.56 + rnd() * 0.10));
      heroMesh.setColorAt(heroCount, heroColor);
      heroCount++;
    }
    heroMesh.count = heroCount;
    heroMesh.instanceMatrix.needsUpdate = true;
    if (heroMesh.instanceColor) heroMesh.instanceColor.needsUpdate = true;
    scene.add(heroMesh);

    return { windUniform };
  }

  function makeFoliageTexture(renderer, seed) {
    const W = 512, H = 512;
    const { canvas, ctx } = canvas2D(W, H);
    const rnd = mulberry32(seed);
    ctx.clearRect(0, 0, W, H);

    // A cloud of leaflet clusters inside an organic silhouette. The alpha
    // edges are what make the acacia read as leaves rather than a green rock.
    const clusters = [];
    for (let i = 0; i < 8; i++) {
      const a = rnd() * TAU;
      const r = rnd() * 128;
      clusters.push({
        x: W * 0.5 + Math.cos(a) * r * 1.4,
        y: H * 0.5 + Math.sin(a) * r * 0.68,
        r: 36 + rnd() * 72
      });
    }

    // Sparse woody twigs inside the cloud.
    ctx.strokeStyle = 'rgba(40, 38, 24, .55)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 45; i++) {
      const c = clusters[i % clusters.length];
      const a = rnd() * TAU;
      const len = 18 + rnd() * 72;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.quadraticCurveTo(
        c.x + Math.cos(a) * len * 0.6,
        c.y + Math.sin(a) * len * 0.6,
        c.x + Math.cos(a) * len,
        c.y + Math.sin(a) * len
      );
      ctx.stroke();
    }

    for (let i = 0; i < 5700; i++) {
      const c = clusters[i % clusters.length];
      let a = rnd() * TAU;
      let rr = Math.sqrt(rnd()) * c.r;
      // Pull a fifth of the leaflets into small clumps along twigs.
      if (i % 5 === 0) rr = c.r * (0.55 + rnd() * 0.45);
      const x = c.x + Math.cos(a) * rr * 1.25;
      const y = c.y + Math.sin(a) * rr * 0.72;
      if (x < 4 || x > W - 4 || y < 4 || y > H - 4) continue;
      const shade = rnd();
      const r = 52 + shade * 38;
      const g = 61 + shade * 36;
      const b = 33 + shade * 20;
      const alpha = 0.52 + rnd() * 0.46;
      ctx.fillStyle = `rgba(${r | 0},${g | 0},${b | 0},${alpha})`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rnd() * TAU);
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.2 + rnd() * 3.2, 0.55 + rnd() * 1.3, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // A handful of paler, sun-struck leaves.
    for (let i = 0; i < 260; i++) {
      const c = clusters[i % clusters.length];
      const a = rnd() * TAU;
      const rr = Math.sqrt(rnd()) * c.r * 1.1;
      const x = c.x + Math.cos(a) * rr;
      const y = c.y + Math.sin(a) * rr * 0.7;
      ctx.fillStyle = `rgba(${110 + rnd() * 45 | 0}, ${111 + rnd() * 35 | 0}, ${64 + rnd() * 24 | 0}, ${0.3 + rnd() * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 1.5 + rnd() * 3.4, 0.7 + rnd() * 1.3, rnd() * TAU, 0, TAU);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  function makeLeafCardGeometry() {
    const positions = [], uvs = [], indices = [];
    const planes = 3;
    for (let i = 0; i < planes; i++) {
      const a = (i / planes) * Math.PI;
      const ca = Math.cos(a), sa = Math.sin(a);
      const base = i * 4;
      const verts = [
        [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]
      ];
      for (const v of verts) {
        positions.push(v[0] * ca, v[1], v[0] * sa);
      }
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  // --------------------------------------------------------------------------
  // Acacias and rocks
  // --------------------------------------------------------------------------
  function branchBetween(start, end, r1, r2, mat) {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(r2, r1, len, 7, 1);
    geo.translate(0, len / 2, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  function createAcacia(seed, pos, scale, foliageMat, cardGeo, barkMat) {
    const rnd = mulberry32(seed);
    const group = new THREE.Group();
    group.position.set(pos.x, terrainHeight(pos.x, pos.z) - 0.1, pos.z);
    group.rotation.y = rnd() * TAU;
    group.scale.setScalar(scale);

    const trunkH = 5.0 + rnd() * 1.8;
    const lean = new THREE.Vector2((rnd() - 0.5) * 2.0, (rnd() - 0.5) * 2.0);
    const wiggle = new THREE.Vector2((rnd() - 0.5) * 0.45, (rnd() - 0.5) * 0.45);
    const p0 = new THREE.Vector3(0, 0, 0);
    const p1 = new THREE.Vector3(lean.x * 0.12 + wiggle.x, trunkH * 0.28, lean.y * 0.12 + wiggle.y);
    const p2 = new THREE.Vector3(lean.x * 0.40 - wiggle.x * 0.6, trunkH * 0.54, lean.y * 0.40 - wiggle.y * 0.6);
    const p3 = new THREE.Vector3(lean.x * 0.78 + wiggle.x * 0.3, trunkH * 0.82, lean.y * 0.78 + wiggle.y * 0.3);
    const p4 = new THREE.Vector3(lean.x, trunkH, lean.y);

    group.add(branchBetween(p0, p1, 0.40, 0.31, barkMat));
    group.add(branchBetween(p1, p2, 0.31, 0.25, barkMat));
    group.add(branchBetween(p2, p3, 0.25, 0.18, barkMat));
    group.add(branchBetween(p3, p4, 0.18, 0.12, barkMat));

    // A few buttress roots flare into the red earth.
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * TAU + rnd() * 0.8;
      const rootEnd = new THREE.Vector3(Math.cos(a) * (0.45 + rnd() * 0.55), 0.02, Math.sin(a) * (0.45 + rnd() * 0.55));
      const rootMid = new THREE.Vector3(Math.cos(a) * 0.24, 0.26 + rnd() * 0.18, Math.sin(a) * 0.24);
      group.add(branchBetween(rootMid, rootEnd, 0.09, 0.03, barkMat));
    }

    const canopyCenters = [];
    const mainCount = 3 + (rnd() * 2 | 0);
    for (let i = 0; i < mainCount; i++) {
      const a = (i / mainCount) * TAU + rnd() * 0.8;
      const spread = 2.4 + rnd() * 2.4;
      const tip = new THREE.Vector3(
        p4.x + Math.cos(a) * spread,
        p4.y + 0.9 + rnd() * 1.6,
        p4.z + Math.sin(a) * spread
      );
      const mid = p4.clone().add(new THREE.Vector3(
        Math.cos(a) * spread * 0.5,
        0.65 + rnd() * 0.55,
        Math.sin(a) * spread * 0.5
      ));
      group.add(branchBetween(p4, mid, 0.13, 0.085, barkMat));
      group.add(branchBetween(mid, tip, 0.085, 0.035, barkMat));

      const twigs = 2 + (rnd() * 3 | 0);
      for (let j = 0; j < twigs; j++) {
        const b = rnd() * TAU;
        const len = 1.2 + rnd() * 2.7;
        const end = tip.clone().add(new THREE.Vector3(
          Math.cos(b) * len,
          0.25 + rnd() * 0.8,
          Math.sin(b) * len
        ));
        group.add(branchBetween(tip, end, 0.035, 0.009, barkMat));
        canopyCenters.push(end.clone().add(new THREE.Vector3(0, 0.22, 0)));
      }
      canopyCenters.push(tip);
    }

    // Umbrella canopy built from overlapping alpha-cut leaf cards. The fine
    // leaf silhouette is important at this scale; solid low-poly crowns read
    // as green rocks.
    const cardsPerCenter = 4;
    const cardCount = canopyCenters.length * cardsPerCenter;
    const canopy = new THREE.InstancedMesh(cardGeo, foliageMat, cardCount);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    canopy.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const leafTint = new THREE.Color();
    let ci = 0;
    for (let i = 0; i < canopyCenters.length; i++) {
      const c = canopyCenters[i];
      for (let j = 0; j < cardsPerCenter; j++) {
        const ox = (rnd() - 0.5) * 2.3;
        const oz = (rnd() - 0.5) * 2.3;
        const oy = (rnd() - 0.5) * 1.1;
        dummy.position.set(c.x + ox, c.y + oy + 0.10, c.z + oz);
        dummy.rotation.set(
          (rnd() - 0.5) * 0.32,
          rnd() * TAU,
          (rnd() - 0.5) * 0.32
        );
        const w = 2.3 + rnd() * 2.3;
        dummy.scale.set(w, 1.3 + rnd() * 1.5, w * (0.75 + rnd() * 0.5));
        dummy.updateMatrix();
        canopy.setMatrixAt(ci, dummy.matrix);
        const t = rnd();
        leafTint.setRGB(0.34 + t * 0.16, 0.40 + t * 0.15, 0.22 + t * 0.08);
        canopy.setColorAt(ci, leafTint);
        ci++;
      }
    }
    canopy.count = ci;
    canopy.instanceMatrix.needsUpdate = true;
    if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
    group.add(canopy);

    group.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return group;
  }

  function createTrees(scene, renderer) {
    const barkMap = makeBarkTexture(renderer);
    const barkMat = new THREE.MeshStandardMaterial({
      map: barkMap,
      color: 0xa6927c,
      roughness: 0.98,
      metalness: 0
    });
    const foliageTex = makeFoliageTexture(renderer, 0x5eaf17);
    const treeWind = { value: 0 };
    const foliageMat = new THREE.MeshStandardMaterial({
      map: foliageTex,
      alphaTest: 0.24,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
      color: 0xffffff,
      roughness: 1,
      metalness: 0
    });
    foliageMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTreeTime = treeWind;
      shader.vertexShader = 'uniform float uTreeTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         float leafSway = sin(uTreeTime * 0.55 + iPos.x * 0.15 + iPos.z * 0.12 + position.y * 2.2) * 0.028;
         transformed.x += leafSway * (position.y + 0.7);
         transformed.z += leafSway * 0.35 * (position.y + 0.7);`
      );
    };
    const leafCardGeo = makeLeafCardGeometry();
    const positions = [
      { x: -46, z: -58, s: 1.45, seed: 31 },
      { x: 58, z: -54, s: 1.20, seed: 75 },
      { x: -57, z: 6, s: 0.90, seed: 19 },
      { x: 51, z: 31, s: 1.35, seed: 91 },
      { x: -31, z: 56, s: 1.05, seed: 54 },
      { x: -72, z: -24, s: 1.55, seed: 8 },
      { x: 62, z: -15, s: 0.95, seed: 63 },
      { x: 3, z: -98, s: 1.35, seed: 43 },
      { x: -34, z: 84, s: 1.05, seed: 27 },
      { x: 88, z: -38, s: 1.18, seed: 12 },
      { x: -92, z: 46, s: 1.30, seed: 66 },
      { x: 30, z: 96, s: 1.10, seed: 84 }
    ];
    positions.forEach((p) => scene.add(createAcacia(p.seed, p, p.s, foliageMat, leafCardGeo, barkMat)));

    // Scattered midground shrubs give the plain depth and a sense of scale.
    const bushPositions = [
      { x: 24, z: 13, s: 1.1 },
      { x: -21, z: -16, s: 1.35 },
      { x: 34, z: -8, s: 0.9 },
      { x: -30, z: 24, s: 1.2 },
      { x: 15, z: -30, s: 0.85 },
      { x: 40, z: 37, s: 1.45 },
      { x: -11, z: 30, s: 0.8 }
    ];
    const bushCards = bushPositions.length * 6;
    const bushes = new THREE.InstancedMesh(leafCardGeo, foliageMat, bushCards);
    bushes.receiveShadow = true;
    bushes.castShadow = true;
    bushes.frustumCulled = false;
    const bushDummy = new THREE.Object3D();
    const bushColor = new THREE.Color();
    let bc = 0;
    const brnd = mulberry32(0x51b4a2);
    for (const bp of bushPositions) {
      for (let i = 0; i < 6; i++) {
        const dx = (brnd() - 0.5) * 1.9 * bp.s;
        const dz = (brnd() - 0.5) * 1.9 * bp.s;
        const w = (1.1 + brnd() * 1.1) * bp.s;
        const h = (0.7 + brnd() * 0.7) * bp.s;
        bushDummy.position.set(
          bp.x + dx,
          terrainHeight(bp.x + dx, bp.z + dz) + h * 0.45,
          bp.z + dz
        );
        bushDummy.rotation.set((brnd() - 0.5) * 0.2, brnd() * TAU, (brnd() - 0.5) * 0.2);
        bushDummy.scale.set(w, h, w);
        bushDummy.updateMatrix();
        bushes.setMatrixAt(bc, bushDummy.matrix);
        const t = brnd() * 0.25;
        bushColor.setRGB(0.30 + t, 0.36 + t, 0.20 + t * 0.6);
        bushes.setColorAt(bc, bushColor);
        bc++;
      }
    }
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    scene.add(bushes);
    return treeWind;
  }

  function createRocks(scene) {
    const rnd = mulberry32(0x2919a);
    const mat = new THREE.MeshStandardMaterial({ color: 0x695f4e, roughness: 0.96, metalness: 0 });
    for (let i = 0; i < 20; i++) {
      const a = rnd() * TAU;
      const r = 7 + rnd() * 30;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (Math.abs(Math.hypot(x, z) - 10.5) < 1.5) continue;
      const geo = new THREE.DodecahedronGeometry(1, 0);
      const mesh = new THREE.Mesh(geo, mat);
      const s = 0.15 + rnd() * 0.7;
      mesh.scale.set(s * (1 + rnd()), s * (0.35 + rnd() * 0.5), s * (0.8 + rnd() * 0.8));
      mesh.position.set(x, terrainHeight(x, z) + s * 0.12, z);
      mesh.rotation.set(rnd(), rnd() * TAU, rnd() * 0.15);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }

  // --------------------------------------------------------------------------
  // Procedural giraffe
  // --------------------------------------------------------------------------
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  function sampleProfile(profile, stepsPerSegment) {
    const out = [];
    for (let i = 0; i < profile.length - 1; i++) {
      const p0 = profile[Math.max(0, i - 1)];
      const p1 = profile[i];
      const p2 = profile[i + 1];
      const p3 = profile[Math.min(profile.length - 1, i + 2)];
      for (let j = 0; j < stepsPerSegment; j++) {
        const t = j / stepsPerSegment;
        const obj = {};
        for (const key in p1) {
          if (typeof p1[key] === 'number') {
            obj[key] = catmull(p0[key], p1[key], p2[key], p3[key], t);
          }
        }
        out.push(obj);
      }
    }
    out.push({ ...profile[profile.length - 1] });
    return out;
  }

  function makeBodyGeometry() {
    const profile = [
      { x: -1.50, w: 0.028, h: 0.04, cy: 0.03 },
      { x: -1.44, w: 0.25, h: 0.36, cy: 0.04 },
      { x: -1.28, w: 0.40, h: 0.55, cy: -0.01 },
      { x: -1.02, w: 0.49, h: 0.65, cy: -0.035 },
      { x: -0.70, w: 0.52, h: 0.655, cy: -0.042 },
      { x: -0.33, w: 0.50, h: 0.625, cy: -0.022 },
      { x: 0.05, w: 0.53, h: 0.675, cy: 0.00 },
      { x: 0.42, w: 0.56, h: 0.75, cy: 0.016 },
      { x: 0.72, w: 0.575, h: 0.855, cy: 0.028 },
      { x: 0.93, w: 0.545, h: 0.822, cy: 0.030 },
      { x: 1.11, w: 0.480, h: 0.760, cy: 0.010 },
      { x: 1.26, w: 0.390, h: 0.645, cy: -0.025 },
      { x: 1.38, w: 0.270, h: 0.475, cy: -0.080 },
      { x: 1.47, w: 0.140, h: 0.270, cy: -0.135 },
      { x: 1.515, w: 0.025, h: 0.035, cy: -0.150 }
    ];
    const stations = sampleProfile(profile, 3);
    const radial = 44;
    const positions = [], uvs = [], indices = [];
    const cols = [];

    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      for (let j = 0; j <= radial; j++) {
        const theta = -Math.PI / 2 + (j / radial) * TAU;
        const sy = Math.sin(theta);
        const sz = Math.cos(theta);
        const p = 2.48;
        const ny = Math.sign(sy) * Math.pow(Math.abs(sy), 2 / p);
        const nz = Math.sign(sz) * Math.pow(Math.abs(sz), 2 / p);
        const bellyTuck = 1 - 0.14 * Math.max(0, -sy);
        const backRidge = Math.exp(-Math.pow((theta - Math.PI / 2) / 0.13, 2)) * 0.012;
        const x = s.x;
        const shoulderG = Math.exp(-Math.pow((x - 0.64) / 0.38, 2));
        const hipG = Math.exp(-Math.pow((x + 0.98) / 0.40, 2));
        const sideFactor = Math.pow(Math.abs(sz), 0.8);
        const topFactor = clamp((ny + 0.25) / 1.25, 0, 1);
        const withersLift = shoulderG * Math.max(0, ny) * 0.040;
        const lateralMuscle = shoulderG * sideFactor * topFactor * 0.026 +
                              hipG * sideFactor * (0.45 + Math.max(0, ny) * 0.4) * 0.020;
        const y = s.cy + s.h * ny + backRidge + withersLift;
        const z = (s.w + lateralMuscle) * nz * bellyTuck;
        positions.push(x, y, z);
        uvs.push(j / radial, (s.x + 1.50) / 3.02);
        const shade = 0.79 + 0.205 * smoothstep(-1, 1, ny) + 0.005 * Math.sin(theta);
        cols.push(shade, shade, shade);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeNeckGeometry() {
    const centers = [
      new THREE.Vector3(0.00, 0.10, 0),
      new THREE.Vector3(0.00, 0.42, 0),
      new THREE.Vector3(0.06, 0.74, 0),
      new THREE.Vector3(0.16, 1.06, 0),
      new THREE.Vector3(0.31, 1.37, 0),
      new THREE.Vector3(0.50, 1.66, 0),
      new THREE.Vector3(0.70, 1.92, 0),
      new THREE.Vector3(0.90, 2.14, 0),
      new THREE.Vector3(1.06, 2.26, 0)
    ];
    const widths = [0.392, 0.382, 0.350, 0.319, 0.288, 0.260, 0.237, 0.215, 0.196];
    const depths = [0.430, 0.412, 0.379, 0.346, 0.317, 0.291, 0.269, 0.250, 0.232];
    const curve = new THREE.CatmullRomCurve3(centers, false, 'catmullrom', 0.35);
    const rings = 52;
    const radial = 40;
    const positions = [], uvs = [], indices = [];
    const colors = [];
    const p = 2.15;

    const center = new THREE.Vector3();
    const tangent = new THREE.Vector3();
    const lateral = new THREE.Vector3(0, 0, 1);
    const normal = new THREE.Vector3();

    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      curve.getPoint(t, center);
      curve.getTangent(t, tangent).normalize();
      normal.crossVectors(lateral, tangent).normalize();
      const w = THREEEMath_lerpProfile(t, widths);
      const d = THREEEMath_lerpProfile(t, depths);
      const neckMuscle = 0.014 * Math.sin(Math.PI * t) * (1 - t);

      for (let j = 0; j <= radial; j++) {
        const theta = (j / radial) * TAU;
        const cy = Math.cos(theta);
        const sn = Math.sin(theta);
        const ny = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / p);
        const nz = Math.sign(cy) * Math.pow(Math.abs(cy), 2 / p);
        const xx = center.x + lateral.x * w * nz + normal.x * d * ny;
        const yy = center.y + lateral.y * w * nz + normal.y * d * ny;
        const zz = center.z + lateral.z * w * nz + normal.z * d * ny;
        positions.push(xx + normal.x * neckMuscle, yy + normal.y * neckMuscle, zz);
        uvs.push(j / radial, t);
        const shade = 0.79 + 0.19 * (0.5 + 0.5 * sn) + 0.012 * Math.sin(t * 13.0);
        colors.push(shade, shade, shade);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    return { geo, curve, centers, widths, depths, tangentAtTop: curve.getTangent(1) };
  }

  // A tiny indirection so the function above can be read without polluting scope.
  function THREEEMath_lerpProfile(t, values) {
    const f = t * (values.length - 1);
    const i = Math.min(values.length - 2, Math.floor(f));
    const u = f - i;
    const s = u * u * (3 - 2 * u);
    return lerp(values[i], values[i + 1], s);
  }

  function compressHeadX(x) {
    // The skull and cheek keep their length; the muzzle is compressed so the
    // face reads like a giraffe's rather than a camel's long snout.
    return x <= 0.18 ? x : 0.18 + (x - 0.18) * 0.60;
  }

  function makeHeadSkullGeometry() {
    // One continuous head, from the occipital join to the soft nose. Keeping
    // this as a single surface lets the spotted coat dissolve into the plain
    // muzzle without a seam.
    const profile = [
      { x: -0.22, w: 0.110, h: 0.120, cy: 0.030 },
      { x: -0.16, w: 0.140, h: 0.153, cy: 0.038 },
      { x: -0.08, w: 0.160, h: 0.185, cy: 0.047 },
      { x: 0.02, w: 0.170, h: 0.202, cy: 0.050 },
      { x: 0.11, w: 0.168, h: 0.207, cy: 0.043 },
      { x: 0.20, w: 0.153, h: 0.196, cy: 0.024 },
      { x: 0.28, w: 0.134, h: 0.174, cy: 0.004 },
      { x: 0.36, w: 0.118, h: 0.156, cy: -0.014 },
      { x: 0.43, w: 0.106, h: 0.145, cy: -0.037 },
      { x: 0.50, w: 0.101, h: 0.137, cy: -0.049 },
      { x: 0.57, w: 0.106, h: 0.134, cy: -0.057 },
      { x: 0.64, w: 0.113, h: 0.132, cy: -0.064 },
      { x: 0.71, w: 0.115, h: 0.127, cy: -0.072 },
      { x: 0.78, w: 0.111, h: 0.119, cy: -0.081 },
      { x: 0.84, w: 0.102, h: 0.108, cy: -0.090 },
      { x: 0.885, w: 0.089, h: 0.095, cy: -0.096 },
      { x: 0.918, w: 0.068, h: 0.075, cy: -0.099 },
      { x: 0.938, w: 0.045, h: 0.052, cy: -0.098 },
      { x: 0.948, w: 0.016, h: 0.020, cy: -0.096 }
    ];
    const stations = sampleProfile(profile, 3);
    const radial = 40;
    const positions = [], uvs = [], indices = [];
    const xMin = profile[0].x;
    const xLen = profile[profile.length - 1].x - xMin;

    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      for (let j = 0; j <= radial; j++) {
        const theta = -Math.PI / 2 + (j / radial) * TAU;
        const sy = Math.sin(theta), sz = Math.cos(theta);
        const p = 2.08;
        const ny = Math.sign(sy) * Math.pow(Math.abs(sy), 2 / p);
        const nz = Math.sign(sz) * Math.pow(Math.abs(sz), 2 / p);
        const lowerNarrow = 1 - 0.16 * Math.max(0, -sy);
        const upperFlat = 1 - 0.04 * Math.max(0, sy);
        positions.push(compressHeadX(s.x), s.cy + s.h * ny * upperFlat, s.w * nz * lowerNarrow);
        uvs.push(j / radial, 1 - (s.x - xMin) / xLen);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeMuzzleGeometry() {
    const profile = [
      { x: 0.44, w: 0.140, h: 0.160, cy: -0.045 },
      { x: 0.52, w: 0.155, h: 0.168, cy: -0.048 },
      { x: 0.61, w: 0.170, h: 0.172, cy: -0.052 },
      { x: 0.70, w: 0.177, h: 0.168, cy: -0.058 },
      { x: 0.79, w: 0.166, h: 0.152, cy: -0.072 },
      { x: 0.87, w: 0.139, h: 0.125, cy: -0.082 },
      { x: 0.92, w: 0.095, h: 0.090, cy: -0.083 },
      { x: 0.945, w: 0.032, h: 0.040, cy: -0.075 }
    ];
    const stations = sampleProfile(profile, 3);
    const radial = 36;
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      for (let j = 0; j <= radial; j++) {
        const theta = (j / radial) * TAU;
        const sy = Math.sin(theta), sz = Math.cos(theta);
        const p = 2.2;
        const ny = Math.sign(sy) * Math.pow(Math.abs(sy), 2 / p);
        const nz = Math.sign(sz) * Math.pow(Math.abs(sz), 2 / p);
        const lowerFlat = 1 - 0.08 * Math.max(0, -sy);
        const noseSquare = 1 + 0.05 * Math.max(0, ny);
        positions.push(s.x, s.cy + s.h * ny * 1.02, s.w * nz * lowerFlat * noseSquare);
        uvs.push(j / radial, (s.x - 0.44) / 0.505);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeLimbGeometry(length, radii, radialSegments) {
    const stations = sampleProfile(radii, 3);
    const radial = radialSegments || 18;
    const positions = [], uvs = [], indices = [];
    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      for (let j = 0; j <= radial; j++) {
        const theta = (j / radial) * TAU;
        const sy = Math.sin(theta), sz = Math.cos(theta);
        const x = s.rx * Math.cos(theta) + (s.ox || 0);
        const z = s.rz * Math.sin(theta);
        positions.push(x, -s.t * length, z);
        uvs.push(j / radial, s.t);
      }
    }
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * (radial + 1) + j;
        const b = a + radial + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function makeHoofHalfGeometry() {
    const shape = new THREE.Shape();
    shape.moveTo(-0.075, -0.015);
    shape.quadraticCurveTo(-0.095, -0.135, -0.022, -0.180);
    shape.quadraticCurveTo(0.055, -0.200, 0.145, -0.162);
    shape.quadraticCurveTo(0.188, -0.100, 0.176, -0.036);
    shape.quadraticCurveTo(0.120, 0.020, -0.018, 0.014);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.011,
      bevelSegments: 3,
      steps: 1
    });
    geo.translate(0, 0, -0.0275);
    geo.computeVertexNormals();
    return geo;
  }

  function repeatTexture(source, u, v, offsetU, offsetV) {
    const t = source.clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(u, v);
    t.offset.set(offsetU || 0, offsetV || 0);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function buildGiraffe(scene, renderer, textures) {
    const { hideTexture, muzzleTexture, furBump, hairTexture, earTexture, tuftTexture } = textures;

    function hideMaterial(u, v, opts) {
      const options = opts || {};
      const map = repeatTexture(hideTexture, u, v, options.ou, options.ov);
      const bump = repeatTexture(furBump, u * 3.2, v * 3.2, options.ou, options.ov);
      bump.colorSpace = THREE.NoColorSpace;
      return new THREE.MeshPhysicalMaterial({
        map,
        bumpMap: bump,
        bumpScale: options.bump !== undefined ? options.bump : 0.012,
        roughness: options.roughness !== undefined ? options.roughness : 0.79,
        metalness: 0,
        sheen: 0.38,
        sheenRoughness: 0.82,
        sheenColor: new THREE.Color(0xb08b63),
        color: options.color || 0xffffff
      });
    }

    const headMapTexture = makeHeadTexture(renderer, hideTexture.image);
    const headBump = repeatTexture(furBump, 2.6, 2.6);
    headBump.colorSpace = THREE.NoColorSpace;
    const torsoMat = hideMaterial(1.52, 1.58, { bump: 0.009 });
    torsoMat.vertexColors = true;
    const neckMat = hideMaterial(1.04, 1.92, { bump: 0.008 });
    neckMat.vertexColors = true;
    const headMat = new THREE.MeshPhysicalMaterial({
      map: headMapTexture,
      bumpMap: headBump,
      bumpScale: 0.0045,
      roughness: 0.80,
      metalness: 0,
      sheen: 0.18,
      sheenRoughness: 0.9,
      sheenColor: new THREE.Color(0xb08b63)
    });
    const upperLegMat = hideMaterial(0.60, 1.02, { bump: 0.007, ou: 0.31, ov: 0.17 });

    const earMap = repeatTexture(earTexture, 1, 1);
    const earBump = repeatTexture(furBump, 2.5, 2.5);
    earBump.colorSpace = THREE.NoColorSpace;
    const earOuterMat = new THREE.MeshPhysicalMaterial({
      map: earMap,
      bumpMap: earBump,
      bumpScale: 0.006,
      roughness: 0.84,
      metalness: 0,
      side: THREE.DoubleSide,
      sheen: 0.16,
      sheenColor: new THREE.Color(0xa98361)
    });

    // The lower leg starts in the spotted coat and dissolves into the pale,
    // lichen-coloured lower cannon. A tiny shader blend keeps that transition
    // organic instead of a hard cuff at the knee.
    const lowerMap = repeatTexture(hideTexture, 0.70, 1.46, 0.14, 0.0);
    const lowerBump = repeatTexture(furBump, 2.6, 3.0);
    lowerBump.colorSpace = THREE.NoColorSpace;
    const lowerLegMat = new THREE.MeshPhysicalMaterial({
      map: lowerMap,
      bumpMap: lowerBump,
      bumpScale: 0.005,
      roughness: 0.87,
      metalness: 0,
      color: 0xffffff,
      sheen: 0.14,
      sheenColor: new THREE.Color(0xa98d6b)
    });
    lowerLegMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float lowerFade = smoothstep(0.90, 1.04, vMapUv.y);
         vec3 lowerCream = vec3(0.24, 0.18, 0.11);
         diffuseColor.rgb = mix(diffuseColor.rgb, lowerCream, lowerFade);
         float speck = sin(vMapUv.x * 210.0 + vMapUv.y * 43.0) *
                       sin(vMapUv.y * 170.0 - vMapUv.x * 31.0);
         diffuseColor.rgb *= 0.96 + speck * 0.05;`
      );
    };
    const lowerCreamMat = new THREE.MeshPhysicalMaterial({
      color: 0x866f52,
      bumpMap: repeatTexture(furBump, 3.0, 3.0),
      bumpScale: 0.005,
      roughness: 0.9,
      sheen: 0.1,
      sheenColor: new THREE.Color(0x9f8462)
    });

    const muzzleMap = repeatTexture(muzzleTexture, 1, 1);
    const muzzleBump = repeatTexture(furBump, 3, 3);
    muzzleBump.colorSpace = THREE.NoColorSpace;
    const muzzleMat = new THREE.MeshPhysicalMaterial({
      map: muzzleMap,
      bumpMap: muzzleBump,
      bumpScale: 0.006,
      roughness: 0.72,
      metalness: 0,
      color: 0x94704f
    });
    const muzzleDarkMat = new THREE.MeshStandardMaterial({ color: 0x3c2619, roughness: 0.62 });
    const maneMat = new THREE.MeshStandardMaterial({ color: 0x2e2014, roughness: 0.96 });
    const maneHairMat = new THREE.MeshStandardMaterial({
      map: hairTexture,
      color: 0xf2dcc2,
      alphaTest: 0.28,
      side: THREE.DoubleSide,
      roughness: 0.92,
      metalness: 0,
      emissive: new THREE.Color(0x1a1008),
      emissiveIntensity: 0.35
    });
    const tuftMat = new THREE.MeshStandardMaterial({
      map: tuftTexture,
      color: 0xe8d0b4,
      alphaTest: 0.26,
      side: THREE.DoubleSide,
      roughness: 0.94,
      metalness: 0
    });
    const hoofMat = new THREE.MeshStandardMaterial({ color: 0x27231d, roughness: 0.82, metalness: 0.0 });
    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0c0705, roughness: 0.32, clearcoat: 0.22, clearcoatRoughness: 0.26,
      envMapIntensity: 0.08
    });
    const irisMat = new THREE.MeshPhysicalMaterial({
      color: 0x5b2f11, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08
    });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x050302 });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
    const skinDarkMat = new THREE.MeshStandardMaterial({ color: 0x4b2f20, roughness: 0.88 });
    const innerEarMat = new THREE.MeshStandardMaterial({
      color: 0x3b291d, roughness: 0.94, side: THREE.DoubleSide
    });

    const root = new THREE.Group();
    scene.add(root);
    const body = new THREE.Group();
    body.position.y = 2.90;
    root.add(body);

    // Torso ---------------------------------------------------------------
    const torso = new THREE.Mesh(makeBodyGeometry(), torsoMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    body.add(torso);


    // Neck ----------------------------------------------------------------
    const neckData = makeNeckGeometry();
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0.97, 0.36, 0);
    neckGroup.scale.set(1, 0.94, 1);
    body.add(neckGroup);

    const neck = new THREE.Mesh(neckData.geo, neckMat);
    neck.castShadow = true;
    neck.receiveShadow = true;
    neckGroup.add(neck);

    // The mane is a set of thin, alpha-cut hair cards rather than a row of
    // spikes. Several cards at slightly different depths create a soft crest.
    const mane = new THREE.Group();
    mane.castShadow = true;
    const maneRnd = mulberry32(0x8fa922);
    const neckTmp = new THREE.Vector3();
    const neckTang = new THREE.Vector3();
    const neckNormal = new THREE.Vector3();
    const maneBasePts = [];
    const maneBaseGeomRows = 100;

    for (let layer = 0; layer < 5; layer++) {
      const zOff = (layer - 2) * 0.017;
      const uOff = layer * 0.137 + 0.03;
      const heightScale = 0.72 + (2 - Math.abs(layer - 2)) * 0.115;
      const positions = [];
      const uvs = [];
      const indices = [];
      for (let i = 0; i <= maneBaseGeomRows; i++) {
        const t = 0.015 + (i / maneBaseGeomRows) * 0.975;
        neckData.curve.getPoint(t, neckTmp);
        neckData.curve.getTangent(t, neckTang).normalize();
        neckNormal.crossVectors(new THREE.Vector3(0, 0, 1), neckTang).normalize();
        const d = THREEEMath_lerpProfile(t, neckData.depths);
        const w = THREEEMath_lerpProfile(t, neckData.widths);
        const base = neckTmp.clone()
          .addScaledVector(neckNormal, d - 0.008)
          .add(new THREE.Vector3(0, 0, zOff));
        if (layer === 2) maneBasePts.push(base.clone());

        const h = (0.082 + Math.sin(Math.PI * t) * 0.060) * heightScale;
        const raked = neckNormal.clone()
          .addScaledVector(neckTang, -0.12)
          .add(new THREE.Vector3(0, 0.05, 0))
          .normalize();
        const tip = base.clone().addScaledVector(raked, h);
        tip.z += (maneRnd() - 0.5) * 0.006;

        positions.push(base.x, base.y, base.z, tip.x, tip.y, tip.z);
        uvs.push(t + uOff, 0, t + uOff, 1);
        if (i < maneBaseGeomRows) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const card = new THREE.Mesh(geo, maneHairMat);
      card.castShadow = true;
      card.receiveShadow = true;
      mane.add(card);
    }

    // A dark string of undercoat makes the root read solid from a distance.
    if (maneBasePts.length > 2) {
      const rootCurve = new THREE.CatmullRomCurve3(maneBasePts);
      const rootGeo = new THREE.TubeGeometry(rootCurve, 48, 0.014, 5, false);
      const rootMesh = new THREE.Mesh(rootGeo, maneMat);
      rootMesh.castShadow = true;
      mane.add(rootMesh);
    }
    neckGroup.add(mane);

    // The mane continues over the withers; this sweep also softens the
    // silhouette where the neck meets the barrel.
    const witherMane = new THREE.Group();
    const witherPts = [
      new THREE.Vector3(0.94, 0.88, 0),
      new THREE.Vector3(0.78, 0.90, 0),
      new THREE.Vector3(0.55, 0.86, 0),
      new THREE.Vector3(0.32, 0.795, 0),
      new THREE.Vector3(0.14, 0.735, 0)
    ];
    const witherCurve = new THREE.CatmullRomCurve3(witherPts);
    for (let layer = 0; layer < 2; layer++) {
      const zOff = (layer - 0.5) * 0.014;
      const positions = [], uvs = [], indices = [];
      const rows = 44;
      for (let i = 0; i <= rows; i++) {
        const t = i / rows;
        const p = witherCurve.getPoint(t);
        p.z = zOff;
        const height = 0.072 * (0.75 + Math.sin(Math.PI * t) * 0.3);
        positions.push(p.x, p.y, p.z, p.x - 0.012, p.y + height, p.z);
        uvs.push(t * 0.8 + layer * 0.17 + 0.04, 0, t * 0.8 + layer * 0.17 + 0.04, 1);
        if (i < rows) {
          const a = i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      const card = new THREE.Mesh(geo, maneHairMat);
      card.castShadow = true;
      card.receiveShadow = true;
      witherMane.add(card);
    }
    body.add(witherMane);

    // Head ----------------------------------------------------------------
    const headGroup = new THREE.Group();
    headGroup.position.set(1.06, 2.26, 0);
    headGroup.scale.set(1.08, 1.20, 1.14);
    headGroup.rotation.z = -0.17;
    neckGroup.add(headGroup);

    const skull = new THREE.Mesh(makeHeadSkullGeometry(), headMat);
    skull.castShadow = true;
    skull.receiveShadow = true;
    headGroup.add(skull);

    // Fill the occipital join into the neck; without this, the two open
    // lathes can show a dark slit at the back of the skull.
    const occiput = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), headMat);
    occiput.scale.set(0.105, 0.145, 0.145);
    occiput.position.set(-0.15, 0.02, 0);
    occiput.rotation.z = 0.2;
    occiput.castShadow = true;
    headGroup.add(occiput);

    // Lower jaw and cheek, tucked beneath the long muzzle.
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), muzzleMat);
    jaw.scale.set(0.167, 0.070, 0.086);
    jaw.position.set(compressHeadX(0.51), -0.105, 0);
    jaw.rotation.z = -0.045;
    jaw.castShadow = true;
    jaw.receiveShadow = true;
    headGroup.add(jaw);

    const chin = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), muzzleMat);
    chin.scale.set(0.046, 0.047, 0.064);
    chin.position.set(compressHeadX(0.79), -0.129, 0);
    chin.castShadow = true;
    headGroup.add(chin);

    // A soft, dark nose leather at the tip.
    const nosePad = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16),
      new THREE.MeshPhysicalMaterial({
        color: 0x37261a, roughness: 0.68, clearcoat: 0.08, clearcoatRoughness: 0.68
      })
    );
    nosePad.scale.set(0.032, 0.050, 0.088);
    nosePad.position.set(compressHeadX(0.914), -0.038, 0);
    nosePad.castShadow = true;
    nosePad.visible = false;

    // Mouth seam: a fine line wrapping each side of the muzzle.
    function mouthTube(sign) {
      const pts = [
        new THREE.Vector3(compressHeadX(0.535), -0.112, sign * 0.092),
        new THREE.Vector3(compressHeadX(0.60), -0.129, sign * 0.102),
        new THREE.Vector3(compressHeadX(0.68), -0.137, sign * 0.096),
        new THREE.Vector3(compressHeadX(0.76), -0.137, sign * 0.077),
        new THREE.Vector3(compressHeadX(0.835), -0.123, sign * 0.050),
        new THREE.Vector3(compressHeadX(0.892), -0.096, sign * 0.014)
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, 28, 0.0044, 5, false);
      const m = new THREE.Mesh(g, muzzleDarkMat);
      headGroup.add(m);
    }
    mouthTube(1);
    mouthTube(-1);
    // Philtrum.
    const philtrum = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(compressHeadX(0.87), -0.086, 0),
        new THREE.Vector3(compressHeadX(0.898), -0.090, 0),
        new THREE.Vector3(compressHeadX(0.922), -0.079, 0)
      ]), 12, 0.0032, 4, false),
      muzzleDarkMat
    );
    headGroup.add(philtrum);

    // A soft lower lip and chin give the end of the muzzle some anatomy.
    const lowerLip = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), muzzleMat);
    lowerLip.scale.set(0.045, 0.028, 0.072);
    lowerLip.position.set(compressHeadX(0.873), -0.112, 0);
    lowerLip.rotation.z = -0.06;
    lowerLip.castShadow = true;
    headGroup.add(lowerLip);
    const lipSeam = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(compressHeadX(0.835), -0.100, 0.060),
        new THREE.Vector3(compressHeadX(0.885), -0.107, 0.034),
        new THREE.Vector3(compressHeadX(0.925), -0.099, 0.0),
        new THREE.Vector3(compressHeadX(0.885), -0.107, -0.034),
        new THREE.Vector3(compressHeadX(0.835), -0.100, -0.060)
      ]), 24, 0.0032, 4, false),
      muzzleDarkMat
    );
    headGroup.add(lipSeam);

    // Nostrils: deep, comma-shaped slits in the soft nose leather.
    const nostrilGeo = new THREE.SphereGeometry(1, 18, 12);
    for (const s of [-1, 1]) {
      const n = new THREE.Mesh(nostrilGeo, new THREE.MeshBasicMaterial({ color: 0x120c08 }));
      n.scale.set(0.030, 0.013, 0.012);
      n.position.set(compressHeadX(0.908), -0.028, s * 0.077);
      n.rotation.x = s * 0.5;
      n.rotation.z = -0.38;
      headGroup.add(n);
    }

    // Eye sockets, glossy globes, horizontal pupils. Giraffe eyes are dark,
    // liquid and set far back, with heavy lashes.
    const eyes = [];
    const eyeRefs = {};
    function buildEye(s) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(compressHeadX(0.265), 0.063, s * 0.128);
      eyeGroup.userData.baseScale = new THREE.Vector3(1, 1, 1);
      headGroup.add(eyeGroup);

      const socket = new THREE.Mesh(new THREE.SphereGeometry(1, 22, 16), skinDarkMat);
      socket.scale.set(0.066, 0.051, 0.020);
      socket.position.set(-0.004, 0.005, -s * 0.003);
      eyeGroup.add(socket);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.031, 26, 20), eyeMat);
      eye.scale.set(0.96, 1.02, 0.58);
      eye.position.set(0.002, 0.0, s * 0.010);
      eyeGroup.add(eye);

      const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0175, 24), irisMat);
      iris.position.set(0.004, 0.0, s * 0.027);
      if (s < 0) iris.rotation.y = Math.PI;
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 16), pupilMat);
      pupil.scale.set(1.0, 0.36, 1.0);
      pupil.position.set(0.004, 0.0, s * 0.0285);
      if (s < 0) pupil.rotation.y = Math.PI;
      eyeGroup.add(pupil);

      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0030, 8, 6), glintMat);
      glint.position.set(0.0115, 0.010, s * 0.0295);
      eyeGroup.add(glint);

      // Heavy upper lid.
      const lid = new THREE.Mesh(new THREE.TorusGeometry(0.033, 0.0043, 6, 28, Math.PI * 1.12), skinDarkMat);
      lid.position.set(0.002, 0.008, s * 0.022);
      lid.rotation.z = 0.18;
      if (s < 0) lid.rotation.y = Math.PI;
      eyeGroup.add(lid);

      eyes.push(eyeGroup);
      eyeRefs[s > 0 ? 'right' : 'left'] = eyeGroup;
    }
    buildEye(1);
    buildEye(-1);

    // Eyelashes: short, backward-swept hairs along the upper rim.
    for (const s of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const lash = new THREE.Mesh(
          new THREE.ConeGeometry(0.0018, 0.023 + i * 0.002, 3),
          maneMat
        );
        const a = -0.8 + i * 0.24;
        lash.position.set(
          compressHeadX(0.265) + Math.cos(a) * 0.034,
          0.077 + Math.sin(a) * 0.034,
          s * 0.146
        );
        lash.rotation.z = a - 0.9;
        lash.rotation.x = s * 0.55;
        headGroup.add(lash);
      }
    }

    // Ears ----------------------------------------------------------------
    function makeEarGeometry(scale) {
      const s = scale || 1;
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.bezierCurveTo(0.018 * s, 0.090 * s, 0.120 * s, 0.142 * s, 0.232 * s, 0.105 * s);
      shape.bezierCurveTo(0.303 * s, 0.080 * s, 0.318 * s, 0.028 * s, 0.264 * s, -0.020 * s);
      shape.bezierCurveTo(0.174 * s, -0.081 * s, 0.046 * s, -0.059 * s, 0, 0);
      const geo = new THREE.ShapeGeometry(shape, 30);

      // ShapeGeometry uses raw x/y coordinates as UVs, which would sample a
      // tiny patch of coat. Normalise the UV island so the hide reads at the
      // correct scale on this small feature.
      geo.computeBoundingBox();
      const bb = geo.boundingBox;
      const uv = geo.attributes.uv;
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        uv.setXY(i,
          (x - bb.min.x) / Math.max(0.0001, bb.max.x - bb.min.x),
          (y - bb.min.y) / Math.max(0.0001, bb.max.y - bb.min.y));
        const cup = Math.sin(clamp(x / (0.286 * s), 0, 1) * Math.PI) * 0.014 * s;
        const edge = 1 - Math.abs(y) / (0.09 * s);
        pos.setZ(i, cup * clamp(edge, 0, 1));
      }
      uv.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    }

    const earPivots = {};
    function buildEar(s) {
      const pivot = new THREE.Group();
      pivot.position.set(-0.018, 0.155, s * 0.129);
      const normalTarget = new THREE.Vector3(0.66, 0.30, s * 0.68).normalize();
      let lengthDir = new THREE.Vector3(-0.23, 0.58, s * 0.78);
      lengthDir.addScaledVector(normalTarget, -lengthDir.dot(normalTarget)).normalize();
      const widthDir = new THREE.Vector3().crossVectors(normalTarget, lengthDir).normalize();
      const basis = new THREE.Matrix4().makeBasis(lengthDir, widthDir, normalTarget);
      pivot.quaternion.setFromRotationMatrix(basis);
      pivot.scale.set(1.12, 0.78, 1.06);
      headGroup.add(pivot);

      const outer = new THREE.Mesh(makeEarGeometry(1), earOuterMat);
      outer.castShadow = true;
      outer.receiveShadow = true;
      pivot.add(outer);

      const inner = new THREE.Mesh(makeEarGeometry(0.72), innerEarMat);
      inner.position.set(0.020, -0.002, 0.007);
      pivot.add(inner);

      // A soft wisp at the tip; the rest of the ear keeps a clean fur edge.
      for (let i = 0; i < 7; i++) {
        const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.0018, 0.030, 3), maneMat);
        tuft.position.set(0.265, 0.016 + i * 0.001, (i - 3) * 0.0025);
        tuft.rotation.z = -1.55 + i * 0.035;
        tuft.rotation.x = (i - 3) * 0.05;
        pivot.add(tuft);
      }

      pivot.userData.baseQuaternion = pivot.quaternion.clone();
      earPivots[s > 0 ? 'right' : 'left'] = pivot;
    }
    buildEar(1);
    buildEar(-1);

    // Ossicones: compact, club-shaped horn stubs with a dark, fuzzy cap.
    const ossiconeRefs = [];
    for (const s of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(0.055, 0.177, s * 0.061);
      group.rotation.x = s * 0.16;
      group.rotation.z = -0.025;
      headGroup.add(group);

      const hornProfile = [
        new THREE.Vector2(0.034, 0.000),
        new THREE.Vector2(0.031, 0.022),
        new THREE.Vector2(0.029, 0.060),
        new THREE.Vector2(0.036, 0.100),
        new THREE.Vector2(0.044, 0.135),
        new THREE.Vector2(0.042, 0.158),
        new THREE.Vector2(0.029, 0.174),
        new THREE.Vector2(0.008, 0.180)
      ];
      const hornGeo = new THREE.LatheGeometry(hornProfile, 16);
      const hornMat = new THREE.MeshStandardMaterial({
        color: 0x4c3524,
        roughness: 0.95,
        metalness: 0,
        bumpMap: repeatTexture(furBump, 2.5, 2.5),
        bumpScale: 0.007
      });
      const horn = new THREE.Mesh(hornGeo, hornMat);
      horn.castShadow = true;
      horn.receiveShadow = true;
      group.add(horn);

      // A crown of very short fuzz, plus three whisper-thin cards that read
      // as a soft tuft against the sky without becoming a shaving brush.
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * TAU + Math.sin(i * 3.7) * 0.23;
        const r = 0.014 + (i % 3) * 0.007;
        const hair = new THREE.Mesh(new THREE.ConeGeometry(0.0017, 0.020 + (i % 4) * 0.005, 3), maneMat);
        hair.position.set(Math.cos(a) * r, 0.172 + (i % 3) * 0.004, Math.sin(a) * r);
        hair.rotation.z = Math.cos(a) * 0.65;
        hair.rotation.x = -Math.sin(a) * 0.65;
        group.add(hair);
      }
      for (let p = 0; p < 3; p++) {
        const cardGeo = new THREE.PlaneGeometry(0.058, 0.070);
        cardGeo.translate(0, 0.035, 0);
        const card = new THREE.Mesh(cardGeo, tuftMat);
        card.position.set(0, 0.160, 0);
        card.rotation.y = p * Math.PI / 3;
        card.rotation.z = (p - 1) * 0.12;
        card.castShadow = false;
        group.add(card);
      }

      const baseRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.033, 0.008, 6, 18),
        new THREE.MeshStandardMaterial({ color: 0x5f4631, roughness: 0.95 })
      );
      baseRing.position.y = 0.004;
      baseRing.rotation.x = Math.PI / 2;
      group.add(baseRing);

      ossiconeRefs.push(group);
    }

    // A short, soft forelock falling between the ossicones.
    for (let i = 0; i < 15; i++) {
      const hair = new THREE.Mesh(new THREE.ConeGeometry(0.0023, 0.038 + (i % 4) * 0.012, 3), maneMat);
      hair.position.set(0.030 + (i % 3) * 0.010, 0.250, (i - 7) * 0.006);
      hair.rotation.z = -0.35 - (i % 4) * 0.10;
      hair.rotation.x = (i - 7) * 0.015;
      headGroup.add(hair);
    }

    // Legs ----------------------------------------------------------------
    const foreLengths = { upper: 1.28, lower: 1.42, hoof: 0.185 };
    const hindLengths = { upper: 1.22, lower: 1.54, hoof: 0.185 };
    const foreRadii = [
      { t: 0.00, rx: 0.185, rz: 0.165 },
      { t: 0.09, rx: 0.192, rz: 0.165 },
      { t: 0.30, rx: 0.150, rz: 0.128 },
      { t: 0.58, rx: 0.108, rz: 0.092 },
      { t: 0.82, rx: 0.088, rz: 0.078 },
      { t: 1.00, rx: 0.075, rz: 0.070 }
    ];
    const foreLowerRadii = [
      { t: 0.00, rx: 0.079, rz: 0.071 },
      { t: 0.16, rx: 0.074, rz: 0.067 },
      { t: 0.48, rx: 0.061, rz: 0.057 },
      { t: 0.72, rx: 0.061, rz: 0.057 },
      { t: 0.88, rx: 0.078, rz: 0.069 },
      { t: 0.96, rx: 0.080, rz: 0.071 },
      { t: 1.00, rx: 0.070, rz: 0.064 }
    ];
    const hindRadii = [
      { t: 0.00, rx: 0.240, rz: 0.185 },
      { t: 0.10, rx: 0.255, rz: 0.195 },
      { t: 0.34, rx: 0.205, rz: 0.150 },
      { t: 0.58, rx: 0.147, rz: 0.108 },
      { t: 0.80, rx: 0.105, rz: 0.086 },
      { t: 1.00, rx: 0.088, rz: 0.078 }
    ];
    const hindLowerRadii = [
      { t: 0.00, rx: 0.091, rz: 0.081 },
      { t: 0.12, rx: 0.082, rz: 0.073 },
      { t: 0.38, rx: 0.067, rz: 0.060 },
      { t: 0.70, rx: 0.062, rz: 0.056 },
      { t: 0.88, rx: 0.085, rz: 0.074 },
      { t: 0.97, rx: 0.082, rz: 0.071 },
      { t: 1.00, rx: 0.070, rz: 0.061 }
    ];

    const foreUpperGeo = makeLimbGeometry(foreLengths.upper, foreRadii, 20);
    const foreLowerGeo = makeLimbGeometry(foreLengths.lower, foreLowerRadii, 18);
    const hindUpperGeo = makeLimbGeometry(hindLengths.upper, hindRadii, 20);
    const hindLowerGeo = makeLimbGeometry(hindLengths.lower, hindLowerRadii, 18);
    const hoofGeo = makeHoofHalfGeometry();
    const jointGeo = new THREE.SphereGeometry(1, 18, 14);

    function createLeg(side, hind) {
      const hipX = hind ? -0.98 : 0.93;
      const hipY = hind ? -0.08 : -0.18;
      const hipZ = side * (hind ? 0.47 : 0.43);
      const anchorX = hind ? -1.03 : 1.04;
      const anchorZ = side * (hind ? 0.50 : 0.46);
      const lengths = hind ? hindLengths : foreLengths;
      const upperGeo = hind ? hindUpperGeo : foreUpperGeo;
      const lowerGeo = hind ? hindLowerGeo : foreLowerGeo;

      const legRoot = new THREE.Group();
      legRoot.position.set(hipX, hipY, hipZ);
      body.add(legRoot);

      const upperPivot = new THREE.Group();
      legRoot.add(upperPivot);
      const upper = new THREE.Mesh(upperGeo, upperLegMat);
      upper.castShadow = true;
      upper.receiveShadow = true;
      upperPivot.add(upper);

      const knee = new THREE.Mesh(jointGeo, upperLegMat);
      knee.scale.set(0.085, 0.100, 0.082);
      knee.position.y = -lengths.upper;
      knee.castShadow = true;
      upperPivot.add(knee);

      const lowerPivot = new THREE.Group();
      lowerPivot.position.y = -lengths.upper;
      upperPivot.add(lowerPivot);
      const lower = new THREE.Mesh(lowerGeo, lowerLegMat);
      lower.castShadow = true;
      lower.receiveShadow = true;
      lowerPivot.add(lower);

      const fetlock = new THREE.Mesh(jointGeo, lowerCreamMat);
      fetlock.scale.set(0.070, 0.072, 0.064);
      fetlock.position.y = -lengths.lower;
      fetlock.castShadow = true;
      lowerPivot.add(fetlock);

      const hoofPivot = new THREE.Group();
      hoofPivot.position.y = -lengths.lower;
      lowerPivot.add(hoofPivot);

      for (const hs of [-1, 1]) {
        const half = new THREE.Mesh(hoofGeo, hoofMat);
        half.position.z = hs * 0.034;
        half.rotation.y = hs * 0.035;
        half.scale.set(1.18, 1.0, 1.15);
        half.castShadow = true;
        half.receiveShadow = true;
        hoofPivot.add(half);
      }

      const ergot = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 5), maneMat);
      ergot.position.set(-0.045, -lengths.lower - 0.065, 0);
      ergot.rotation.z = 0.3;
      lowerPivot.add(ergot);

      return {
        side, hind, root: legRoot, upperPivot, lowerPivot, hoofPivot,
        lengths, hipX, hipY, hipZ, anchorX, anchorZ,
        upperAngle: 0, lowerAngle: 0, hoofAngle: 0,
        phaseOffset: hind ? (side > 0 ? 0.0 : 0.5) : (side > 0 ? 0.08 : 0.58)
      };
    }

    const legs = [
      createLeg(1, false),
      createLeg(-1, false),
      createLeg(1, true),
      createLeg(-1, true)
    ];

    // Tail ----------------------------------------------------------------
    const tailBase = new THREE.Group();
    tailBase.position.set(-1.39, 0.12, 0);
    tailBase.rotation.z = 0.28;
    body.add(tailBase);
    const tailSegments = [];
    const tailSegGeo = makeLimbGeometry(0.37, [
      { t: 0, rx: 0.041, rz: 0.041 },
      { t: 0.55, rx: 0.031, rz: 0.031 },
      { t: 1, rx: 0.024, rz: 0.024 }
    ], 8);
    let parent = tailBase;
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Group();
      if (i > 0) seg.position.y = -0.37;
      parent.add(seg);
      const m = new THREE.Mesh(tailSegGeo, i === 0 ? upperLegMat : lowerLegMat);
      m.castShadow = true;
      seg.add(m);
      tailSegments.push(seg);
      parent = seg;
    }
    const tailTuftGroup = new THREE.Group();
    tailTuftGroup.position.y = -0.37;
    parent.add(tailTuftGroup);
    for (let i = 0; i < 22; i++) {
      const len = 0.22 + (i % 5) * 0.025;
      const hair = new THREE.Mesh(new THREE.ConeGeometry(0.0075, len, 4), maneMat);
      const a = (i / 22) * TAU;
      hair.position.set(Math.cos(a) * 0.032, -0.02, Math.sin(a) * 0.032);
      hair.rotation.z = Math.cos(a) * 0.12;
      hair.rotation.x = Math.sin(a) * 0.12;
      hair.castShadow = true;
      tailTuftGroup.add(hair);
    }

    // Flies and dust feel encoded with small life: a few oxpeckers perched
    // on the withers and neck. They are intentionally understated.
    const birdMat = new THREE.MeshStandardMaterial({ color: 0x5c3c25, roughness: 0.8 });
    const birdBeak = new THREE.MeshStandardMaterial({ color: 0xcd8b3a, roughness: 0.6 });
    const birds = [];
    function makeBird(parentObj, pos, scale, seed) {
      const g = new THREE.Group();
      g.position.copy(pos);
      g.scale.setScalar(scale);
      parentObj.add(g);
      const bodyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), birdMat);
      bodyMesh.scale.set(0.07, 0.045, 0.036);
      bodyMesh.rotation.z = -0.18;
      bodyMesh.castShadow = true;
      g.add(bodyMesh);
      const head = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), birdMat);
      head.scale.set(0.032, 0.032, 0.028);
      head.position.set(0.052, 0.035, 0);
      g.add(head);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.045, 5), birdBeak);
      beak.position.set(0.087, 0.029, 0);
      beak.rotation.z = -Math.PI / 2;
      g.add(beak);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.10, 4), birdMat);
      tail.position.set(-0.085, 0.014, 0);
      tail.rotation.z = Math.PI / 2 - 0.22;
      g.add(tail);
      g.userData.seed = seed;
      g.userData.base = pos.clone();
      birds.push(g);
      return g;
    }
    makeBird(body, new THREE.Vector3(0.30, 0.79, 0.10), 0.80, 0.1);
    makeBird(body, new THREE.Vector3(-0.36, 0.69, -0.12), 0.70, 1.7);

    // Store all the bits the animation loop needs.
    const rig = {
      root, body, torso, neckGroup, neck, headGroup, skull, muzzle: nosePad, jaw,
      ears: earPivots, eyes, eyeRefs, ossicones: ossiconeRefs,
      legs, tailBase, tailSegments, tailTuftGroup, birds,
      mane,
      materials: { torsoMat, neckMat, headMat, upperLegMat, lowerLegMat, hoofMat },
      gaitPeriod: 2.12,
      duty: 0.64,
      speed: 0.72,
      pathRadius: 10.5
    };
    return rig;
  }

  // --------------------------------------------------------------------------
  // Atmospheric dust / hoof dust
  // --------------------------------------------------------------------------
  function makeDustSystem(scene) {
    const COUNT = 260;
    const positions = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT);
    const alphas = new Float32Array(COUNT);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setDrawRange(0, COUNT);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color(0xc8a77b) }
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * 560.0 / max(1.0, -mv.z), 0.7, 48.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = aAlpha;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.05, d) * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 4;
    scene.add(points);

    const parts = [];
    for (let i = 0; i < COUNT; i++) {
      parts.push({
        active: false,
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, life: 1,
        size: 0.1, alpha: 0
      });
    }
    let cursor = 0;
    const rnd = mulberry32(0xb10f1);

    function spawn(x, y, z, count, strength) {
      for (let n = 0; n < count; n++) {
        const p = parts[cursor];
        cursor = (cursor + 1) % COUNT;
        p.active = true;
        p.x = x + (rnd() - 0.5) * 0.34;
        p.y = y + rnd() * 0.04;
        p.z = z + (rnd() - 0.5) * 0.34;
        const a = rnd() * TAU;
        const v = 0.06 + rnd() * 0.3 * strength;
        p.vx = Math.cos(a) * v;
        p.vz = Math.sin(a) * v;
        p.vy = 0.10 + rnd() * 0.32;
        p.age = 0;
        p.life = 0.9 + rnd() * 1.6;
        p.size = 0.10 + rnd() * 0.22;
        p.alpha = 0.28 + rnd() * 0.30;
      }
    }

    function update(dt, wind) {
      for (let i = 0; i < COUNT; i++) {
        const p = parts[i];
        if (!p.active) {
          alphas[i] = 0;
          sizes[i] = 0;
          continue;
        }
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          alphas[i] = 0;
          sizes[i] = 0;
          continue;
        }
        p.vy -= dt * 0.07;
        p.vx *= 1 - dt * 0.65;
        p.vz *= 1 - dt * 0.65;
        p.x += (p.vx + wind * 0.04) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = p.age / p.life;
        positions[i * 3] = p.x;
        positions[i * 3 + 1] = p.y;
        positions[i * 3 + 2] = p.z;
        sizes[i] = p.size * (0.65 + t * 1.8);
        alphas[i] = p.alpha * Math.sin(Math.min(1, t) * Math.PI) * (1 - t * 0.55);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    }

    return { spawn, update, points };
  }

  // --------------------------------------------------------------------------
  // Birds in the middle distance
  // --------------------------------------------------------------------------
  function createSkyBirds(scene) {
    const group = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color: 0x2c2a22, transparent: true, opacity: 0.55 });
    const birds = [];
    const rnd = mulberry32(0x71c3);
    for (let i = 0; i < 7; i++) {
      const pts = new Float32Array(9);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      group.add(line);
      const ca = rnd() * TAU;
      const cr = 26 + rnd() * 35;
      birds.push({
        line,
        pts,
        center: new THREE.Vector3(
          Math.cos(ca) * cr,
          17 + rnd() * 13,
          Math.sin(ca) * cr
        ),
        radius: 8 + rnd() * 18,
        speed: 0.014 + rnd() * 0.018,
        phase: rnd() * TAU,
        scale: 0.8 + rnd() * 1.2,
        flap: 0.7 + rnd() * 1.2
      });
    }
    scene.add(group);
    return {
      update(t) {
        for (const b of birds) {
          const a = b.phase + t * b.speed;
          const x = b.center.x + Math.cos(a) * b.radius;
          const z = b.center.z + Math.sin(a) * b.radius;
          const y = b.center.y + Math.sin(a * 1.7) * 2.0;
          const flap = Math.sin(t * b.flap + b.phase * 5.0) * 0.5;
          const s = b.scale;
          b.pts[0] = x; b.pts[1] = y; b.pts[2] = z;
          b.pts[3] = x - 0.72 * s; b.pts[4] = y + (0.25 + flap) * s; b.pts[5] = z + 0.20 * s;
          b.pts[6] = x + 0.72 * s; b.pts[7] = y + (0.25 - flap) * s; b.pts[8] = z - 0.20 * s;
          b.line.geometry.attributes.position.needsUpdate = true;
        }
      }
    };
  }

  function createTermiteMounds(scene, renderer) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x8b6d4d,
      roughness: 1,
      metalness: 0,
      bumpMap: makeGroundBump(renderer),
      bumpScale: 0.05
    });
    const rnd = mulberry32(0x2e4a1f);
    const positions = [
      { x: -24, z: -26, s: 1.15 },
      { x: 29, z: 14, s: 0.8 },
      { x: -34, z: 34, s: 1.35 },
      { x: 45, z: -33, s: 1.0 }
    ];
    for (const pos of positions) {
      const h = (1.25 + rnd() * 1.0) * pos.s;
      const points = [
        new THREE.Vector2(0.0, 0),
        new THREE.Vector2(0.72, 0.03),
        new THREE.Vector2(0.56, 0.35),
        new THREE.Vector2(0.42, 0.66),
        new THREE.Vector2(0.34, 1.0),
        new THREE.Vector2(0.18, 1.3),
        new THREE.Vector2(0.08, 1.55),
        new THREE.Vector2(0.015, 1.65)
      ];
      const geo = new THREE.LatheGeometry(points, 22);
      const arr = geo.attributes.position;
      for (let i = 0; i < arr.count; i++) {
        const x = arr.getX(i);
        const y = arr.getY(i);
        const z = arr.getZ(i);
        const a = Math.atan2(z, x);
        const bump = 1 + Math.sin(a * 5 + y * 7) * 0.06 + Math.sin(a * 11 - y * 15) * 0.025;
        arr.setX(i, x * bump);
        arr.setZ(i, z * bump);
        arr.setY(i, y * h);
      }
      geo.computeVertexNormals();
      const mound = new THREE.Mesh(geo, mat);
      mound.position.set(pos.x, terrainHeight(pos.x, pos.z), pos.z);
      mound.rotation.y = rnd() * TAU;
      mound.scale.set(0.8 + rnd() * 0.4, 1, 0.8 + rnd() * 0.4);
      mound.castShadow = true;
      mound.receiveShadow = true;
      scene.add(mound);
    }
  }

  function createAirMotes(scene) {
    const count = 420;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const sizes = new Float32Array(count);
    const rnd = mulberry32(0x8f2d14);
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const r = 6 + Math.sqrt(rnd()) * 40;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.25 + rnd() * 5.0;
      positions[i * 3 + 2] = Math.sin(a) * r;
      seeds[i] = rnd() * TAU;
      sizes[i] = 0.02 + rnd() * 0.08;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0xffdfaa) }
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aSize;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float t = uTime * 0.16 + aSeed;
          p.x += sin(t * 0.7 + position.y) * 0.8;
          p.z += cos(t * 0.52 + position.x * 0.15) * 0.7;
          p.y += sin(t * 0.9 + position.z * 0.1) * 0.28;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(aSize * 380.0 / max(1.0, -mv.z), 0.7, 10.0);
          gl_Position = projectionMatrix * mv;
          vAlpha = 0.16 + 0.24 * (0.5 + 0.5 * sin(t * 1.7));
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = length(c);
          float a = smoothstep(0.5, 0.06, d) * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    scene.add(points);
    return { uniforms: mat.uniforms, update(t) { mat.uniforms.uTime.value = t; } };
  }

  // --------------------------------------------------------------------------
  // Camera orbit
  // --------------------------------------------------------------------------
  function createCameraRig(camera, canvas) {
    const rig = {
      yaw: 0.72,
      pitch: 0.075,
      radius: 11.9,
      targetYaw: 0.72,
      targetPitch: 0.075,
      targetRadius: 11.9,
      target: new THREE.Vector3(),
      initialized: false,
      dragging: false,
      lastX: 0,
      lastY: 0,
      idleTime: 0
    };

    const pointers = new Map();
    let pinchStartDistance = 0;
    let pinchStartRadius = 0;
    let wasPinching = false;

    canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      rig.idleTime = 0;
      if (pointers.size === 1) {
        rig.dragging = true;
        rig.lastX = e.clientX;
        rig.lastY = e.clientY;
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()];
        pinchStartDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchStartRadius = rig.targetRadius;
        rig.dragging = false;
        wasPinching = true;
      }
      canvas.setPointerCapture(e.pointerId);
    });
    window.addEventListener('pointermove', (e) => {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (pointers.size === 2) {
        const pts = [...pointers.values()];
        const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (pinchStartDistance > 4 && d > 4) {
          rig.targetRadius = clamp(pinchStartRadius * (pinchStartDistance / d), 9.3, 22.0);
        }
        return;
      }
      if (!rig.dragging) return;
      const dx = e.clientX - rig.lastX;
      const dy = e.clientY - rig.lastY;
      rig.lastX = e.clientX;
      rig.lastY = e.clientY;
      rig.targetYaw -= dx * 0.0045;
      rig.targetPitch = clamp(rig.targetPitch + dy * 0.0035, -0.01, 0.62);
      rig.idleTime = 0;
    });
    const endDrag = (e) => {
      if (e && e.pointerId !== undefined) pointers.delete(e.pointerId);
      if (pointers.size === 0) {
        rig.dragging = false;
        wasPinching = false;
      } else if (pointers.size === 1 && wasPinching) {
        const p = [...pointers.values()][0];
        rig.lastX = p.x;
        rig.lastY = p.y;
        rig.dragging = true;
        wasPinching = false;
      }
      if (e && e.pointerId !== undefined && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      rig.targetRadius = clamp(rig.targetRadius * (1 + e.deltaY * 0.0011), 9.3, 22.0);
      rig.idleTime = -4;
    }, { passive: false });

    function update(dt, desiredTarget, timeElapsed) {
      rig.idleTime += dt;
      if (!rig.initialized) {
        rig.target.copy(desiredTarget);
        rig.initialized = true;
      } else {
        const k = 1 - Math.exp(-2.4 * dt);
        rig.target.lerp(desiredTarget, k);
      }
      rig.yaw = damp(rig.yaw, rig.targetYaw, 9, dt);
      rig.pitch = damp(rig.pitch, rig.targetPitch, 9, dt);
      rig.radius = damp(rig.radius, rig.targetRadius, 5, dt);

      // The camera has a very slow, barely perceptible breathing drift.
      const drift = Math.sin(timeElapsed * 0.073) * 0.012 + Math.sin(timeElapsed * 0.023 + 1.8) * 0.006;
      const yaw = rig.yaw + drift;
      const pitch = rig.pitch;
      const r = rig.radius;
      const h = Math.cos(pitch) * r;
      const px = rig.target.x + Math.sin(yaw) * h;
      const pz = rig.target.z + Math.cos(yaw) * h;
      const py = rig.target.y + Math.sin(pitch) * r + 0.30 + Math.sin(timeElapsed * 0.41) * 0.010;

      camera.position.set(px, py, pz);
      camera.lookAt(rig.target.x, rig.target.y + 0.08, rig.target.z);
    }
    rig.update = update;
    return rig;
  }

  // --------------------------------------------------------------------------
  // Animation
  // --------------------------------------------------------------------------
  function makeGiraffeAnimator(rig, scene, dust) {
    const TAU2 = Math.PI * 2;
    const period = rig.gaitPeriod;
    const duty = rig.duty;
    const speed = rig.speed;
    const pathRadius = rig.pathRadius;
    const startAngle = 0.0;
    let walkTime = 0;
    let visualTime = 0;

    const state = {
      backgroundTime: 0,
      blinkIn: 2.8,
      blinkAge: 99,
      earL: { next: 2.0, age: 99, dur: 0.4 },
      earR: { next: 4.7, age: 99, dur: 0.4 },
      tailNext: 5.0,
      tailFlick: 0,
      random: mulberry32(0x13aa90),
      prevPhases: [0.2, 0.3, 0.4, 0.5],
      initialised: false
    };

    const tempTarget = new THREE.Vector3();
    const tempWorld = new THREE.Vector3();
    const plantWorld = new THREE.Vector3();
    const nextPlant = new THREE.Vector3();
    const qFlick = new THREE.Quaternion();
    const xAxis = new THREE.Vector3(1, 0, 0);

    function pathPose(t) {
      const angle = startAngle + (speed / pathRadius) * t;
      return {
        angle,
        x: Math.cos(angle) * pathRadius,
        z: Math.sin(angle) * pathRadius,
        yaw: -angle - Math.PI / 2
      };
    }

    function localToWorldYaw(localX, localZ, pose) {
      const c = Math.cos(pose.yaw);
      const s = Math.sin(pose.yaw);
      return {
        x: pose.x + c * localX + s * localZ,
        z: pose.z - s * localX + c * localZ
      };
    }

    function footAtTouchdown(time, leg) {
      const pose = pathPose(time);
      const stride = speed * period * duty * 0.5;
      const p = localToWorldYaw(leg.anchorX + stride, leg.anchorZ, pose);
      return new THREE.Vector3(p.x, terrainHeight(p.x, p.z) + leg.lengths.hoof + 0.006, p.z);
    }

    function setGiraffeBase(walk) {
      const pose = pathPose(walk);
      rig.root.position.set(pose.x, terrainHeight(pose.x, pose.z), pose.z);
      rig.root.rotation.y = pose.yaw;
    }

    function solveLeg(leg, targetBody, toeAngle) {
      const dx = targetBody.x - leg.hipX;
      const dy = targetBody.y - leg.hipY;
      const dz = targetBody.z - leg.hipZ;
      const L1 = leg.lengths.upper;
      const L2 = leg.lengths.lower;
      let d = Math.sqrt(dx * dx + dy * dy);
      const maxD = L1 + L2 - 0.002;
      const minD = Math.abs(L1 - L2) + 0.025;
      d = clamp(d, minD, maxD);

      const alpha = Math.atan2(dx, Math.max(0.0001, -dy));
      const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
      const A = Math.acos(cosA);
      const theta1 = alpha - A;
      const kx = L1 * Math.sin(theta1);
      const ky = -L1 * Math.cos(theta1);
      const theta2 = Math.atan2(dx - kx, Math.max(0.0001, -(dy - ky)));

      leg.upperPivot.rotation.z = theta1;
      leg.lowerPivot.rotation.z = theta2 - theta1;
      leg.hoofPivot.rotation.z = -theta2 + toeAngle;
      leg.upperAngle = theta1;
      leg.lowerAngle = theta2;
      leg.hoofAngle = toeAngle;
    }

    function updateWalk(dt) {
      walkTime += dt;
      visualTime += dt;
      const gait = (walkTime / period) * TAU2;
      setGiraffeBase(walkTime);

      const bob = 0.032 * Math.sin(gait * 2 + 0.4);
      const roll = 0.026 * Math.sin(gait + 0.25);
      const pitch = 0.010 * Math.sin(gait * 2 + 1.1);
      rig.body.position.y = 2.90 + bob;
      rig.body.rotation.x = roll;
      rig.body.rotation.z = pitch;
      rig.body.rotation.y = 0.006 * Math.sin(gait + 0.8);

      // Neck swing counterbalances the pacing gait, while the head stays
      // comparatively level.
      rig.neckGroup.rotation.x = 0.038 * Math.sin(gait + 0.5) - roll * 0.7;
      rig.neckGroup.rotation.z = 0.016 * Math.sin(gait * 2 + 0.4) + 0.006 * Math.sin(gait);
      rig.neckGroup.rotation.y = 0.012 * Math.sin(gait + 0.2);
      rig.headGroup.rotation.x = -rig.neckGroup.rotation.x * 0.72 + 0.009 * Math.sin(gait * 2 + 1.0);
      rig.headGroup.rotation.z = -0.11 - rig.neckGroup.rotation.z * 0.5 + 0.007 * Math.sin(gait * 2 + 2.4);
      rig.headGroup.rotation.y = -rig.neckGroup.rotation.y * 0.65 +
        0.055 * Math.sin(visualTime * 0.13 + 1.4) +
        0.016 * Math.sin(visualTime * 0.47 + 0.3);
      rig.headGroup.rotation.z += 0.010 * Math.sin(visualTime * 0.085 + 2.0);

      rig.birds.forEach((bird, i) => {
        bird.position.y = bird.userData.base.y + Math.sin(visualTime * 2.2 + i) * 0.004;
        bird.rotation.y = Math.sin(visualTime * 0.43 + i * 2.1) * 0.12;
      });

      // Tail: relaxed pendulum plus a private, occasional flick.
      state.tailNext -= dt;
      if (state.tailNext <= 0) {
        state.tailNext = 4.5 + state.random() * 7.0;
        state.tailFlick = 1;
      }
      state.tailFlick = damp(state.tailFlick, 0, 1.8, dt);
      const flick = state.tailFlick * Math.sin(visualTime * 13.0) * 0.10;
      rig.tailBase.rotation.z = 0.28 + 0.055 * Math.sin(gait + 1.6) + flick;
      rig.tailBase.rotation.x = 0.02 * Math.sin(gait * 0.5 + 0.4);
      rig.tailSegments.forEach((seg, i) => {
        seg.rotation.z = (i === 0 ? 0.02 : 0.035) * Math.sin(gait + 1.1 + i * 0.5) +
          flick * (0.4 + i * 0.2);
        seg.rotation.x = 0.02 * Math.sin(gait * 0.7 + i);
      });

      // Ear flicks, asynchronous and animal-small.
      for (const key of ['earL', 'earR']) {
        const ear = rig.ears[key === 'earL' ? 'left' : 'right'];
        const es = state[key];
        es.next -= dt;
        if (es.next <= 0) {
          es.next = 3.0 + state.random() * 6.5;
          es.age = 0;
          es.dur = 0.32 + state.random() * 0.20;
        }
        es.age += dt;
        let angle = 0;
        if (es.age < es.dur) {
          const u = es.age / es.dur;
          angle = Math.sin(u * Math.PI) * 0.24;
        }
        if (ear) {
          qFlick.setFromAxisAngle(xAxis, angle * (key === 'earL' ? -1 : 1));
          ear.quaternion.copy(ear.userData.baseQuaternion).multiply(qFlick);
        }
      }

      // Blink.
      state.blinkIn -= dt;
      if (state.blinkIn <= 0) {
        state.blinkIn = 3.2 + state.random() * 5.4;
        state.blinkAge = 0;
      }
      state.blinkAge += dt;
      const blink = state.blinkAge < 0.16 ? 0.16 + 0.84 * Math.abs(Math.cos(state.blinkAge / 0.16 * Math.PI)) : 1;
      for (const eye of rig.eyes) {
        eye.scale.y = blink;
      }

      // A barely visible breath in the ribcage.
      rig.torso.scale.y = 1 + Math.sin(visualTime * 1.25) * 0.0014;

      // Legs. Each foot is planted in world space during stance and travels
      // along a lifted arc during swing, so the body glides over a real gait.
      rig.body.updateMatrixWorld(true);
      rig.root.updateMatrixWorld(true);
      const stride = speed * period * duty * 0.5;
      const maxStride = stride;

      for (let i = 0; i < rig.legs.length; i++) {
        const leg = rig.legs[i];
        const rawPhase = walkTime / period + leg.phaseOffset;
        const phase = ((rawPhase % 1) + 1) % 1;
        const touchTime = walkTime - phase * period;
        const touch = footAtTouchdown(touchTime, leg);
        plantWorld.copy(touch);
        let toe = 0;
        let swingT = 0;

        if (phase >= duty) {
          const s = (phase - duty) / (1 - duty);
          swingT = s;
          const next = footAtTouchdown(touchTime + period, leg);
          nextPlant.copy(next);
          const e = s * s * (3 - 2 * s);
          const lift = Math.sin(Math.PI * Math.pow(s, 0.86));
          tempWorld.set(
            lerp(plantWorld.x, nextPlant.x, e),
            lerp(plantWorld.y, nextPlant.y, e) + lift * (leg.hind ? 0.205 : 0.185),
            lerp(plantWorld.z, nextPlant.z, e)
          );
          toe = Math.sin(Math.PI * s) * 0.27;
        } else {
          tempWorld.copy(plantWorld);
        }

        // The IK is solved in the body's sagittal plane. The small lateral
        // drift of the circular path is absorbed under the belly.
        tempTarget.copy(tempWorld);
        rig.body.worldToLocal(tempTarget);
        solveLeg(leg, tempTarget, toe);

        // Dust when a hoof lands.
        if (state.initialised) {
          const prev = state.prevPhases[i];
          if (phase < prev - 0.5) {
            dust.spawn(tempWorld.x, terrainHeight(tempWorld.x, tempWorld.z) + 0.03, tempWorld.z,
              7 + (state.random() * 5 | 0), 1.15);
          }
        }
        state.prevPhases[i] = phase;
        leg.currentPhase = phase;
        leg.swingT = swingT;
        leg.worldFoot = tempWorld.clone();
      }
      state.initialised = true;
    }

    function updateIdle(dt) {
      // Only used if motion is paused from the developer console.
      visualTime += dt;
    }

    return {
      update(dt, motionEnabled) {
        if (motionEnabled !== false) updateWalk(dt);
        else updateIdle(dt);
      },
      get walkTime() { return walkTime; },
      get visualTime() { return visualTime; },
      setWalkTime(t) { walkTime = t; visualTime = t; }
    };
  }

  // --------------------------------------------------------------------------
  // Entry point
  // --------------------------------------------------------------------------
  function init() {
    const canvas = document.getElementById('scene');
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
    // Keep the image crisp on small/retina windows without turning large
    // displays into a fill-rate test.
    const pixelRatio = () => {
      const w = window.innerWidth, h = window.innerHeight;
      return Math.max(1, Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(3200000 / Math.max(1, w * h))));
    };
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(fogColor, 0.0057);

    const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.1, 700);
    scene.add(camera);

    const sky = createSky(scene);
    scene.environment = createEnvironmentMap(renderer);

    // Warm key, cool sky fill, and a whisper of bounce.
    const sun = new THREE.DirectionalLight(0xffd0a1, 2.55);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -7.5;
    sun.shadow.camera.right = 7.5;
    sun.shadow.camera.top = 8.5;
    sun.shadow.camera.bottom = -6.5;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.00025;
    sun.shadow.normalBias = 0.018;
    sun.shadow.radius = 3.0;
    sun.shadow.blurSamples = 12;
    scene.add(sun);
    scene.add(sun.target);

    const hemi = new THREE.HemisphereLight(0xa6c3d5, 0x8f7552, 1.32);
    scene.add(hemi);

    const fill = new THREE.DirectionalLight(0xb7d1e2, 0.40);
    fill.position.set(28, 17, 26);
    scene.add(fill);

    // A soft camera-side fill, like the cool sky bounce a photographer would
    // use to open up the shadow side of the coat.
    const cameraFill = new THREE.DirectionalLight(0xd7e2e7, 1.12);
    scene.add(cameraFill);
    scene.add(cameraFill.target);

    const warmBounce = new THREE.DirectionalLight(0xffbc82, 0.32);
    warmBounce.position.set(-14, -2, -30);
    scene.add(warmBounce);

    createGround(scene, renderer);
    createDistantLand(scene);
    const grass = createGrass(scene, renderer);
    const treeWind = createTrees(scene, renderer);
    createRocks(scene);
    const airMotes = createAirMotes(scene);

    const textures = {
      hideTexture: makeHideTexture(renderer),
      muzzleTexture: makeMuzzleTexture(renderer),
      furBump: makeFurBumpTexture(renderer),
      hairTexture: makeHairTexture(renderer),
      earTexture: makeEarTexture(renderer),
      tuftTexture: makeTuftTexture(renderer)
    };
    const giraffe = buildGiraffe(scene, renderer, textures);
    const dust = makeDustSystem(scene);
    const skyBirds = createSkyBirds(scene);
    const cameraRig = createCameraRig(camera, canvas);
    const animator = makeGiraffeAnimator(giraffe, scene, dust);

    const clock = new THREE.Clock();
    let elapsed = 0;
    let firstFrame = true;
    let paused = false;

    // Start with the feet in a natural spread for the opening frame.
    animator.setWalkTime(0.9);
    animator.update(0, true);

    const desiredCameraTarget = new THREE.Vector3();
    const lightTarget = new THREE.Vector3();

    function onResize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setPixelRatio(pixelRatio());
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.fov = w / h < 1.0 ? 42 : 34;
      camera.updateProjectionMatrix();
      if (w / h < 0.8) cameraRig.targetRadius = Math.max(cameraRig.targetRadius, 14.0);
    }
    window.addEventListener('resize', onResize);
    onResize();

    function frame() {
      requestAnimationFrame(frame);
      const rawDt = clock.getDelta();
      const dt = Math.min(0.05, rawDt);
      elapsed += dt;

      animator.update(dt, !paused);

      // The sun travels with the animal, keeping the shadow map concentrated
      // around the subject while the world stays fixed.
      const rootPos = giraffe.root.position;
      sun.target.position.set(rootPos.x, rootPos.y + 2.4, rootPos.z);
      sun.position.copy(sun.target.position).addScaledVector(sunDirection, 42);
      sun.target.updateMatrixWorld();
      sun.updateMatrixWorld();

      desiredCameraTarget.set(
        rootPos.x,
        rootPos.y + 3.18 + Math.sin(elapsed * 0.42) * 0.012,
        rootPos.z
      );
      cameraRig.update(dt, desiredCameraTarget, elapsed);
      cameraFill.position.copy(camera.position).add(new THREE.Vector3(0, 1.0, 0));
      cameraFill.target.position.set(rootPos.x, rootPos.y + 2.2, rootPos.z);
      cameraFill.target.updateMatrixWorld();
      cameraFill.updateMatrixWorld();
      sky.sky.position.copy(camera.position);
      sky.uniforms.uTime.value = elapsed;
      grass.windUniform.value = elapsed;
      treeWind.value = elapsed;
      airMotes.update(elapsed);
      skyBirds.update(elapsed);
      dust.update(dt, Math.sin(elapsed * 0.2) * 0.2);

      renderer.render(scene, camera);

      if (firstFrame) {
        firstFrame = false;
        setTimeout(() => {
          const loader = document.getElementById('loader');
          if (loader) loader.classList.add('done');
        }, 350);
      }
    }
    requestAnimationFrame(frame);

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        paused = !paused;
        e.preventDefault();
      }
    });

    // Expose a tiny handle for curious eyes and for visual debugging.
    window.GIRAFFE = {
      renderer, scene, camera, giraffe, animator, dust, cameraRig,
      sun, sky, pause(value) { paused = !!value; },
      get paused() { return paused; },
      setTime(t) { animator.setWalkTime(t); elapsed = t; animator.update(0, true); },
      snapshot() { renderer.render(scene, camera); }
    };
  }

  function boot() {
    try {
      init();
    } catch (err) {
      console.error(err);
      const loader = document.getElementById('loader');
      if (loader) {
        loader.innerHTML =
          '<div class="loader-inner" style="max-width:340px;padding:24px">' +
          '<div class="loader-word">The savanna is hidden.</div>' +
          '<p style="font-family:Georgia,serif;font-size:14px;line-height:1.6;color:rgba(237,223,201,.65)">' +
          'This scene needs WebGL. Try a current version of Chrome, Firefox, Safari, or Edge with hardware acceleration enabled.' +
          '</p></div>';
      }
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    setTimeout(boot, 80);
  } else {
    window.addEventListener('DOMContentLoaded', () => setTimeout(boot, 80));
  }
})();
