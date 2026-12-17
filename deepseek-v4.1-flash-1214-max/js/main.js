/* Entry point: renderer, camera direction, controls and the main loop. */
(function () {
  'use strict';
  const GT = window.GT;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const params = new URLSearchParams(window.location.search);
  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const loader = $('loader');
  const loaderFill = $('loaderFill');
  const loaderStep = $('loaderStep');
  const statusEl = $('status');
  const statusText = $('statusText');
  const pauseBtn = $('pauseBtn');
  const viewBtns = Array.from(document.querySelectorAll('.view-btn'));

  // ---------------- renderer / scene / camera ----------------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  } catch (err) {
    loaderStep.textContent = 'WebGL could not start here. Please open this page in a current browser with hardware acceleration enabled.';
    console.error(err);
    throw err;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 1400);

  // low golden-hour sun: ahead-right of the walker, so its shadow stretches behind it
  const sunDir = new THREE.Vector3(-0.55, 0.25, 0.12).normalize();
  if (params.get('sun')) {
    const s = params.get('sun').split(',').map(Number);
    if (s.length === 3 && s.every(Number.isFinite)) sunDir.set(s[0], s[1], s[2]).normalize();
  }
  if (params.get('exp')) {
    const e = parseFloat(params.get('exp'));
    if (Number.isFinite(e)) renderer.toneMappingExposure = e;
  }

  const STATE = {
    simTime: 0,
    uiTime: 0,
    paused: false,
    mode: 'cinematic',
    ready: false
  };

  // ---------------- camera direction ----------------
  const MODES = {
    cinematic: { az: 52, el: 6.0, dist: 10.7, tx: 0.50, ty: 2.58, tz: 0.0, widthNeed: 4.2 },
    profile: { az: 90, el: 4.4, dist: 10.8, tx: 0.42, ty: 2.55, tz: 0.0, widthNeed: 4.7 },
    portrait: { az: 35, el: 5.0, dist: 4.15, tx: 2.02, ty: 4.55, tz: 0.02, widthNeed: 1.9 },
    wide: { az: 66, el: 4.2, dist: 15.2, tx: 0.42, ty: 2.48, tz: 0.0, widthNeed: 7.0 }
  };
  const cur = { az: MODES.cinematic.az * DEG, el: MODES.cinematic.el * DEG, dist: MODES.cinematic.dist, tx: MODES.cinematic.tx, ty: MODES.cinematic.ty, tz: MODES.cinematic.tz };
  const desired = Object.assign({}, cur);
  const _target = new THREE.Vector3();
  const _camPos = new THREE.Vector3();

  function fitScale(preset) {
    const aspect = Math.max(0.35, camera.aspect);
    const tanHalf = Math.tan((camera.fov * DEG) / 2);
    // widen the shot only when the viewport is too narrow to fit the animal's horizontal span
    const widthScale = (preset.widthNeed || 4.2) / (2 * tanHalf * aspect * preset.dist);
    return clamp(Math.max(1, widthScale), 1.0, 2.0);
  }

  function shortestAngle(from, to) {
    let d = (to - from) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  function updateDesiredFromMode(t) {
    if (STATE.mode === 'free') return;
    const base = MODES[STATE.mode];
    let az = base.az, el = base.el, dist = base.dist;
    if (STATE.mode === 'cinematic') {
      az += 10.0 * Math.sin(t * 0.052) + 2.2 * Math.sin(t * 0.127 + 1.2);
      el += 1.35 * Math.sin(t * 0.071 + 0.8);
      dist += 0.45 * Math.sin(t * 0.045 + 2.0);
    }
    desired.az = az * DEG;
    desired.el = el * DEG;
    desired.dist = dist * fitScale(base);
    desired.tx = base.tx; desired.ty = base.ty; desired.tz = base.tz;
  }

  function snapToMode(name, t) {
    STATE.mode = name;
    updateDesiredFromMode(t || 0);
    if (name !== 'free') {
      cur.az = desired.az; cur.el = desired.el; cur.dist = desired.dist;
      cur.tx = desired.tx; cur.ty = desired.ty; cur.tz = desired.tz;
    }
    syncViewButtons();
  }

  function setMode(name) {
    if (!MODES[name]) return;
    STATE.mode = name;
    updateDesiredFromMode(STATE.uiTime);
    syncViewButtons();
  }

  function enterFree() {
    if (STATE.mode === 'free') return;
    STATE.mode = 'free';
    desired.az = cur.az; desired.el = cur.el; desired.dist = cur.dist;
    desired.tx = cur.tx; desired.ty = cur.ty; desired.tz = cur.tz;
    syncViewButtons();
  }

  function syncViewButtons() {
    for (const b of viewBtns) {
      const active = b.dataset.view === STATE.mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  }

  function updateCamera(dt, rootX) {
    updateDesiredFromMode(STATE.uiTime);
    const lambda = STATE.mode === 'free' ? 11.0 : 2.4;
    const k = 1 - Math.exp(-lambda * dt);
    cur.az += shortestAngle(cur.az, desired.az) * k;
    cur.el += (desired.el - cur.el) * k;
    cur.dist += (desired.dist - cur.dist) * k;
    cur.tx += (desired.tx - cur.tx) * k;
    cur.ty += (desired.ty - cur.ty) * k;
    cur.tz += (desired.tz - cur.tz) * k;

    _target.set(rootX + cur.tx, cur.ty, cur.tz);
    const ce = Math.cos(cur.el);
    _camPos.set(
      _target.x + cur.dist * ce * Math.cos(cur.az),
      _target.y + cur.dist * Math.sin(cur.el),
      _target.z + cur.dist * ce * Math.sin(cur.az)
    );
    // very gentle handheld breath so the frame never feels mechanically locked
    const b = STATE.uiTime;
    _camPos.x += Math.sin(b * 0.33) * 0.018 + Math.sin(b * 0.71 + 1.0) * 0.006;
    _camPos.y += Math.sin(b * 0.41 + 0.6) * 0.012;
    if (_camPos.y < 0.32) _camPos.y = 0.32;
    camera.position.copy(_camPos);
    _target.x += Math.sin(b * 0.37 + 0.4) * 0.008;
    _target.y += Math.sin(b * 0.47 + 2.1) * 0.006;
    camera.lookAt(_target);
  }

  // ---------------- pointer / touch orbit controls ----------------
  const pointers = new Map();
  let lastPinch = 0;
  function pointerDist() {
    const p = Array.from(pointers.values());
    return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!STATE.ready) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    enterFree();
    if (pointers.size === 1) canvas.classList.add('is-dragging');
    else if (pointers.size === 2) lastPinch = pointerDist();
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (pointers.size === 1) {
      desired.az -= dx * 0.0052;
      desired.el = clamp(desired.el - dy * 0.0042, -0.035, 1.05);
    } else if (pointers.size === 2) {
      const d = pointerDist();
      if (lastPinch > 0 && d > 0) desired.dist = clamp(desired.dist * (lastPinch / d), 3.0, 28.0);
      lastPinch = d;
    }
  });
  function releasePointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinch = 0;
    if (pointers.size === 0) canvas.classList.remove('is-dragging');
  }
  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);
  canvas.addEventListener('lostpointercapture', releasePointer);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!STATE.ready) return;
    enterFree();
    desired.dist = clamp(desired.dist * Math.exp(e.deltaY * 0.0009), 3.0, 28.0);
  }, { passive: false });

  // ---------------- UI ----------------
  function setPaused(v) {
    STATE.paused = !!v;
    statusEl.classList.toggle('is-paused', STATE.paused);
    document.body.classList.toggle('is-paused', STATE.paused);
    statusText.textContent = STATE.paused ? 'Paused' : 'Walking';
    pauseBtn.setAttribute('aria-label', STATE.paused ? 'Resume walk' : 'Pause walk');
    pauseBtn.setAttribute('aria-pressed', STATE.paused ? 'true' : 'false');
    pauseBtn.title = STATE.paused ? 'Resume (Space)' : 'Pause (Space)';
  }
  pauseBtn.addEventListener('click', () => { setPaused(!STATE.paused); pauseBtn.blur(); });
  for (const b of viewBtns) {
    b.addEventListener('click', () => { setMode(b.dataset.view); b.blur(); });
  }
  window.addEventListener('keydown', (e) => {
    if (!STATE.ready) return;
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
      if (e.target && e.target.tagName === 'BUTTON') return;
      e.preventDefault(); setPaused(!STATE.paused);
    } else if (e.key === '1') setMode('cinematic');
    else if (e.key === '2') setMode('profile');
    else if (e.key === '3') setMode('portrait');
    else if (e.key === '4') setMode('wide');
    else if (e.key === 'r' || e.key === 'R') setMode('cinematic');
    else if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('ui-hidden');
    else if (e.key === 'c' || e.key === 'C') {
      const order = ['cinematic', 'profile', 'portrait', 'wide'];
      const i = order.indexOf(STATE.mode);
      setMode(order[(i + 1) % order.length]);
    }
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });

  // ---------------- staged boot ----------------
  function nextPaint() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    });
  }
  async function setLoader(step, pct) {
    loaderStep.textContent = step;
    loaderFill.style.width = pct + '%';
    await nextPaint();
  }

  let giraffe = null, world = null;
  async function boot() {
    await setLoader('Spinning golden light…', 8);
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const coatTex = GT.makeCoatTextures();
    coatTex.retic.anisotropy = maxAniso;
    coatTex.fine.anisotropy = maxAniso;
    coatTex.fur.anisotropy = Math.min(4, maxAniso);
    await setLoader('Weaving the reticulated coat…', 32);
    const groundTextures = GT.makeGroundTextures();
    groundTextures.detail.anisotropy = maxAniso;
    groundTextures.macro.anisotropy = Math.max(2, Math.min(4, maxAniso));
    const textures = { ground: groundTextures };
    await setLoader('Painting the savanna…', 56);
    world = GT.createWorld(scene, renderer, sunDir, textures);
    await setLoader('Raising the giraffe…', 78);
    giraffe = new GT.Giraffe(coatTex);
    scene.add(giraffe.group);
    scene.add(giraffe.fx);
    // tone down IBL on coat for richer directional modelling
    giraffe.group.traverse((o) => {
      if (o.isMesh && o.material && 'envMapIntensity' in o.material && o.material !== giraffe.matEye) {
        o.material.envMapIntensity = 0.42;
      }
    });
    await setLoader('Letting the dust settle…', 94);

    // optional URL parameters (handy for deep links and testing)
    if (params.has('t')) STATE.simTime = Math.max(0, parseFloat(params.get('t')) || 0);
    if (params.get('paused') === '1') setPaused(true);
    if (params.get('ui') === '0') document.body.classList.add('ui-hidden');
    const v = params.get('view');
    if (v && MODES[v]) snapToMode(v, 0);
    else snapToMode('cinematic', 0);

    // warm up shader compilation and render the first frame before revealing
    updateCamera(0.016, GT.GAIT.speed * STATE.simTime);
    if (params.get('debug') === '1') document.title = `BOOT d${cur.dist.toFixed(2)} a${camera.aspect.toFixed(2)} w${window.innerWidth}x${window.innerHeight} dpr${renderer.getPixelRatio()} desired${desired.dist.toFixed(2)}`;
    giraffe.update(STATE.simTime);
    world.update(STATE.simTime, 0.016, camera, GT.GAIT.speed * STATE.simTime);
    renderer.render(scene, camera);
    await nextPaint();
    loaderFill.style.width = '100%';
    loaderStep.textContent = 'Welcome to the savanna';
    await new Promise((r) => setTimeout(r, 180));
    loader.classList.add('is-done');
    document.body.classList.add('is-ready');
    STATE.ready = true;
    lastNow = performance.now();
    window.setTimeout(() => { if (loader && loader.parentNode) loader.parentNode.removeChild(loader); }, 1000);
  }

  // ---------------- main loop ----------------
  let lastNow = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.0001, (now - lastNow) / 1000));
    lastNow = now;
    if (!STATE.ready) return;
    STATE.uiTime += dt;
    if (!STATE.paused) STATE.simTime += dt;

    const t = STATE.simTime;
    const rootX = 0 + GT.GAIT.speed * t;
    giraffe.group.position.x = rootX;
    giraffe.update(t);
    updateCamera(dt, rootX);
    world.update(t, dt, camera, rootX);
    renderer.render(scene, camera);
    if (params.get('debug') === '1') {
      document.title = `d${cur.dist.toFixed(2)} a${camera.aspect.toFixed(2)} w${window.innerWidth}x${window.innerHeight} dpr${renderer.getPixelRatio()} f${camera.fov} tx${cur.tx.toFixed(2)} ty${cur.ty.toFixed(2)} px${camera.position.x.toFixed(2)} py${camera.position.y.toFixed(2)} gx${rootX.toFixed(2)}`;
    }
  }

  window.__giraffe = {
    get state() { return STATE; },
    get giraffe() { return giraffe; },
    get world() { return world; },
    scene, camera, renderer, cur, desired,
    setMode, setPaused,
    setTime(t) { STATE.simTime = t; },
    snapCamera(name) { snapToMode(name, STATE.uiTime); }
  };

  // start
  boot().catch((err) => {
    console.error(err);
    if (loaderStep) loaderStep.textContent = 'Something went wrong while raising the savanna.';
  });
  requestAnimationFrame(frame);
})();
