// Illustrative product screens (SVG) — not real screenshots.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const INK = '#2B2A5E';

function ui(p, L, rtl, x, y, w, h) {
  const { primary: c, secondary: s, ink } = p.color;
  const tx = rtl ? x + w - 14 : x + 14;
  const anchor = rtl ? 'end' : 'start';
  const rows = L.screen.rows.map((r, i) => {
    const ry = y + 92 + i * 34;
    const rx = rtl ? x + w * 0.36 : x + 12;
    const dot = rtl ? x + w - 22 : x + 24;
    return `<rect x="${rx}" y="${ry}" width="${w * 0.62}" height="26" rx="7" fill="${INK}" fill-opacity=".05"/>
      <circle cx="${dot}" cy="${ry + 13}" r="5" fill="${i % 2 ? s : c}"/>
      <text x="${rtl ? dot - 12 : dot + 12}" y="${ry + 17}" font-size="12" fill="${INK}" text-anchor="${anchor}">${esc(r)}</text>`;
  }).join('');
  const chartX = rtl ? x + 12 : x + w * 0.66 + 6;
  const bars = [0.4, 0.65, 0.5, 0.85, 0.7, 0.95].map((v, i) => {
    const bw = (w * 0.3 - 20) / 6, bh = 120 * v;
    return `<rect x="${chartX + i * (bw + 3)}" y="${y + 220 - bh}" width="${bw}" height="${bh}" rx="3" fill="url(#g-${p.id})"/>`;
  }).join('');
  return `<defs><linearGradient id="g-${p.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ink}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#FFFFFF"/>
    <rect x="${x}" y="${y}" width="${w}" height="38" fill="${c}" fill-opacity=".45"/>
    <text x="${tx}" y="${y + 25}" font-size="15" font-weight="800" fill="${INK}" text-anchor="${anchor}">${esc(L.screen.title)}</text>
    <circle cx="${rtl ? x + 18 : x + w - 18}" cy="${y + 19}" r="8" fill="${ink}"/>
    <rect x="${x + 12}" y="${y + 50}" width="${w * 0.3}" height="30" rx="8" fill="${c}" fill-opacity=".5"/>
    <rect x="${x + 22 + w * 0.3}" y="${y + 50}" width="${w * 0.3}" height="30" rx="8" fill="${s}" fill-opacity=".6"/>
    ${rows}${bars}`;
}

function tv(p, L, rtl, x, y, w, h) {
  const { primary: c, secondary: s } = p.color;
  const tiles = Array.from({ length: 8 }, (_, i) => {
    const col = i % 4, row = Math.floor(i / 4), tw = (w - 60) / 4;
    return `<rect x="${x + 12 + col * (tw + 12)}" y="${y + 150 + row * 80}" width="${tw}" height="68" rx="10" fill="${i % 3 ? c : s}" fill-opacity="${0.45 + (i % 4) * 0.15}"/>`;
  }).join('');
  const tabs = L.screen.rows.map((t, i) => {
    const tx = rtl ? x + w - 20 - i * 90 : x + 20 + i * 90;
    return `<text x="${tx}" y="${y + 30}" font-size="16" font-weight="800" fill="${i ? '#B9B6E0' : '#fff'}" text-anchor="${rtl ? 'end' : 'start'}">${esc(t)}</text>`;
  }).join('');
  return `<defs><linearGradient id="tvg" x1="0" x2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${s}"/></linearGradient></defs>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1F1D4B"/>${tabs}
    <rect x="${x + 12}" y="${y + 46}" width="${w - 24}" height="92" rx="12" fill="url(#tvg)"/>
    <path d="M${x + w / 2 - 14} ${y + 72}l34 20-34 20z" fill="#fff"/>${tiles}`;
}

export function mockupSVG(p, lang, prefix) {
  const L = p[lang], rtl = lang === 'ar';
  const label = esc(prefix + L.name);
  const open = (vb) => `<svg class="mockup" direction="ltr" viewBox="${vb}" role="img" aria-label="${label}">`;
  if (p.device === 'phone') {
    return `${open('0 0 230 440')}
      <rect x="2" y="2" width="226" height="436" rx="34" fill="${INK}"/>
      <svg x="12" y="38" width="206" height="380" viewBox="0 0 400 740" preserveAspectRatio="xMidYMin slice">${ui(p, L, rtl, 0, 0, 400, 740)}</svg>
      <rect x="85" y="14" width="60" height="10" rx="5" fill="#000"/></svg>`;
  }
  if (p.device === 'tv') {
    return `${open('0 0 600 400')}
      <rect x="4" y="4" width="592" height="340" rx="14" fill="${INK}"/>
      ${tv(p, L, rtl, 16, 16, 568, 316)}
      <rect x="250" y="346" width="100" height="22" fill="${INK}"/><rect x="180" y="366" width="240" height="10" rx="5" fill="${INK}"/></svg>`;
  }
  return `${open('0 0 600 400')}
    <rect x="60" y="10" width="480" height="320" rx="16" fill="${INK}"/>
    ${ui(p, L, rtl, 74, 24, 452, 292)}
    <path d="M10 338h580l-24 30H34z" fill="#C9C6EC"/><rect x="250" y="338" width="100" height="8" rx="4" fill="${INK}"/></svg>`;
}

export function iconSVG(id) {
  const icons = {
    hospital: '<path d="M26 8h12v18h18v12H38v18H26V38H8V26h18z" fill="currentColor"/>',
    nabd: '<path d="M32 10 4 22l28 12 28-12zM14 27v12c0 4 8 9 18 9s18-5 18-9V27l-18 8z" fill="currentColor"/><path d="M58 22v16" stroke="currentColor" stroke-width="4" stroke-linecap="round"/>',
    erp: '<g fill="currentColor"><rect x="6" y="6" width="22" height="22" rx="5"/><rect x="36" y="6" width="22" height="22" rx="5" opacity=".6"/><rect x="6" y="36" width="22" height="22" rx="5" opacity=".6"/><rect x="36" y="36" width="22" height="22" rx="5"/></g>',
    water: '<path d="M32 6C24 18 14 28 14 40a18 18 0 0 0 36 0C50 28 40 18 32 6z" fill="currentColor"/><path d="M24 42a8 8 0 0 0 8 8" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>',
    iptv: '<rect x="4" y="10" width="56" height="38" rx="7" fill="none" stroke="currentColor" stroke-width="5"/><path d="M26 20l14 9-14 9z" fill="currentColor"/><path d="M20 56h24" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>',
  };
  return `<svg class="icon" viewBox="0 0 64 64" aria-hidden="true">${icons[id]}</svg>`;
}
