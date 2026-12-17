import { CONFIG } from './config.js';
import { DEFAULT_LANG, LANGS } from './content.js';
import { renderStructure, applyLang } from './render.js';
import { initContact, updateContactLinks } from './contact.js';
import { initMotion } from './motion.js';
import { initHero } from './hero.js';
import { initFlow } from './flow.js';
import { initFx } from './fx.js';
import { initScenes } from './scenes.js';

const doc = document, win = window;
const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;

const stored = () => { try { return win.localStorage.getItem('trova-lang'); } catch { return null; } };
let lang = LANGS.includes(stored()) ? stored() : DEFAULT_LANG;

const setLang = (l) => {
  lang = l;
  applyLang(doc, lang, CONFIG);
  hero.setLang(lang);
  updateContactLinks(doc, CONFIG, lang);
  try { win.localStorage.setItem('trova-lang', lang); } catch { /* private mode */ }
  win.ScrollTrigger?.refresh();
  flow.refresh();
};

renderStructure(doc);

const hero = initHero(doc, win, { reduced });
const flow = initFlow(doc, win, { reduced });
initFx(doc, win, { reduced });
initScenes(doc, win, { reduced });
setLang(lang);
initContact(doc, win, CONFIG, () => lang);
doc.getElementById('lang').addEventListener('click', () => setLang(lang === 'en' ? 'ar' : 'en'));

// GSAP is loaded with defer; wait for it.
const startMotion = () => { doc.documentElement.classList.add('js'); initMotion(doc, win, { reduced }); };
if (doc.readyState === 'complete' || win.gsap) startMotion();
else win.addEventListener('load', startMotion, { once: true });
