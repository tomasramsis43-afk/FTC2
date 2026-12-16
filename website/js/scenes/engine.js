import * as THREE from 'three';

export function detectQuality(win) {
  try {
    const c = win.document.createElement('canvas');
    if (!(c.getContext('webgl2') || c.getContext('webgl'))) return 'none';
  } catch { return 'none'; }
  const coarse = win.matchMedia('(pointer:coarse)').matches;
  if (coarse || win.innerWidth < 768 || (win.navigator.hardwareConcurrency || 8) <= 4) return 'low';
  return 'high';
}

// مؤشر عام من -1 لـ 1 (ماوس أو ميل الموبايل).
export const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
let pointerBound = false;
function bindPointer(win) {
  if (pointerBound) return;
  pointerBound = true;
  win.addEventListener('pointermove', (e) => {
    pointer.tx = (e.clientX / win.innerWidth) * 2 - 1;
    pointer.ty = (e.clientY / win.innerHeight) * 2 - 1;
  }, { passive: true });
  win.addEventListener('deviceorientation', (e) => {
    if (e.gamma == null) return;
    pointer.tx = Math.max(-1, Math.min(1, e.gamma / 30));
    pointer.ty = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  }, { passive: true });
}

let glowTex;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

export function glow(color, size, opacity = 1) {
  const m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.scale.set(size, size, 1);
  return s;
}

export function stars(count, radius, color = 0xffffff, size = 0.05) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = radius * (0.35 + Math.random() * 0.65);
    const t = Math.random() * Math.PI * 2;
    const p = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color, size, map: glowTexture(), transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true });
  return new THREE.Points(g, m);
}

/**
 * build({THREE, scene, camera, opts}) => update(t, pointer)
 * returns SceneHandle {start, stop, dispose, isRunning, quality}
 */
export function mountScene(canvas, build, opts) {
  const win = canvas.ownerDocument.defaultView;
  bindPointer(win);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: opts.quality === 'high', alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, opts.quality === 'high' ? 2 : 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(opts.fov || 40, 1, 0.1, 200);
  camera.position.set(0, 0, opts.distance || 10);
  const update = build({ THREE, scene, camera, renderer, opts });

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (opts.fit) opts.fit(camera, w / h);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const clock = new THREE.Clock();
  let running = false, raf = 0, visible = false;
  const frame = () => {
    raf = win.requestAnimationFrame(frame);
    pointer.x += (pointer.tx - pointer.x) * 0.05;
    pointer.y += (pointer.ty - pointer.y) * 0.05;
    update(clock.getElapsedTime(), pointer);
    renderer.render(scene, camera);
  };
  const renderStill = () => { update(opts.stillTime ?? 2, { x: 0, y: 0 }); renderer.render(scene, camera); };

  const handle = {
    quality: opts.quality,
    start() {
      if (running) return;
      if (opts.reduced) { resize(); renderStill(); return; }
      running = true; clock.start(); frame();
    },
    stop() { running = false; win.cancelAnimationFrame(raf); clock.stop(); },
    isRunning: () => running || (opts.reduced && visible),
    dispose() { handle.stop(); io.disconnect(); ro.disconnect(); renderer.dispose(); },
  };
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) handle.start(); else handle.stop();
  }, { threshold: 0 });
  io.observe(canvas);
  return handle;
}
