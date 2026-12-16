import { glow, stars } from './engine.js';
import { PRODUCTS } from '../content.js';

// أربع "عوالم" بألوان المنتجات بتلف حوالين نواة مضيئة.
export function buildHero({ THREE, scene, camera, opts }) {
  const low = opts.quality === 'low';
  scene.add(new THREE.AmbientLight(0xffffff, 1.1));
  const key = new THREE.PointLight(0xffffff, 60, 40);
  key.position.set(4, 5, 8);
  scene.add(key);

  const group = new THREE.Group();
  scene.add(group);

  const core = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.25, low ? 2 : 4),
    new THREE.MeshPhysicalMaterial({ color: 0xE9E8F8, emissive: 0x8DB9F0, emissiveIntensity: 0.25, metalness: 0.1, roughness: 0.15, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.4, flatShading: true }),
  );
  group.add(core);
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshBasicMaterial({ color: 0x2E2A6B, wireframe: true, transparent: true, opacity: 0.18 }));
  group.add(wire);
  group.add(glow(0xffffff, 8, 0.9));

  const orbs = PRODUCTS.map((p, i) => {
    const color = new THREE.Color(p.color.primary);
    const pivot = new THREE.Group();
    pivot.rotation.x = 0.35 + i * 0.22;
    pivot.rotation.z = i * 0.6;
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 48, 48),
      new THREE.MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.15, roughness: 0.1, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.92 }),
    );
    const r = 3.1 + i * 0.55;
    orb.add(glow(color, 3.2, 0.6));
    pivot.add(orb);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 160), new THREE.MeshBasicMaterial({ color: 0x2E2A6B, transparent: true, opacity: 0.22 }));
    ring.rotation.x = Math.PI / 2;
    pivot.add(ring);
    group.add(pivot);
    return { orb, r, speed: 0.35 - i * 0.05, phase: i * 1.7 };
  });

  const field = stars(low ? 600 : 2000, 40, 0xffffff, low ? 0.14 : 0.1);
  scene.add(field);

  let wide = true;
  opts.fit = (cam, aspect) => { wide = aspect > 1.1; group.position.y = wide ? 0 : -3.6; group.scale.setScalar(wide ? 1 : 0.6); };
  const root = document.documentElement;

  return (t, p) => {
    // 3D sits opposite the text: right in English, left in Arabic.
    const tx = wide ? (root.dir === 'rtl' ? -3.4 : 3.4) : 0;
    group.position.x += (tx - group.position.x) * 0.06;
    core.rotation.y = t * 0.25;
    core.rotation.x = t * 0.12;
    wire.rotation.y = -t * 0.15;
    const s = 1 + Math.sin(t * 2.2) * 0.04;
    core.scale.setScalar(s);
    orbs.forEach((o) => {
      const a = t * o.speed + o.phase;
      o.orb.position.set(Math.cos(a) * o.r, 0, Math.sin(a) * o.r);
      o.orb.rotation.y = t;
    });
    field.rotation.y = t * 0.01;
    camera.position.x = p.x * 1.2;
    camera.position.y = -p.y * 0.8;
    camera.lookAt(group.position.x * 0.4, group.position.y * 0.3, 0);
  };
}
