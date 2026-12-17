import { HERO } from './content.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixW = (c, k) => c.map((v) => Math.round(v + (255 - v) * k)); // k of the way to white
const LAV = hex('#F6F5FD');

// The page background drifts to the colour of whichever product is on screen, as the hero does.
export function initFlow(doc, win, { reduced }) {
  const root = doc.documentElement;
  const stops = [...doc.querySelectorAll('.product')].map((el) => {
    const h = HERO.find((x) => x.id === el.dataset.product);
    return { el, rgb: mixW(hex(h.c2), 0.68) };
  });
  const rest = { rgb: LAV };
  const objs = [...doc.querySelectorAll('.stage .obj')];
  const cards = [...doc.querySelectorAll('.product-card .pc-obj')];

  const update = () => {
    const vh = win.innerHeight, mid = vh * 0.5;
    // list of [centre y, colour]; the page before the first product and after the last is lavender
    const pts = [[-1e9, LAV]];
    stops.forEach((s) => {
      const r = s.el.getBoundingClientRect();
      pts.push([r.top + r.height * 0.18, LAV], [r.top + Math.min(r.height * 0.5, vh * 0.9), s.rgb], [r.bottom - r.height * 0.15, s.rgb]);
    });
    pts.push([1e9, LAV]);
    let a = pts[0], b = pts[1];
    for (let i = 0; i < pts.length - 1; i++) { if (pts[i][0] <= mid && pts[i + 1][0] >= mid) { a = pts[i]; b = pts[i + 1]; break; } }
    const t = b[0] === a[0] ? 0 : Math.min(1, Math.max(0, (mid - a[0]) / (b[0] - a[0])));
    const e = t * t * (3 - 2 * t);
    const c = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * e));
    root.style.setProperty('--flow', `rgb(${c})`);
    if (reduced) return;
    objs.forEach((o) => {
      const r = o.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) return;
      const p = (r.top + r.height / 2 - mid) / vh;
      o.style.setProperty('--oy', `${(p * -70).toFixed(1)}px`);
      o.style.setProperty('--or', `${(p * 5).toFixed(2)}deg`);
    });
    cards.forEach((o) => {
      const r = o.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      o.style.setProperty('--cy', `${(((r.top + r.height / 2 - mid) / vh) * -18).toFixed(1)}px`);
    });
  };
  let q = 0;
  const on = () => { if (!q) q = win.requestAnimationFrame(() => { q = 0; update(); }); };
  win.addEventListener('scroll', on, { passive: true });
  win.addEventListener('resize', on);
  win.addEventListener('load', on);
  update();
  return { refresh: update };
}
