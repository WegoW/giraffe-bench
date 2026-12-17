/* Savanna environment: sky, lighting, ground, acacias, grass, ridges and dust. */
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

  function createSky(sunDir) {
    const uniforms = {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color('#2a6aa6') },
      uMid: { value: new THREE.Color('#5d9fd4') },
      uHorizon: { value: new THREE.Color('#f8d8ab') },
      uGround: { value: new THREE.Color('#eed2a8') },
      uSunColor: { value: new THREE.Color('#ffdfaa') }
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = viewMatrix * vec4(position, 0.0);
          gl_Position = projectionMatrix * mv;
          gl_Position.z = gl_Position.w;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir, uZenith, uMid, uHorizon, uGround, uSunColor;
        uniform float uTime;
        varying vec3 vDir;
        float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                     mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float a = 0.5, s = 0.0;
          for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(11.7, 5.3); a *= 0.5; }
          return s;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          float tt = pow(clamp(h, 0.0, 1.0), 0.52);
          vec3 col = mix(uMid, uZenith, tt);
          // narrow golden haze hugging the horizon, quickly giving way to open blue sky
          float hz = smoothstep(0.0, 0.095, h);
          col = mix(uHorizon, col, hz);
          float goldenLow = smoothstep(0.035, 0.11, h);
          col = mix(col * vec3(1.06, 0.98, 0.90), col, goldenLow);
          // warm amber belt just above the horizon, strongest toward the sun
          float warmBelt = exp(-pow((h - 0.040) / 0.040, 2.0));
          float az = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
          col = mix(col, vec3(0.95, 0.62, 0.36), warmBelt * (0.10 + 0.24 * az));
          if (h < 0.0) col = mix(uHorizon, uGround, smoothstep(0.0, 0.09, -h));
          float sd = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (pow(sd, 1400.0) * 10.0 + pow(sd, 90.0) * 0.55 + pow(sd, 8.0) * 0.18);
          // thin high cirrus, stretched toward the horizon
          if (h > 0.015) {
            vec2 cp = d.xz / (d.y + 0.28);
            cp = vec2(cp.x * 0.55 + cp.y * 0.18, cp.y * 1.4 - cp.x * 0.12);
            float cl = fbm(cp * 1.25 + vec2(uTime * 0.004, 0.0));
            float cl2 = fbm(cp * 2.8 + vec2(5.2 - uTime * 0.003, 1.3));
            cl = smoothstep(0.48, 0.80, cl * 0.70 + cl2 * 0.30);
            float band = smoothstep(0.07, 0.24, h) * (1.0 - smoothstep(0.62, 0.98, h) * 0.65);
            vec3 cloudCol = mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.82, 0.66), pow(sd, 2.0) * 0.8);
            col = mix(col, cloudCol, cl * band * 0.50);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;
    return { mesh, uniforms };
  }

  function createRidge(z, xMin, xMax, width, opts) {
    const N = 220;
    const pos = [], col = [], idx = [];
    const cTop = new THREE.Color(opts.top), cBase = new THREE.Color(opts.base);
    const ph = opts.phase || [0, 0, 0, 0];
    const bump = (x) => {
      const u = x / 100;
      const hs =
        Math.sin(u * 0.55 + ph[0]) * 0.42 +
        Math.sin(u * 1.37 + ph[1]) * 0.22 +
        Math.abs(Math.sin(u * 0.83 + ph[2])) * 0.36 +
        Math.sin(u * 3.1 + ph[3]) * 0.07 +
        Math.sin(u * 6.7 + ph[1] * 1.7) * 0.025;
      return clamp(0.28 + hs * 0.8, 0.06, 1.15);
    };
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = lerp(xMin, xMax, t);
      const yTop = opts.baseY + opts.height * bump(x);
      pos.push(x, -4, z); col.push(cBase.r, cBase.g, cBase.b);
      pos.push(x, yTop, z); col.push(cTop.r, cTop.g, cTop.b);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, toneMapped: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -5;
    return mesh;
  }

  // ---------------- shared vegetation geometry ----------------
  function makeGrassGeometry() {
    const pos = [], col = [], uv = [], idx = [];
    const rng = GT.mulberry32(1337);
    const blades = 12;
    for (let b = 0; b < blades; b++) {
      const ang = rng() * TAU;
      const lean = 0.30 + rng() * 0.62;
      const len = 0.52 + rng() * 0.42;
      const w0 = 0.012 + rng() * 0.011;
      const ox = (rng() - 0.5) * 0.30, oz = (rng() - 0.5) * 0.30;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const px = -dz, pz = dx;
      const base = pos.length / 3;
      const segs = 3;
      const tipWarm = 0.76 + rng() * 0.24;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const w = w0 * (1 - 0.94 * Math.pow(t, 0.85));
        const bend = lean * len * t * t;
        const cx = ox + dx * bend, cz = oz + dz * bend, cy = len * t * (1 - 0.10 * t) * (1 - 0.20 * lean * t);
        // colour: deep olive at the base, sunlit straw-green at the tip
        const r = lerp(0.20, 0.74 * tipWarm, Math.pow(t, 0.9)) + (rng() - 0.5) * 0.05;
        const g = lerp(0.24, 0.70, Math.pow(t, 0.9)) + (rng() - 0.5) * 0.05;
        const bl = lerp(0.12, 0.40, Math.pow(t, 0.9)) + (rng() - 0.5) * 0.04;
        pos.push(cx - px * w - dx * w * 0.15, cy, cz - pz * w - dz * w * 0.15);
        pos.push(cx + px * w + dx * w * 0.15, cy, cz + pz * w + dz * w * 0.15);
        col.push(r * 0.86, g * 0.9, bl * 0.85, r, g, bl);
        uv.push(0, t, 1, t);
      }
      for (let s = 0; s < segs; s++) {
        const a = base + s * 2, c = a + 1, d = a + 2, e = a + 3;
        idx.push(a, d, c, c, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function makeFoliageGeo() {
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + 0.12 * Math.sin(x * 9.1 + y * 4.2) * Math.cos(z * 7.3 - y * 3.1) + 0.06 * Math.sin(z * 15.0 + x * 12.0);
      // slightly flatter underside
      const fy = y < 0 ? 0.86 : 1.0;
      p.setXYZ(i, x * n, y * n * fy, z * n);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // ---------------- acacia tree ----------------
  function buildAcacia(rng, shared) {
    const g = new THREE.Group();
    const H = 6.8 + rng() * 3.0;
    const R = H * (0.42 + rng() * 0.14);
    const leanX = (rng() - 0.5) * 0.8, leanZ = (rng() - 0.5) * 0.8;
    const fork = V3(leanX * 0.7, H * (0.46 + rng() * 0.05), leanZ * 0.7);
    const bark = shared.barkMats[Math.floor(rng() * shared.barkMats.length)];

    const addBranch = (a, b, r) => {
      const d = V3(b.x - a.x, b.y - a.y, b.z - a.z);
      const len = d.length();
      const m = new THREE.Mesh(shared.unitCyl, bark);
      m.position.copy(a);
      m.quaternion.setFromUnitVectors(V3(0, 1, 0), d.clone().normalize());
      m.scale.set(r, len * 1.02, r);
      g.add(m);
    };
    // trunk in 3 gently bent sections
    const t0 = V3(0, -0.15, 0);
    const t1 = V3(leanX * 0.12 + (rng() - 0.5) * 0.2, fork.y * 0.34, leanZ * 0.12 + (rng() - 0.5) * 0.2);
    const t2 = V3(leanX * 0.38 + (rng() - 0.5) * 0.18, fork.y * 0.68, leanZ * 0.38 + (rng() - 0.5) * 0.18);
    addBranch(t0, t1, 0.30);
    addBranch(t1, t2, 0.24);
    addBranch(t2, fork, 0.19);

    const nLimbs = 4 + (rng() < 0.45 ? 1 : 0);
    const baseAng = rng() * TAU;
    const padList = [];
    for (let i = 0; i < nLimbs; i++) {
      const ang = baseAng + (i / nLimbs) * TAU + (rng() - 0.5) * 0.45;
      const rad = R * (0.52 + rng() * 0.46);
      const ey = H * (0.78 + rng() * 0.13);
      const end = V3(fork.x + Math.cos(ang) * rad, ey, fork.z + Math.sin(ang) * rad);
      const mid = V3(lerp(fork.x, end.x, 0.48), lerp(fork.y, end.y, 0.34), lerp(fork.z, end.z, 0.48));
      addBranch(fork, mid, 0.125);
      addBranch(mid, end, 0.085);
      // twigs
      for (let k = 0; k < 2; k++) {
        const twEnd = V3(end.x + Math.cos(ang + (rng() - 0.5) * 1.8) * rad * 0.28, end.y + H * (0.03 + rng() * 0.06), end.z + Math.sin(ang + (rng() - 0.5) * 1.8) * rad * 0.28);
        addBranch(k === 0 ? mid : end, twEnd, 0.05);
        padList.push({ p: twEnd, rx: R * (0.33 + rng() * 0.15), ry: H * (0.065 + rng() * 0.028), rz: R * (0.30 + rng() * 0.14), yaw: rng() * TAU });
      }
      padList.push({ p: V3(end.x, end.y + H * 0.035, end.z), rx: R * (0.42 + rng() * 0.16), ry: H * (0.07 + rng() * 0.03), rz: R * (0.38 + rng() * 0.14), yaw: rng() * TAU });
    }
    // crown pad covering the fork
    padList.push({ p: V3(fork.x, H * 0.93, fork.z), rx: R * 0.62, ry: H * 0.082, rz: R * 0.55, yaw: rng() * TAU });
    padList.push({ p: V3(fork.x + (rng() - 0.5) * R * 0.25, H * 0.865, fork.z + (rng() - 0.5) * R * 0.25), rx: R * 0.48, ry: H * 0.07, rz: R * 0.46, yaw: rng() * TAU });

    for (const pad of padList) {
      const mat = shared.foliageMats[Math.floor(rng() * shared.foliageMats.length)];
      const m = new THREE.Mesh(shared.foliageGeo, mat);
      m.position.copy(pad.p);
      m.rotation.y = pad.yaw;
      m.scale.set(pad.rx, pad.ry, pad.rz);
      g.add(m);
    }
    // a couple of low hanging pads for silhouette depth
    if (rng() < 0.6) {
      const ang = rng() * TAU, rr = R * (0.35 + rng() * 0.3);
      const m = new THREE.Mesh(shared.foliageGeo, shared.foliageMats[Math.floor(rng() * shared.foliageMats.length)]);
      m.position.set(fork.x + Math.cos(ang) * rr, H * 0.72, fork.z + Math.sin(ang) * rr);
      m.rotation.y = rng() * TAU;
      m.scale.set(R * 0.3, H * 0.055, R * 0.28);
      g.add(m);
    }
    return g;
  }

  function buildBush(rng, shared) {
    const g = new THREE.Group();
    const n = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const mat = shared.foliageMats[Math.floor(rng() * shared.foliageMats.length)];
      const m = new THREE.Mesh(shared.foliageGeo, mat);
      const rx = 0.45 + rng() * 0.55, ry = 0.32 + rng() * 0.35, rz = 0.45 + rng() * 0.5;
      m.position.set((rng() - 0.5) * 1.4, ry * 0.72 + rng() * 0.1, (rng() - 0.5) * 1.2);
      m.rotation.y = rng() * TAU;
      m.scale.set(rx, ry, rz);
      g.add(m);
    }
    return g;
  }

  // ---------------- main world factory ----------------
  GT.createWorld = function (scene, renderer, sunDir, textures) {
    const world = {};

    // ---- atmosphere / fog ----
    const fogColor = new THREE.Color('#f0d4ae');
    scene.fog = new THREE.Fog(fogColor, 36, 430);
    scene.background = fogColor.clone();

    // ---- image based lighting ----
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envTex = GT.makeEnvTexture(sunDir);
    const envRT = pmrem.fromEquirectangular(envTex);
    scene.environment = envRT.texture;
    envTex.dispose();
    pmrem.dispose();

    // ---- sky ----
    const sky = createSky(sunDir);
    scene.add(sky.mesh);
    world.sky = sky;

    // ---- lights ----
    const hemi = new THREE.HemisphereLight(0xb8d4ef, 0x9d7546, 0.56);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffdaa8, 3.35);
    sun.position.copy(sunDir).multiplyScalar(26);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -7.5; sun.shadow.camera.right = 7.5;
    sun.shadow.camera.top = 8.0; sun.shadow.camera.bottom = -5.5;
    sun.shadow.camera.near = 2; sun.shadow.camera.far = 55;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 2.2;
    scene.add(sun);
    scene.add(sun.target);
    const rim = new THREE.DirectionalLight(0xbcd7ff, 0.62);
    rim.position.copy(sunDir).multiplyScalar(-10).add(V3(-6, 9, -4));
    scene.add(rim);
    world.sun = sun; world.hemi = hemi; world.rim = rim;

    // ---- distant ridges (bases melt into the horizon haze) ----
    const ridges = new THREE.Group();
    ridges.add(createRidge(-560, -2800, 2200, 5000, { baseY: 0, height: 82, top: '#8eaac4', base: '#f0d4ae', phase: [0.4, 2.1, 1.2, 0.7] }));
    ridges.add(createRidge(-470, -2300, 1800, 4100, { baseY: 0, height: 40, top: '#9aaeb7', base: '#f0d4ae', phase: [2.4, 0.3, 2.7, 1.8] }));
    ridges.add(createRidge(-390, -2000, 1600, 3600, { baseY: 0, height: 15, top: '#a9b098', base: '#efd3ad', phase: [1.1, 3.6, 0.2, 4.2] }));
    scene.add(ridges);
    world.ridges = ridges;

    // ---- ground ----
    const groundMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0 });
    groundMat.envMapIntensity = 0.35;
    const gDetail = textures.ground.detail, gMacro = textures.ground.macro;
    groundMat.onBeforeCompile = (shader) => {
      shader.uniforms.uDetail = { value: gDetail };
      shader.uniforms.uMacro = { value: gMacro };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundW;\nvarying vec3 vGroundV;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundW = (modelMatrix * vec4(position, 1.0)).xyz;\nvGroundV = (modelViewMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGroundW;\nvarying vec3 vGroundV;\nuniform sampler2D uDetail;\nuniform sampler2D uMacro;')
        .replace('#include <map_fragment>', `
          vec3 gDet = texture2D(uDetail, vGroundW.xz * 0.055).rgb;
          vec3 gMac = texture2D(uMacro, vGroundW.xz * 0.0049 + vec2(0.13, 0.31)).rgb;
          diffuseColor.rgb *= gDet * (0.56 + 1.20 * gMac);
          float gFine = dot(texture2D(uDetail, vGroundW.xz * 0.21 + vec2(0.17, 0.53)).rgb, vec3(0.333));
          float gGroundH = dot(gDet, vec3(0.333)) * 0.72 + gFine * 0.28;
        `)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          {
            vec3 gDx = dFdx(vGroundV);
            vec3 gDy = dFdy(vGroundV);
            float gDetSign = dot(gDx, cross(gDy, normal));
            vec3 gR1 = cross(gDy, normal);
            vec3 gR2 = cross(normal, gDx);
            vec3 gGrad = sign(gDetSign) * (dFdx(gGroundH) * gR1 + dFdy(gGroundH) * gR2);
            normal = normalize(abs(gDetSign) * normal - gGrad * 0.010);
          }
        `);
    };
    groundMat.extensions = { derivatives: true };
    groundMat.customProgramCacheKey = () => 'savanna-ground-v2';
    const groundGeo = new THREE.PlaneGeometry(1700, 1700, 1, 1);
    groundGeo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    ground.frustumCulled = false;
    scene.add(ground);
    world.ground = ground;

    // ---- shared vegetation assets ----
    const windTime = { value: 0 };
    const grassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float gph = instanceMatrix[3].x * 0.34 + instanceMatrix[3].z * 0.23;
            float gamt = uv.y * uv.y;
            float gust = 0.65 + 0.35 * sin(uWindTime * 0.35 + instanceMatrix[3].x * 0.05);
            transformed.x += (sin(uWindTime * 1.65 + gph) + 0.35 * sin(uWindTime * 3.4 + gph * 1.7 + 1.0)) * 0.060 * gamt * gust;
            transformed.z += cos(uWindTime * 1.25 + gph * 1.3) * 0.042 * gamt * gust;
          #endif
        `);
    };
    grassMat.customProgramCacheKey = () => 'savanna-grass-wind-v1';

    const grassGeo = makeGrassGeometry();
    const foliageGeo = makeFoliageGeo();
    const unitCyl = new THREE.CylinderGeometry(0.7, 1.0, 1.0, 7, 1, false);
    unitCyl.translate(0, 0.5, 0);
    const barkMats = [
      new THREE.MeshStandardMaterial({ color: 0x4a3a2b, roughness: 1.0, envMapIntensity: 0.4 }),
      new THREE.MeshStandardMaterial({ color: 0x554233, roughness: 1.0, envMapIntensity: 0.4 })
    ];
    const leafAlpha = GT.makeLeafAlpha();
    leafAlpha.repeat.set(2.2, 1.6);
    leafAlpha.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const foliageMats = [
      new THREE.MeshStandardMaterial({ color: 0x4a5a2e, roughness: 0.96, alphaMap: leafAlpha, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0x566535, roughness: 0.96, alphaMap: leafAlpha, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0x425129, roughness: 0.96, alphaMap: leafAlpha, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45 }),
      new THREE.MeshStandardMaterial({ color: 0x5e6b3b, roughness: 0.96, alphaMap: leafAlpha, alphaTest: 0.42, side: THREE.DoubleSide, envMapIntensity: 0.45 })
    ];
    const shared = { unitCyl, foliageGeo, barkMats, foliageMats };

    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x7d7063, roughness: 1.0, flatShading: true, envMapIntensity: 0.5 });
    const moundGeo = new THREE.ConeGeometry(0.62, 2.0, 10, 5, false);
    moundGeo.translate(0, 1.0, 0);
    {
      const p = moundGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const k = 1 + 0.12 * Math.sin(y * 5.1 + Math.atan2(z, x) * 3.0) + 0.05 * Math.sin(y * 11.0);
        p.setXYZ(i, x * k, y, z * k);
      }
      moundGeo.computeVertexNormals();
    }
    const moundMat = new THREE.MeshStandardMaterial({ color: 0x9a7254, roughness: 1.0, flatShading: true, envMapIntensity: 0.4 });

    // ---- scrolling chunks ----
    const CHUNK = 42, COUNT = 8;
    const chunks = [];
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    function clearChunk(g) {
      for (let i = g.children.length - 1; i >= 0; i--) {
        const c = g.children[i];
        if (c.isInstancedMesh) c.dispose();
        g.remove(c);
      }
    }

    function fillChunk(g, idx) {
      clearChunk(g);
      const rng = GT.mulberry32(((idx + 4096) * 7919 + 1013) | 0);

      // --- short turf carpet ---
      const nShort = 520;
      const im = new THREE.InstancedMesh(grassGeo, grassMat, nShort);
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.castShadow = false;
      for (let i = 0; i < nShort; i++) {
        const x = -1.5 + rng() * (CHUNK + 3);
        let z;
        if (rng() < 0.70) z = -12 + rng() * 30;       // dense mid-ground around the walker & camera zone
        else z = -36 + rng() * 64;                    // wider spread
        const hs = (0.135 + rng() * 0.17) * (Math.abs(z) > 12 ? 1.15 : 1.0);
        const ws = 0.9 + rng() * 0.6;
        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, rng() * TAU, 0);
        dummy.scale.set(ws, hs, ws);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        const warm = rng();
        const dry = 0.24 + 0.52 * rng();
        const r = lerp(0.76, 1.06, warm) * lerp(0.92, 1.14, dry);
        const g = lerp(0.98, 0.92, warm) * lerp(0.96, 1.04, dry);
        const b = lerp(0.80, 0.68, warm) * lerp(0.94, 0.88, dry);
        tmpColor.setRGB(r, g, b);
        im.setColorAt(i, tmpColor);
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      g.add(im);

      // --- taller grass in irregular islands, with a denser band just behind the walker ---
      const nAccent = 520;
      const accents = new THREE.InstancedMesh(grassGeo, grassMat, nAccent);
      accents.frustumCulled = false;
      accents.receiveShadow = true;
      accents.castShadow = false;
      let accentUsed = 0;
      const clusterCount = 28;
      for (let c = 0; c < clusterCount && accentUsed < nAccent; c++) {
        const cx = rng() * (CHUNK + 2);
        let cz, nearBand = false;
        if (c < 10) {
          cz = -3.8 - Math.pow(rng(), 1.35) * 6.2;
          nearBand = true;
        } else if (c < 15) {
          cz = 3.8 + Math.pow(rng(), 1.0) * 8.8;
        } else {
          const behind = rng() < 0.72;
          cz = behind ? -6 - Math.pow(rng(), 0.95) * 18 : 6 + Math.pow(rng(), 1.05) * 10;
        }
        const n = 12 + Math.floor(rng() * 9);
        for (let k = 0; k < n && accentUsed < nAccent; k++) {
          const x = cx + (rng() - 0.5) * 7.5;
          const z = cz + (rng() - 0.5) * (nearBand ? 3.8 : 5.0);
          if (Math.abs(z) < 2.7) continue;
          let hs = nearBand ? 0.36 + rng() * 0.34 : 0.30 + rng() * 0.52;
          if (z > 3.0 && z < 12.5) hs *= 0.66; // foreground framing stays low enough not to block the walker
          const ws = 0.85 + rng() * 0.55;
          dummy.position.set(x, 0, z);
          dummy.rotation.set(0, rng() * TAU, 0);
          dummy.scale.set(ws, hs, ws);
          dummy.updateMatrix();
          accents.setMatrixAt(accentUsed, dummy.matrix);
          const warm = 0.35 + 0.55 * rng();
          const dry = 0.28 + 0.56 * rng();
          const r = lerp(0.76, 1.04, warm) * lerp(0.92, 1.11, dry);
          const g = lerp(0.99, 0.91, warm) * lerp(0.95, 1.03, dry);
          const b = lerp(0.81, 0.67, warm) * lerp(0.94, 0.88, dry);
          tmpColor.setRGB(r, g, b);
          accents.setColorAt(accentUsed, tmpColor);
          accentUsed++;
        }
      }
      accents.count = accentUsed;
      accents.instanceMatrix.needsUpdate = true;
      if (accents.instanceColor) accents.instanceColor.needsUpdate = true;
      g.add(accents);

      // --- acacia trees: umbrella thorns scattered through the middle distance ---
      const treePositions = [];
      if (rng() < 0.62) treePositions.push({ x: 6 + rng() * 30, z: -24 - rng() * 14, scale: 0.82 + rng() * 0.28, yaw: rng() * TAU });
      if (rng() < 0.42) treePositions.push({ x: 4 + rng() * 34, z: -46 - rng() * 18, scale: 0.9 + rng() * 0.32, yaw: rng() * TAU });
      if (rng() < 0.22) treePositions.push({ x: 4 + rng() * 34, z: 36 + rng() * 16, scale: 0.85 + rng() * 0.28, yaw: rng() * TAU });
      if (rng() < 0.58) treePositions.push({ x: 2 + rng() * 38, z: -66 - rng() * 26, scale: 1.0 + rng() * 0.32, yaw: rng() * TAU });
      for (const tp of treePositions) {
        const tree = buildAcacia(rng, shared);
        tree.position.set(tp.x, 0, tp.z);
        tree.scale.setScalar(tp.scale);
        tree.rotation.y = tp.yaw;
        g.add(tree);
      }

      // --- bushes ---
      const nBush = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < nBush; i++) {
        const bush = buildBush(rng, shared);
        const side = rng() < 0.65 ? -1 : 1;
        const bz = side < 0 ? -6.5 - rng() * 12 : 15 + rng() * 15;
        bush.position.set(rng() * CHUNK, 0, bz);
        bush.scale.setScalar(0.75 + rng() * 0.6);
        bush.rotation.y = rng() * TAU;
        g.add(bush);
      }

      // --- termite mound ---
      if (rng() < 0.45) {
        const mound = new THREE.Group();
        const m1 = new THREE.Mesh(moundGeo, moundMat);
        m1.scale.set(0.55 + rng() * 0.3, 0.65 + rng() * 0.45, 0.55 + rng() * 0.3);
        m1.rotation.y = rng() * TAU;
        mound.add(m1);
        const m2 = new THREE.Mesh(moundGeo, moundMat);
        m2.scale.set(0.32, 0.42 + rng() * 0.25, 0.32);
        m2.position.set(0.55, 0, 0.15);
        m2.rotation.y = rng() * TAU;
        mound.add(m2);
        mound.position.set(4 + rng() * (CHUNK - 8), 0, -11 - rng() * 13);
        g.add(mound);
      }

      // --- rocks ---
      const nRock = 1 + Math.floor(rng() * 2);
      for (let i = 0; i < nRock; i++) {
        const r = new THREE.Mesh(rockGeo, rockMat);
        const sc = 0.16 + rng() * 0.34;
        r.position.set(rng() * CHUNK, sc * 0.32, rng() < 0.55 ? -4.5 - rng() * 11 : 16 + rng() * 14);
        r.scale.set(sc * (0.8 + rng() * 0.5), sc * (0.55 + rng() * 0.3), sc * (0.8 + rng() * 0.5));
        r.rotation.set(rng() * 0.6, rng() * TAU, rng() * 0.4);
        g.add(r);
      }
    }

    // initial chunk indices: spanning behind and well ahead
    for (let k = 0; k < COUNT; k++) {
      const g = new THREE.Group();
      const idx = k - 4;
      g.position.x = idx * CHUNK;
      scene.add(g);
      fillChunk(g, idx);
      chunks.push({ group: g, idx });
    }
    world.chunks = chunks;

    // ---- dust motes (soft floating golden specks around the animal) ----
    const dustCount = 150;
    const dustGeo = new THREE.BufferGeometry();
    const dpos = new Float32Array(dustCount * 3);
    const drng = GT.mulberry32(808);
    for (let i = 0; i < dustCount; i++) {
      dpos[i * 3] = (drng() - 0.5) * 19;
      dpos[i * 3 + 1] = 0.15 + drng() * 5.4;
      dpos[i * 3 + 2] = (drng() - 0.5) * 15;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: GT.makeSoftDisc(64), color: new THREE.Color('#ffe4b3'), size: 0.075, sizeAttenuation: true,
      transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: true
    });
    const dust = new THREE.Points(dustGeo, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);
    world.dust = dust;
    world.dustMat = dustMat;

    // ---- per-frame update ----
    const sunOffset = sunDir.clone().normalize();
    world.update = function (t, dt, camera, giraffeX) {
      sky.uniforms.uTime.value = t;
      windTime.value = t;
      ground.position.x = giraffeX;
      ground.position.z = 0;

      // scroll chunks ahead of the walker
      for (const c of chunks) {
        if (c.group.position.x + CHUNK < giraffeX - 74) {
          c.idx += COUNT;
          c.group.position.x = c.idx * CHUNK;
          fillChunk(c.group, c.idx);
        }
      }

      // sun shadow frustum follows the giraffe
      const tx = giraffeX + 0.35, ty = 2.5, tz = 0;
      sun.target.position.set(tx, ty, tz);
      sun.position.set(tx + sunOffset.x * 26, ty + sunOffset.y * 26, tz + sunOffset.z * 26);
      sun.target.updateMatrixWorld();

      // dust drifts gently around the walker
      dust.position.set(giraffeX, 0, 0);
      dust.rotation.y = Math.sin(t * 0.05) * 0.12;
      dust.position.y = Math.sin(t * 0.23) * 0.12;
      dustMat.opacity = 0.42 + 0.10 * Math.sin(t * 0.4);

      // keep distant ridges anchored relative to the camera on x so the horizon never ends
      ridges.position.x = camera.position.x;
    };

    return world;
  };
})();
