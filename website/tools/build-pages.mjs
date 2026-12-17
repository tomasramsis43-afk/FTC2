// Generates one static page per product (hospital.html, training.html, erp.html, water.html, iptv.html).
// Text is pre-filled in English so the pages read well without JavaScript and for search engines;
// js/page.js switches the language exactly like the home page does.
// Run: node tools/build-pages.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRODUCTS, UI } from '../js/content.js';
import { DETAILS } from '../js/details.js';
import { lookup } from '../js/render.js';
import { iconSVG } from '../js/mockups.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cut = (from, to) => { const a = index.indexOf(from); const b = index.indexOf(to, a) + to.length; return index.slice(a, b); };

const T = (p) => `data-t="${p}">${esc(lookup(p, 'en'))}`;
const I = (k) => `data-i18n="${k}">${esc(UI.en[k])}`;
const CHECK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10.5l3.2 3L15 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// Shared parts, taken from the home page so they never drift apart.
const nav = cut('<header class="nav">', '</header>')
  .replace('<a class="brand" href="#hero">', '<a class="brand" href="./">')
  .replace('href="#products" data-i18n="navProducts"', 'href="./#products" data-i18n="navProducts"')
  .replace('href="#why" data-i18n="navWhy"', 'href="#overview" data-i18n="overviewNav"')
  .replace('>Why us</a>', '>Overview</a>')
  .replace('href="#contact" data-i18n="navContact"', 'href="#modules" data-i18n="modulesNav"')
  .replace('>Contact</a>', '>Modules</a>');
const contact = cut('<section id="contact"', '</section>');
const footer = cut('<footer class="foot">', '</footer>')
  .replace('<a class="brand" href="#hero">', '<a class="brand" href="./">')
  .replace(/href="#(why|steps|faq)"/g, 'href="./#$1"')
  .replace('<ul id="foot-products"></ul>', `<ul id="foot-products">${PRODUCTS.map((x) => `<li><a href="${x.slug}"><bdi ${T(`p.${x.id}.name`)}</bdi></a></li>`).join('')}</ul>`)
  .replace('<span id="year"></span>', `<span id="year">${new Date().getFullYear()}</span>`);
const fab = cut('<a class="whatsapp-fab"', '</a>');
const head = cut('<link rel="icon"', '<link rel="stylesheet" href="css/main.css">');

