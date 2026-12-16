import { glow, stars } from './engine.js';

// أدوات مشتركة
function lights(THREE, scene, c1, c2) {
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const a = new THREE.PointLight(c1, 80, 30); a.position.set(4, 4, 6); scene.add(a);
  const b = new THREE.PointLight(c2, 60, 30); b.position.set(-5, -2, 4); scene.add(b);
  const d = new THREE.DirectionalLight(0xffffff, 1.2); d.position.set(0, 5, 5); scene.add(d);
}
const glass = (THREE, color, extra = {}) => new THREE.MeshPhysicalMaterial({
  color, emissive: color, emissiveIntensity: 0.18, roughness: 0.12, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, ...extra,
});
const ecg = (x) => {
  const u = ((x % 4) + 4) % 4;
  if (u < 1.4) return 0;
  if (u < 1.6) return (u - 1.4) * 4;
  if (u < 1.8) return 0.8 - (u - 1.6) * 12;
  if (u < 2.0) return -1.6 + (u - 1.8) * 14;
  if (u < 2.2) return 1.2 - (u - 2.0) * 6;
  return 0;
};
function pulseLine(THREE, color, width = 8, n = 200) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 }));
  line.update = (t, amp = 0.6) => {
    const a = g.attributes.position.array;
    for (let i = 0; i < n; i++) {
      const x = -width / 2 + (i / (n - 1)) * width;
      a[i * 3] = x; a[i * 3 + 1] = ecg(x - t * 2.5) * amp; a[i * 3 + 2] = 0;
    }
    g.attributes.position.needsUpdate = true;
  };
  return line;
}
const tilt = (obj, p, k = 0.35) => { obj.rotation.y += (p.x * k - obj.rotation.y) * 0.08; obj.rotation.x += (p.y * k * 0.6 - obj.rotation.x) * 0.08; };

// ======== المستشفى: قلب زجاجي + صليب طبي + نبض
export function buildHospital({ THREE, scene, opts }) {
  const c = new THREE.Color('#8DB9F0'), w = new THREE.Color('#ffffff');
  lights(THREE, scene, c, 0xffffff);
  const root = new THREE.Group(); scene.add(root);

  const s = new THREE.Shape();
  s.moveTo(0, -1.6);
  s.bezierCurveTo(-0.6, -1.0, -2.2, -0.2, -2.0, 0.8);
  s.bezierCurveTo(-1.8, 1.8, -0.4, 2.0, 0, 1.0);
  s.bezierCurveTo(0.4, 2.0, 1.8, 1.8, 2.0, 0.8);
  s.bezierCurveTo(2.2, -0.2, 0.6, -1.0, 0, -1.6);
  const heartGeo = new THREE.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.3, bevelSegments: opts.quality === 'low' ? 4 : 10, curveSegments: 48 });
  heartGeo.center();
  const heart = new THREE.Mesh(heartGeo, glass(THREE, c, { transparent: true, opacity: 0.9 }));
  heart.scale.setScalar(0.8);
  root.add(heart);

  const cross = new THREE.Group();
  const cm = new THREE.MeshStandardMaterial({ color: w, emissive: w, emissiveIntensity: 0.6, roughness: 0.3 });
  cross.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.3, 0.25), cm));
  cross.add(new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.42, 0.25), cm));
  cross.position.set(0, 0.1, 0.75);
  root.add(cross);
  root.add(glow(c, 7, 0.55));

  const line = pulseLine(THREE, 0x2E2A6B, 9);
  line.position.set(0, -2.6, 0.5);
  scene.add(line);
  const plusField = stars(opts.quality === 'low' ? 120 : 400, 9, 0x8DB9F0, 0.14);
  scene.add(plusField);

  return (t, p) => {
    const beat = 1 + Math.max(0, Math.sin(t * 5)) ** 8 * 0.12;
    heart.scale.setScalar(0.8 * beat);
    root.rotation.y = Math.sin(t * 0.6) * 0.5;
    root.position.y = Math.sin(t * 1.2) * 0.15 + 0.3;
    tilt(scene, p, 0.25);
    line.update(t, 0.7);
    plusField.rotation.y = t * 0.03;
  };
}

