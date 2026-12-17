/* Renderer, cinematic camera rig, UI wiring and main loop. */
(function () {
  'use strict';

  const U = window.GUtil;
  const WALK_SPEED = window.GiraffeFactory.constants.WALK_SPEED;

  const VIEWS = {
    tracking: { az: 0.74, el: 0.08, dist: 12.7, fov: 35, target: [0.3, 2.92, 0] },
    profile: { az: Math.PI / 2 + 0.035, el: 0.06, dist: 13.0, fov: 34, target: [0.18, 2.95, 0] },
    portrait: { az: 0.62, el: 0.085, dist: 6.0, fov: 31, target: 'head', offset: [0.05, 0.0, 0] },
    low: { az: 0.95, el: -0.16, dist: 12.4, fov: 36, target: [0.34, 3.38, 0] }
  };

  const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function boot() {
    const canvas = document.getElementById('scene');
    const loader = document.getElementById('loader');
    const body = document.body;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false
      });
    } catch (err) {
      document.getElementById('webgl-error').hidden = false;
      if (loader) loader.classList.add('is-hidden');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.03;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd2ac82);
    scene.userData.cameraPos = new THREE.Vector3();

    const camera = new THREE.PerspectiveCamera(35, window.innerWidth / window.innerHeight, 0.1, 1400);

    // ---------------- build the world & giraffe ----------------
    window.GTxAniso = renderer.capabilities.getMaxAnisotropy();
    const world = window.WorldFactory.build(scene);
    const giraffe = window.GiraffeFactory.build();
    scene.add(giraffe.root);
    giraffe.setActivity(1);
    giraffe.onDust = function (x, z, type, def) {
      if (giraffe.activity > 0.22) world.spawnDust(x, z, type, def);
    };

    // small image-based environment for glossy eyes and hooves
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromEquirectangular(window.GTextures.makeEnvTexture()).texture;
      giraffe.root.traverse(function (obj) {
        if (!obj.isMesh) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(function (m) {
          if (m && m.isMeshStandardMaterial && m.roughness < 0.62) {
            m.envMap = envTex;
            m.envMapIntensity = m.roughness < 0.2 ? 1.25 : 0.75;
            m.needsUpdate = true;
          }
        });
      });
      pmrem.dispose();
    } catch (e) { /* environment is a progressive enhancement */ }

    // ---------------- camera rig ----------------
    const aim = { az: 0, el: 0, dist: 13, fov: 35, tx: 0.3, ty: 2.9, tz: 0 };
    const cam = Object.assign({}, aim);
    let activeView = 'tracking';
    const tmpHead = new THREE.Vector3();

    function applyViewPreset(name) {
      const v = VIEWS[name] || VIEWS.tracking;
      aim.az = v.az;
      aim.el = v.el;
      aim.dist = v.dist;
      aim.fov = v.fov;
      if (v.target === 'head') {
        giraffe.headWorldTarget(tmpHead);
        aim.tx = tmpHead.x + v.offset[0];
        aim.ty = tmpHead.y + v.offset[1];
        aim.tz = tmpHead.z + v.offset[2];
      } else {
        aim.tx = v.target[0];
        aim.ty = v.target[1];
        aim.tz = v.target[2];
      }
    }

    function setView(name, immediate) {
      if (!VIEWS[name]) return;
      activeView = name;
      applyViewPreset(name);
      document.querySelectorAll('.view-btn').forEach(function (b) {
        const on = b.getAttribute('data-view') === name;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      if (immediate) Object.assign(cam, aim);
    }

    // initialise at the tracking preset
    setView('tracking', true);

    // ---------------- pointer / touch orbit ----------------
    const pointers = new Map();
    let pinchPrev = 0;
    const hintEl = document.getElementById('hint');
    function retireHint() {
      if (hintEl && !hintEl.classList.contains('is-hidden')) hintEl.classList.add('is-hidden');
    }

    function pointerDistance() {
      const vals = Array.from(pointers.values());
      if (vals.length < 2) return 0;
      return Math.hypot(vals[0].x - vals[1].x, vals[0].y - vals[1].y);
    }

    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      retireHint();
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.classList.add('dragging');
      if (pointers.size === 2) pinchPrev = pointerDistance();
    });

    canvas.addEventListener('pointermove', function (e) {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pointers.size === 1) {
        aim.az -= dx * 0.0052;
        aim.el = U.clamp(aim.el + dy * 0.0040, -0.235, 1.12);
      } else if (pointers.size === 2) {
        const d = pointerDistance();
        if (pinchPrev > 0 && d > 0) {
          aim.dist = U.clamp(aim.dist * (pinchPrev / d), 2.9, 27);
        }
        pinchPrev = d;
        // two-finger drag orbits too
        aim.az -= dx * 0.0022;
        aim.el = U.clamp(aim.el + dy * 0.0020, -0.235, 1.12);
      }
    });

    function endPointer(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
      if (pointers.size === 0) canvas.classList.remove('dragging');
      pinchPrev = pointers.size >= 2 ? pointerDistance() : 0;
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('lostpointercapture', function (e) {
      pointers.delete(e.pointerId);
      if (pointers.size === 0) canvas.classList.remove('dragging');
    });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      retireHint();
      const factor = Math.exp(U.clamp(e.deltaY, -180, 180) * 0.0011);
      aim.dist = U.clamp(aim.dist * factor, 2.9, 27);
      aim.el = U.clamp(aim.el, -0.235, 1.12);
    }, { passive: false });

    // ---------------- UI ----------------
    const viewButtons = Array.from(document.querySelectorAll('.view-btn'));
    viewButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setView(btn.getAttribute('data-view'), false);
        retireHint();
      });
    });

    const pace = document.getElementById('pace');
    const paceOut = document.getElementById('paceOut');
    const pauseBtn = document.getElementById('pauseBtn');
    let speedVal = 1;
    let paused = false;

    function updatePaceUI() {
      const min = parseFloat(pace.min), max = parseFloat(pace.max);
      const pct = ((speedVal - min) / (max - min)) * 100;
      pace.style.setProperty('--fill', pct.toFixed(2) + '%');
      paceOut.textContent = speedVal.toFixed(2).replace(/0$/, '') + '×';
    }

    function setPaused(v) {
      paused = !!v;
      giraffe.setActivity(paused ? 0 : speedVal);
      pauseBtn.classList.toggle('is-paused', paused);
      pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
      pauseBtn.setAttribute('aria-label', paused ? 'Resume walking' : 'Pause walking');
    }

    pace.addEventListener('input', function () {
      speedVal = parseFloat(pace.value);
      updatePaceUI();
      if (paused) setPaused(false);
      else giraffe.setActivity(speedVal);
    });
    pace.addEventListener('change', function () { pace.blur(); });
    updatePaceUI();

    pauseBtn.addEventListener('click', function () {
      setPaused(!paused);
      pauseBtn.blur();
    });

    window.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const isSpace = e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar';
      if (isSpace || (e.key >= '1' && e.key <= '4')) retireHint();
      if (isSpace) {
        e.preventDefault();
        setPaused(!paused);
      } else if (e.key >= '1' && e.key <= '4') {
        setView(['tracking', 'profile', 'portrait', 'low'][parseInt(e.key, 10) - 1], false);
      } else if (e.key === 'r' || e.key === 'R') {
        setView(activeView, false);
      }
    });

    // ---------------- resize ----------------
    let aspectMult = 1;
    function resize() {
      const w = window.innerWidth, h = window.innerHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      aspectMult = camera.aspect < 1.2 ? Math.min(1.78, 1 + (1.2 / camera.aspect - 1) * 0.82) : 1;
      camera.updateProjectionMatrix();
    }
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
    resize();

    // ---------------- main loop ----------------
    let last = performance.now();
    let elapsed = 0;
    let firstFrame = true;

    function frame(now) {
      const rawDt = (now - last) / 1000;
      last = now;
      const dt = U.clamp(rawDt, 0.0001, 0.05);
      elapsed += dt;

      // animate giraffe
      giraffe.update(dt, elapsed);
      const act = giraffe.activity;
      const scrollSpeed = WALK_SPEED * act;
      world.update(dt, elapsed, act, scrollSpeed);

      // camera target
      const v = VIEWS[activeView];
      if (v.target === 'head') {
        giraffe.headWorldTarget(tmpHead);
        aim.tx = tmpHead.x + v.offset[0];
        aim.ty = tmpHead.y + v.offset[1];
        aim.tz = tmpHead.z + v.offset[2];
      } else {
        aim.tx = v.target[0];
        aim.ty = v.target[1];
        aim.tz = v.target[2];
      }

      const dragLambda = pointers.size > 0 ? 7.0 : 3.6;
      cam.az = U.damp(cam.az, aim.az, dragLambda, dt);
      cam.el = U.damp(cam.el, aim.el, dragLambda, dt);
      cam.dist = U.damp(cam.dist, aim.dist, 3.3, dt);
      cam.fov = U.damp(cam.fov, aim.fov, 2.8, dt);
      cam.tx = U.damp(cam.tx, aim.tx, 3.1, dt);
      cam.ty = U.damp(cam.ty, aim.ty, 3.1, dt);
      cam.tz = U.damp(cam.tz, aim.tz, 3.1, dt);

      const drift = prefersReducedMotion ? 0 : 1;
      const az = cam.az + drift * 0.038 * Math.sin(elapsed * 0.06);
      const el = cam.el + drift * 0.009 * Math.sin(elapsed * 0.047 + 1.2);
      const ce = Math.cos(el);
      let cx = cam.tx + cam.dist * Math.cos(az) * ce;
      let cy = cam.ty + cam.dist * Math.sin(el);
      let cz = cam.tz + cam.dist * Math.sin(az) * ce;
      if (cy < 0.45) cy = 0.45;
      camera.position.set(cx, cy, cz);
      camera.lookAt(cam.tx, cam.ty, cam.tz);
      camera.fov = cam.fov * aspectMult;
      camera.updateProjectionMatrix();

      scene.userData.cameraPos.copy(camera.position);

      renderer.render(scene, camera);

      if (firstFrame) {
        firstFrame = false;
        requestAnimationFrame(function () {
          body.classList.add('is-ready');
          if (loader) loader.classList.add('is-hidden');
          setTimeout(function () {
            if (loader && loader.parentNode) loader.parentNode.removeChild(loader);
          }, 1400);
        });
      }
      requestAnimationFrame(frame);
    }

    // expose a small debugging / testing hook
    window.__GIRAFFE__ = {
      scene: scene,
      camera: camera,
      renderer: renderer,
      giraffe: giraffe,
      world: world,
      views: VIEWS,
      setView: setView,
      setPaused: setPaused,
      setPace: function (v) {
        pace.value = v;
        pace.dispatchEvent(new Event('input', { bubbles: true }));
      },
      getState: function () {
        return { view: activeView, paused: paused, speed: speedVal, activity: giraffe.activity, phase: giraffe.phase, camera: camera.position.toArray() };
      }
    };

    requestAnimationFrame(function (t) {
      last = t;
      frame(t);
    });
  }

  // Let the loader paint before the (synchronous) procedural build starts.
  function start() {
    requestAnimationFrame(function () {
      setTimeout(boot, 40);
    });
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') start();
  else window.addEventListener('DOMContentLoaded', start);
})();