function page(p) {
  const d = DETAILS[p.id].en;
  const total = d.groups.reduce((n, g) => n + g.items.length, 0);
  const others = PRODUCTS.filter((x) => x.id !== p.id);
  const media = p.video
    ? `<video src="${p.video}" poster="${p.photo}" muted loop playsinline preload="metadata" aria-hidden="true"></video>`
    : `<img src="${p.photo}" alt="" data-alt="${p.id}" loading="lazy" decoding="async">`;
  const desc = `${p.en.name}: ${p.en.tagline}. ${p.en.desc}`;

  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
${head.replace(/<title>.*<\/title>/, `<title>${esc(p.en.name)} — ${esc(p.en.tagline)} | Trova org</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(desc)}">`)
    .replace(/<meta name="claude:search" content="[^"]*">\n/, '')
    .replace('<meta name="theme-color" content="#8DB9F0">', `<meta name="theme-color" content="${p.color.primary}">`)}
</head>
<body class="ppage" data-product="${p.id}" data-pid="${p.id}">
<div class="progress" aria-hidden="true"></div>

${nav}

<main>
  <section class="p-hero" id="top">
    <div class="wrap p-hero-in">
      <div class="txt">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="./" ${I('home')}</a><span aria-hidden="true">/</span><a href="./#products" ${I('products')}</a><span aria-hidden="true">/</span><bdi ${T(`p.${p.id}.name`)}</bdi></nav>
        <span class="tag reveal" ${T(`p.${p.id}.kicker`)}</span>
        <h1 class="reveal"><bdi ${T(`p.${p.id}.name`)}</bdi><span class="tl" ${T(`p.${p.id}.tagline`)}</span></h1>
        <p class="lead reveal" ${T(`p.${p.id}.desc`)}</p>
        <div class="chips reveal">${p.en.platforms.map((_, i) => `<span><bdi ${T(`p.${p.id}.platforms.${i}`)}</bdi></span>`).join('')}</div>
        <div class="ctas reveal">${p.download ? `<a class="btn dl" href="${p.download}" rel="noopener" download><span ${I('dlFree')}</span></a>` : ''}${p.trial ? `<a class="btn dl" href="${p.trial}" rel="noopener"><span ${I('trialFree')}</span></a>` : ''}<a class="btn${p.download || p.trial ? ' ghost' : ''}" href="#contact" ${I('demoFor')}</a><a class="btn ghost" href="#modules"><span ${I('modulesH')}</span></a></div>
      </div>
      <div class="stage reveal" data-device="${p.device}">
        <div class="frame"><img src="${p.stage}" alt="" decoding="async"></div>
        <span class="live"><i aria-hidden="true"></i><span ${T(`p.${p.id}.live`)}</span></span>
        <div class="shot" data-shot="${p.id}"></div>
      </div>
    </div>
  </section>

  <section class="p-overview" id="overview">
    <div class="wrap p-ov">
      <div>
        <p class="eyebrow reveal" ${I('ovKicker')}</p>
        <p class="p-intro reveal" ${T(`d.${p.id}.intro`)}</p>
      </div>
      <div class="p-media reveal">${media}</div>
      <div class="p-stats reveal">
        <div><b>${total}</b><span ${I('ovModules')}</span></div>
        <div><b>${d.groups.length}</b><span ${I('statGroups')}</span></div>
        <div><b>${p.en.platforms.length}</b><span ${I('statPlatforms')}</span></div>
      </div>
    </div>
  </section>

  <section class="p-modules" id="modules" aria-labelledby="modules-h">
    <div class="wrap">
      <h2 id="modules-h" class="reveal" ${I('modulesH')}</h2>
      <div class="p-groups">${d.groups.map((g, i) => `
        <article class="p-group reveal"><span class="pn">0${i + 1}</span><h3 ${T(`d.${p.id}.groups.${i}.t`)}</h3>
          <ul>${g.items.map((_, j) => `<li>${CHECK}<span ${T(`d.${p.id}.groups.${i}.items.${j}`)}</span></li>`).join('')}</ul></article>`).join('')}
      </div>
    </div>
  </section>

  <section class="p-high" aria-labelledby="high-h">
    <div class="wrap">
      <h2 id="high-h" class="reveal" ${I('highlightsH')}</h2>
      <ul class="bento">${p.en.features.map((_, i) => `<li class="reveal"><span class="n">${CHECK}</span><span ${T(`p.${p.id}.features.${i}`)}</span></li>`).join('')}</ul>
      <div class="ov-runs reveal"><span class="lbl" ${I('ovRuns')}</span>${d.runs.map((_, i) => `<span class="run">${CHECK}<span ${T(`d.${p.id}.runs.${i}`)}</span></span>`).join('')}</div>
    </div>
  </section>

  <section class="p-others" aria-labelledby="others-h">
    <div class="wrap">
      <h2 id="others-h" class="reveal" ${I('otherH')}</h2>
      <div class="cards others">${others.map((x) => `
        <div class="product-card reveal" data-pid="${x.id}">
          <a href="${x.slug}">
            <span class="shine"></span>
            <span class="ic">${iconSVG(x.id)}</span>
            <small ${T(`p.${x.id}.kicker`)}</small>
            <h3><bdi ${T(`p.${x.id}.name`)}</bdi></h3>
            <p ${T(`p.${x.id}.tagline`)}</p>
            <span class="go"><span ${I('discover')}</span> <span class="arr" aria-hidden="true">→</span></span>
          </a>
        </div>`).join('')}
      </div>
    </div>
  </section>

  ${contact}
</main>

${footer}

${fab}

<script src="vendor/gsap.min.js" defer></script>
<script src="vendor/ScrollTrigger.min.js" defer></script>
<script type="module" src="js/page.js"></script>
</body>
</html>
`;
}

for (const p of PRODUCTS) {
  fs.writeFileSync(path.join(root, `${p.slug}.html`), page(p));
  console.log('wrote', `${p.slug}.html`);
}