// ======== نَبْض: قبعة تخرج + أعمدة نمو
export function buildNabd({ THREE, scene, opts }) {
  const amber = new THREE.Color('#F5B69E'), teal = new THREE.Color('#8DB9F0');
  lights(THREE, scene, amber, teal);
  const root = new THREE.Group(); scene.add(root);

  const bars = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1, 0.55), glass(THREE, i % 2 ? teal : amber));
    m.position.set(-2.4 + i * 0.8, -2, 0);
    m.geometry.translate(0, 0.5, 0);
    root.add(m); bars.push(m);
  }
  const cap = new THREE.Group();
  const capMat = new THREE.MeshStandardMaterial({ color: 0x2E2A6B, metalness: 0.3, roughness: 0.35 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 2.6), capMat);
  board.rotation.y = Math.PI / 4;
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.7, 48), capMat);
  base.position.y = -0.4;
  const btn = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), new THREE.MeshStandardMaterial({ color: amber, emissive: amber, emissiveIntensity: 1 }));
  btn.position.y = 0.1;
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), new THREE.MeshStandardMaterial({ color: amber, emissive: amber, emissiveIntensity: 0.8 }));
  tassel.position.set(1.2, -0.45, 0);
  cap.add(board, base, btn, tassel);
  cap.position.set(0, 1.9, 0);
  cap.add(glow(amber, 5, 0.5));
  root.add(cap);

  const line = pulseLine(THREE, 0x2E2A6B, 8);
  line.position.set(0, -2.4, 1.2);
  scene.add(line);
  scene.add(stars(opts.quality === 'low' ? 100 : 350, 9, amber, 0.1));

  const heights = [1.2, 1.8, 1.5, 2.4, 2.1, 3.0, 3.6];
  return (t, p) => {
    bars.forEach((b, i) => {
      const g = Math.min(1, Math.max(0, (t * 0.8 - i * 0.12) % 4));
      b.scale.y = 0.05 + heights[i] * (g < 1 ? 1 - (1 - g) ** 3 : 1) + Math.sin(t * 2 + i) * 0.05;
    });
    cap.rotation.y = t * 0.5;
    cap.position.y = 1.9 + Math.sin(t * 1.5) * 0.18;
    tassel.rotation.z = Math.sin(t * 2.4) * 0.25;
    line.update(t, 0.5);
    tilt(root, p, 0.4);
  };
}

// ======== ERP: مكعبات بيانات تتجمع + خطوط ضوء
export function buildErp({ THREE, scene, opts }) {
  const blue = new THREE.Color('#8DB9F0'), gold = new THREE.Color('#F5B69E');
  lights(THREE, scene, blue, gold);
  const root = new THREE.Group(); scene.add(root);
  const N = 4, gap = 1.05, cubes = [];
  const geo = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  const edges = new THREE.EdgesGeometry(geo);
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < 2; z++) {
    const gold1 = (x + y + z) % 5 === 0;
    const m = new THREE.Mesh(geo, glass(THREE, gold1 ? gold : blue, { transparent: true, opacity: 0.85 }));
    m.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0x2E2A6B, transparent: true, opacity: 0.5 })));
    const home = new THREE.Vector3((x - (N - 1) / 2) * gap, (y - (N - 1) / 2) * gap, (z - 0.5) * gap);
    const away = home.clone().multiplyScalar(3.2).add(new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
    root.add(m);
    cubes.push({ m, home, away, d: Math.random() * 0.6 });
  }
  // خطوط ضوء بين الأطراف
  const pts = [];
  cubes.forEach((a, i) => cubes.forEach((b, j) => { if (j > i && a.home.distanceTo(b.home) < gap * 1.01 && Math.random() < 0.35) pts.push(a.home, b.home); }));
  const links = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2E2A6B, transparent: true, opacity: 0 }));
  links.scale.setScalar(1.35);
  root.add(links);
  root.add(glow(blue, 9, 0.45));
  scene.add(stars(opts.quality === 'low' ? 100 : 350, 10, gold, 0.08));

  const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  return (t, p) => {
    const cyc = t % 9;
    cubes.forEach((c) => {
      let k = cyc < 1 ? 0 : cyc < 3 ? ease(Math.min(1, Math.max(0, (cyc - 1 - c.d) / 1.4))) : cyc < 7.5 ? 1 : 1 - ease(Math.min(1, (cyc - 7.5) / 1.5));
      c.m.position.lerpVectors(c.away, c.home, k);
      c.m.rotation.set((1 - k) * t, (1 - k) * t * 1.3, 0);
    });
    links.material.opacity = cyc > 3 && cyc < 7.5 ? Math.min(0.6, (cyc - 3) * 0.6) : 0;
    root.rotation.y = t * 0.25 + p.x * 0.4;
    root.rotation.x = 0.35 + p.y * 0.25;
  };
}

