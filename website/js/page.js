// Entry point for the product pages (hospital.html, training.html, erp.html, water.html, iptv.html).
import { CONFIG } from './config.js';
import { DEFAULT_LANG, LANGS, PRODUCTS } from './content.js';
import { applyLang } from './render.js';
import { initContact, updateContactLinks } from './contact.js';
import { initMotion } from './motion.js';

const doc = document, win = window;
const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
const p = PRODUCTS.find((x) => x.id === doc.body.dataset.product);

const stored = () => { try { return win.localStorage.getItem('trova-lang'); } catch { return null; } };
let lang = LANGS.includes(stored()) ? stored() : DEFAULT_LANG;

const setLang = (l) => {
  lang = l;
  applyLang(doc, lang, CONFIG);
  doc.title = `${p[lang].name} — ${p[lang].tagline} | ${CONFIG.brandName}`;
  updateContactLinks(doc, CONFIG, lang);
  try { win.localStorage.setItem('trova-lang', lang); } catch { /* private mode */ }
  win.ScrollTrigger?.refresh();
};

setLang(lang);
doc.getElementById('f-product').value = p.id;
initContact(doc, win, CONFIG, () => lang);
doc.getElementById('lang').addEventListener('click', () => setLang(lang === 'en' ? 'ar' : 'en'));

// the product video plays only while it is on screen
const v = doc.querySelector('.p-media video');
if (v && !reduced) {
  new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 }).observe(v);
}

const startMotion = () => { doc.documentElement.classList.add('js'); initMotion(doc, win, { reduced }); };
if (doc.readyState === 'complete' || win.gsap) startMotion();
else win.addEventListener('load', startMotion, { once: true });
