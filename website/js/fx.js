// A themed ribbon per product that flies in from far below as you scroll and winds around its object.
const NS = 'http://www.w3.org/2000/svg';
const el = (doc, name, attrs = {}) => { const n = doc.createElementNS(NS, name); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };

// id -> look. kind: how the line is shaped; layers: [width, opacity, dash, colour]
const THEMES = {
  water: { grad: ['#E6FAFF', '#7FD3EE', '#2E9CCB'], ripple: 16, layers: [[44, .28, '', 'g'], [18, .85, '', 'g'], [5, .95, '', '#fff']], head: '#EFFFFF', drops: true },
  erp: { grad: ['#C9CEFF', '#8E98F0', '#5560C9'], ripple: 0, layers: [[16, .22, '', 'g'], [14, .95, '1 30', 'g'], [3, .7, '', '#fff']], head: '#fff', cap: 'square' },
  hospital: { grad: ['#FFFFFF', '#9CC7F2', '#3F85D0'], ripple: 0, spikes: true, layers: [[26, .22, '', 'g'], [7, .95, '', 'g'], [2.5, .9, '', '#fff']], head: '#fff' },
  nabd: { grad: ['#FFE3CC', '#F5B08A', '#D9703F'], ripple: 6, layers: [[30, .2, '', 'g'], [11, .95, '1 24', 'g'], [3, .8, '', '#fff']], head: '#FFF4EA', cap: 'round' },
  iptv: { grad: ['#FF9BF0', '#B07BFF', '#5B6BFF'], ripple: 0, layers: [[52, .24, '', 'g'], [12, .95, '', 'g'], [3, 1, '', '#fff']], head: '#fff', glow: true },
};

const CX = 500, CY = 500;
function pathPoints(theme) {
  const pts = [], N = 260, turns = 2.1, tilt = -0.42, sq = 0.46;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const th = Math.PI * 0.2 + t * turns * 2 * Math.PI;
    const r = 215 + 950 * Math.pow(1 - t, 2);
    let x = r * Math.cos(th), y = r * Math.sin(th) * sq;
    if (theme.ripple) { const w = Math.sin(t * 60) * theme.ripple * (1 - t * .4); x += w * Math.sin(th); y += w * Math.cos(th); }
    if (theme.spikes) { const ph = (t * 34) % 1; if (ph > .42 && ph < .62) y += (ph < .5 ? -1 : 1) * 70 * Math.sin((ph - .42) / .2 * Math.PI) * (1 - t * .3); }
    const c = Math.cos(tilt), s = Math.sin(tilt);
    pts.push([CX + x * c - y * s, CY + x * s + y * c]);
  }
  return pts;
}
const toD = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');

export function initFx(doc, win, { reduced }) {
  const items = [];
  doc.querySelectorAll('.product .stage .obj').forEach((obj) => {
    const id = obj.closest('.product').dataset.product;
    const theme = THEMES[id];
    if (!theme) return;
    const svg = el(doc, 'svg', { class: 'fx', viewBox: '0 0 1000 1000', 'aria-hidden': 'true', focusable: 'false' });
    const defs = el(doc, 'defs');
    const g = el(doc, 'linearGradient', { id: `fxg-${id}`, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 1600, x2: 1000, y2: 200 });
    theme.grad.forEach((c, i) => g.append(el(doc, 'stop', { offset: i / 2, 'stop-color': c })));
    const mask = el(doc, 'mask', { id: `fxm-${id}`, maskUnits: 'userSpaceOnUse', x: -1200, y: -1200, width: 3400, height: 3400 });
    const d = toD(pathPoints(theme));
    const reveal = el(doc, 'path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 70, 'stroke-linecap': 'round' });
    mask.append(reveal);
    defs.append(g, mask);
    const grp = el(doc, 'g', { mask: `url(#fxm-${id})` });
    theme.layers.forEach(([w, o, dash, col]) => {
      const a = { d, fill: 'none', stroke: col === 'g' ? `url(#fxg-${id})` : col, 'stroke-width': w, 'stroke-opacity': o, 'stroke-linecap': theme.cap || 'round', 'stroke-linejoin': 'round' };
      if (dash) a['stroke-dasharray'] = dash.split(' ').map((n, i) => (i ? n : n)).join(' ');
      grp.append(el(doc, 'path', a));
    });
    const head = el(doc, 'circle', { r: 16, fill: theme.head, class: 'fx-head' });
    const drops = theme.drops ? [0, 1, 2, 3, 4].map((i) => el(doc, 'circle', { r: 11 - i * 1.6, fill: '#BFEFFF', 'fill-opacity': .85 - i * .12 })) : [];
    svg.append(defs, grp, head, ...drops);
    obj.append(svg);
    const probe = el(doc, 'path', { d });
    items.push({ obj, stage: obj.parentElement, reveal, head, drops, probe, len: probe.getTotalLength() });
  });
  if (!items.length) return;
  items.forEach((it) => { it.reveal.style.strokeDasharray = `${it.len} ${it.len * 2}`; });

  const paint = (it, p) => {
    const e = p * p * (3 - 2 * p);
    const L = it.len * e;
    it.reveal.style.strokeDashoffset = String(it.len - L);
    const pt = it.probe.getPointAtLength(Math.max(0.01, L));
    it.head.setAttribute('cx', pt.x); it.head.setAttribute('cy', pt.y);
    it.head.style.opacity = e > 0.01 && e < 0.995 ? 1 : 0;
    it.drops.forEach((d, i) => {
      const q = it.probe.getPointAtLength(Math.max(0.01, L - (i + 1) * 34));
      d.setAttribute('cx', q.x + (i % 2 ? 9 : -9)); d.setAttribute('cy', q.y + i * 5);
      d.style.opacity = e > 0.02 && e < 0.995 ? 1 : 0;
    });
  };
  const update = () => {
    const vh = win.innerHeight;
    items.forEach((it) => {
      const r = it.stage.getBoundingClientRect();
      if (r.bottom < -300 || r.top > vh + 300) return;
      const p = reduced ? 1 : Math.min(1, Math.max(0, (vh * 0.92 - r.top) / (vh * 0.85)));
      paint(it, p);
    });
  };
  let q = 0;
  const on = () => { if (!q) q = win.requestAnimationFrame(() => { q = 0; update(); }); };
  win.addEventListener('scroll', on, { passive: true });
  win.addEventListener('resize', on);
  update();
}