// ======== IPTV: شاشة منحنية + زر تشغيل + كروت قنوات
export function buildIptv({ THREE, scene, opts }) {
  const purple = new THREE.Color('#B7A6EE'), red = new THREE.Color('#F5B69E');
  lights(THREE, scene, purple, red);
  const root = new THREE.Group(); scene.add(root);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true,
    uniforms: { t: { value: 0 }, a: { value: purple }, b: { value: red } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform float t;uniform vec3 a;uniform vec3 b;varying vec2 vUv;
      void main(){float w=sin(vUv.x*6.0+t)*0.5+0.5;float v=sin(vUv.y*4.0-t*1.3+vUv.x*3.0)*0.5+0.5;
      vec3 col=mix(a,b,w*v);col+=0.08*sin(vUv.y*300.0);
      float edge=smoothstep(0.0,0.04,vUv.x)*smoothstep(1.0,0.96,vUv.x)*smoothstep(0.0,0.06,vUv.y)*smoothstep(1.0,0.94,vUv.y);
      gl_FragColor=vec4(col*1.1,0.92*edge);}`,
  });
  const screen = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 3.2, 64, 1, true, Math.PI - 0.55, 1.1), mat);
  screen.position.z = 5.6;
  root.add(screen);
  const frame = new THREE.Mesh(new THREE.CylinderGeometry(6.05, 6.05, 3.4, 64, 1, true, Math.PI - 0.57, 1.14), new THREE.MeshStandardMaterial({ color: 0x2E2A6B, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.3 }));
  frame.position.z = 5.62;
  root.add(frame);

  const tri = new THREE.Shape(); tri.moveTo(-0.45, -0.55); tri.lineTo(0.65, 0); tri.lineTo(-0.45, 0.55); tri.closePath();
  const playGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.2, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06 });
  playGeo.center();
  const play = new THREE.Mesh(playGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 }));
  play.position.z = 0.9;
  root.add(play);
  const halo = glow(red, 3, 0.7);
  halo.position.z = 0.8;
  root.add(halo);

  const tiles = [];
  const n = opts.quality === 'low' ? 8 : 14;
  for (let i = 0; i < n; i++) {
    const col = i % 2 ? purple : red;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.05), glass(THREE, col, { emissiveIntensity: 0.5 }));
    tiles.push({ m, r: 3 + Math.random() * 1.2, sp: 0.2 + Math.random() * 0.3, ph: (i / n) * Math.PI * 2, y: (Math.random() - 0.5) * 3.2 });
    root.add(m);
  }
  scene.add(stars(opts.quality === 'low' ? 100 : 350, 10, purple, 0.1));

  return (t, p) => {
    mat.uniforms.t.value = t;
    play.rotation.y = Math.sin(t * 1.2) * 0.4;
    play.scale.setScalar(1 + Math.sin(t * 3) * 0.05);
    tiles.forEach((o) => {
      const a = t * o.sp + o.ph;
      o.m.position.set(Math.cos(a) * o.r, o.y + Math.sin(a * 2) * 0.2, Math.sin(a) * o.r * 0.5);
      o.m.lookAt(0, o.m.position.y, 8);
    });
    tilt(root, p, 0.3);
  };
}
