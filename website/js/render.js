import { mockupSVG, iconSVG } from './mockups.js';
import { UI, PRODUCTS, STATS, WHY, MARQUEE, STEPS, FAQ } from './content.js';

const vars = (p) => `--p:${p.color.primary};--s:${p.color.secondary};--pi:${p.color.ink}`;

// Resolve a data-t path like "p.erp.features.2" or "w.1.0" to text for a language.
export function lookup(path, lang) {
  const [kind, a, b, c] = path.split('.');
  if (kind === 'ui') return UI[lang][a];
  if (kind === 'p') {
    const v = PRODUCTS.find((p) => p.id === a)[lang][b];
    return c === undefined ? v : v[c];
  }
  if (kind === 's') return STATS[a][lang];
  if (kind === 'w') return WHY[a][lang][b];
  if (kind === 'st') return STEPS[a][lang][b];
  if (kind === 'q') return FAQ[a][lang][b];
  if (kind === 'm') return MARQUEE[lang][a];
  return '';
}

// Builds the structure once; all text is filled by applyLang so switching never rebuilds the 3D canvases.
export function renderStructure(doc) {
  doc.getElementById('cards').innerHTML = PRODUCTS.map((p) => `
    <div class="product-card reveal" style="${vars(p)}">
      <a href="#${p.id}">
        <span class="shine"></span>
        <span class="ic">${iconSVG(p.id)}</span>
        <small data-t="p.${p.id}.kicker"></small>
        <h3><bdi data-t="p.${p.id}.name"></bdi></h3>
        <p data-t="p.${p.id}.tagline"></p>
        <span class="go"><span data-i18n="discover"></span> <span class="arr" aria-hidden="true">→</span></span>
      </a>
    </div>`).join('');

  doc.getElementById('product-sections').innerHTML = PRODUCTS.map((p) => `
    <section class="product" id="${p.id}" data-product="${p.id}" style="${vars(p)}" aria-labelledby="h-${p.id}">
      <div class="wrap">
        <div class="txt">
          <span class="tag reveal" data-t="p.${p.id}.kicker"></span>
          <h2 id="h-${p.id}" class="reveal"><bdi data-t="p.${p.id}.name"></bdi><span class="tl" data-t="p.${p.id}.tagline"></span></h2>
          <p class="lead reveal" data-t="p.${p.id}.desc"></p>
          <div class="chips reveal">${p.en.platforms.map((_, i) => `<span><bdi data-t="p.${p.id}.platforms.${i}"></bdi></span>`).join('')}</div>
          <a class="btn reveal" href="#contact" data-pick="${p.id}"><span data-i18n="demoFor"></span></a>
        </div>
        <div class="stage reveal" data-device="${p.device}">
          <canvas data-scene="${p.id}" aria-hidden="true"></canvas>
          <div class="shot" data-shot="${p.id}"></div>
        </div>
      </div>
      <div class="wrap"><ul class="bento">${p.en.features.map((_, i) => `<li class="reveal"><span class="n">0${i + 1}</span><span data-t="p.${p.id}.features.${i}"></span></li>`).join('')}</ul></div>
    </section>`).join('');

  doc.getElementById('stats-list').innerHTML = STATS.map((s, i) => `
    <div class="stat reveal"><b><span data-count="${s.value}" data-suffix="${s.suffix}">${s.value}${s.suffix}</span></b><span data-t="s.${i}"></span></div>`).join('');

  doc.getElementById('why-list').innerHTML = WHY.map((_, i) => `
    <article class="reveal"><i style="--a:${i * 90}deg"></i><h3 data-t="w.${i}.0"></h3><p data-t="w.${i}.1"></p></article>`).join('');

  doc.getElementById('hero-chips').innerHTML = PRODUCTS.map((p, i) => `
    <a class="chip c${i}" href="#${p.id}" tabindex="-1" style="${vars(p)}"><span class="ic">${iconSVG(p.id)}</span><span><bdi data-t="p.${p.id}.name"></bdi><small data-t="p.${p.id}.kicker"></small></span></a>`).join('');
  doc.getElementById('gallery').innerHTML = PRODUCTS.map((p, i) => `
    <a class="panel${i === 0 ? ' on' : ''}" href="#${p.id}" style="${vars(p)}">
      <img src="${p.photo}" alt="" data-alt="${p.id}" loading="lazy" decoding="async">${p.video ? `<video src="${p.video}" poster="${p.photo}" muted loop playsinline preload="none" aria-hidden="true"></video>` : ''}
      <span class="cap"><small data-t="p.${p.id}.kicker"></small><b><bdi data-t="p.${p.id}.name"></bdi></b><em data-t="p.${p.id}.tagline"></em><span class="more"><span data-i18n="open"></span> <span class="arr" aria-hidden="true">→</span></span></span>
    </a>`).join('');
  const m = MARQUEE.en.map((_, i) => `<span data-t="m.${i}"></span>`).join('');
  doc.getElementById('marquee').innerHTML = `<div class="row">${m}</div><div class="row" aria-hidden="true">${m}</div>`;
  doc.getElementById('steps-list').innerHTML = STEPS.map((_, i) => `
    <li class="reveal"><span class="sn">${i + 1}</span><h3 data-t="st.${i}.0"></h3><p data-t="st.${i}.1"></p></li>`).join('');
  doc.getElementById('faq-list').innerHTML = FAQ.map((_, i) => `
    <details class="reveal"${i === 0 ? ' open' : ''}><summary data-t="q.${i}.0"></summary><p data-t="q.${i}.1"></p></details>`).join('');
  doc.getElementById('foot-products').innerHTML = PRODUCTS.map((p) => `<li><a href="#${p.id}"><bdi data-t="p.${p.id}.name"></bdi></a></li>`).join('');
  doc.querySelectorAll('#year').forEach((el) => { el.textContent = new Date().getFullYear(); });
}

export function applyLang(doc, lang, CONFIG) {
  const root = doc.documentElement;
  root.lang = lang;
  root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  doc.title = UI[lang].title;
  doc.querySelectorAll('[data-bind]').forEach((el) => { el.textContent = CONFIG[el.dataset.bind]; });
  doc.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = UI[lang][el.dataset.i18n]; });
  doc.querySelectorAll('[data-i18n-label]').forEach((el) => el.setAttribute('aria-label', UI[lang][el.dataset.i18nLabel]));
  doc.querySelectorAll('[data-t]').forEach((el) => { el.textContent = lookup(el.dataset.t, lang); });
  doc.querySelectorAll('[data-alt]').forEach((el) => { el.alt = PRODUCTS.find((x) => x.id === el.dataset.alt).alt[lang]; });
  doc.querySelectorAll('[data-shot]').forEach((el) => {
    const p = PRODUCTS.find((x) => x.id === el.dataset.shot);
    el.innerHTML = mockupSVG(p, lang, UI[lang].shotPrefix);
  });

  const btn = doc.getElementById('lang');
  btn.textContent = UI[lang].langBtn;
  btn.lang = lang === 'ar' ? 'en' : 'ar';
  btn.setAttribute('aria-label', UI[lang].langLabel);

  const sel = doc.getElementById('f-product');
  const cur = sel.value;
  sel.innerHTML = PRODUCTS.map((p) => `<option value="${p.id}"></option>`).join('');
  [...sel.options].forEach((o, i) => { o.textContent = PRODUCTS[i][lang].name; });
  if (cur) sel.value = cur;
}
