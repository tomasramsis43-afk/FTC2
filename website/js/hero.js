// Home-page hero: one full-screen slide per product. The page colour blends from one product to the next as the
// visitor scrolls (or uses the arrows, arrow keys or a sideways swipe). The hero is a tall section with a pinned
// stage, so the scroll position alone decides how far the blend has gone.
import { PRODUCTS, HERO, UI } from './content.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (a) => `rgb(${a.map(Math.round).join()})`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// relative luminance: decides whether the text on the blended colour is dark or light
const lum = (a) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]);
};

export function initHero(doc, win, { reduced }) {
  const root = doc.getElementById('hero');
  const pin = root.querySelector('.hero-pin');
  const slidesEl = doc.getElementById('hero-slides');
  const segsEl = doc.getElementById('hero-segs');
  const nav = doc.querySelector('.nav');
  const N = HERO.length;
  const items = HERO.map((h) => ({ ...h, p: PRODUCTS.find((x) => x.id === h.id), a: hex(h.c1), b: hex(h.c2) }));
  let lang = doc.documentElement.lang || 'en';

  slidesEl.innerHTML = items.map((it, i) => `
    <article class="hs" data-i="${i}">
      <div class="hs-txt">
        <span class="hs-tag"></span>
        <div class="hs-h" role="heading" aria-level="2"></div>
        <p class="hs-sub"></p>
        <div class="ctas">
          <a class="btn" href="#contact" data-pick="${it.id}"></a>
          <a class="btn ghost" href="${it.p.slug}" data-go></a>
        </div>
      </div>
      <div class="hs-art" aria-hidden="true"><div class="hs-obj"><img src="${it.base || it.img}" alt="" width="1400" height="1400" decoding="async"${i === 0 ? ' fetchpriority="high"' : ' loading="lazy"'}></div>${it.ring ? `<img class="hs-ring" src="${it.ring}" alt="" width="1100" height="1100" decoding="async" loading="lazy">` : ''}</div>
    </article>`).join('');
  segsEl.innerHTML = items.map((_, i) => `<button class="seg" type="button" data-seg="${i}"><i></i></button>`).join('');
  const slides = [...slidesEl.querySelectorAll('.hs')];
  const fills = [...segsEl.querySelectorAll('.seg i')];
  const segBtns = [...segsEl.querySelectorAll('.seg')];

  const setLang = (l) => {
    lang = l;
    items.forEach((it, i) => {
      const el = slides[i], t = it[lang];
      el.querySelector('.hs-tag').textContent = it.p[lang].kicker;
      el.querySelector('.hs-h').innerHTML = t.h.split(' ').map((w) => `<span>${w}&nbsp;</span>`).join('');
      el.querySelector('.hs-sub').textContent = t.s;
      el.querySelector('.btn').textContent = UI[lang].demoFor;
      el.querySelector('.btn.ghost').textContent = UI[lang].fullPage;
      segBtns[i].setAttribute('aria-label', it.p[lang].name);
    });
  };

  // scroll position -> slide position (0 .. N-1)
  const travel = () => Math.max(1, root.offsetHeight - win.innerHeight);
  const fromScroll = () => clamp((-root.getBoundingClientRect().top / travel()) * (N - 1), 0, N - 1);
  const go = (i) => {
    i = clamp(i, 0, N - 1);
    const top = root.getBoundingClientRect().top + win.scrollY;
    win.scrollTo({ top: top + (i / (N - 1)) * travel(), behavior: reduced ? 'auto' : 'smooth' });
  };
  let target = fromScroll(), cur = target, running = false, visible = true;
  const wake = () => { if (!running && visible) { running = true; win.requestAnimationFrame(frame); } };
  win.addEventListener('scroll', () => { target = fromScroll(); wake(); }, { passive: true });
  win.addEventListener('resize', () => { target = fromScroll(); wake(); });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }, { rootMargin: '10% 0px' }).observe(root);

  function frame() {
    cur += (target - cur) * (reduced ? 1 : 0.09);
    if (Math.abs(target - cur) < 0.0005) cur = target;
    const i = Math.min(N - 2, Math.floor(cur)), f = cur - i, e = f * f * (3 - 2 * f);
    const A = items[i], B = items[i + 1] || A;
    const c1 = mix(A.a, B.a, e), c2 = mix(A.b, B.b, e);
    const dark = lum(c1) < 0.18;
    const fg = dark ? [250, 249, 255] : [20, 20, 58];
    const s = pin.style;
    s.setProperty('--c1', rgb(c1)); s.setProperty('--c2', rgb(c2));
    s.setProperty('--fg', rgb(fg)); s.setProperty('--fg2', `rgba(${fg.map(Math.round)},.68)`);
    s.setProperty('--chip', `rgba(${fg.map(Math.round)},.12)`);
    s.setProperty('--hb', rgb(fg)); s.setProperty('--hbf', rgb(c1));
    nav.classList.toggle('on-dark', dark);

    const sgn = doc.documentElement.dir === 'rtl' ? -1 : 1;
    slides.forEach((el, k) => {
      const d = cur - k, ad = Math.abs(d), vis = Math.max(0, 1 - ad * 1.7);
      el.style.opacity = vis;
      el.style.visibility = vis > 0.01 ? 'visible' : 'hidden';
      el.style.pointerEvents = ad < 0.5 ? 'auto' : 'none';
      el.querySelector('.hs-art').style.transform = `translate3d(${-d * 16 * sgn}vw,${ad * 3}vh,0) rotate(${-d * 7 * sgn}deg) scale(${1 - ad * 0.18})`;
      el.dataset.vis = vis;
      el.querySelector('.hs-txt').style.transform = `translate3d(${-d * 5 * sgn}vw,0,0)`;
      el.querySelectorAll('.hs-h span').forEach((w, j) => {
        const dd = d + (d > 0 ? j * 0.05 : -j * 0.05);
        w.style.transform = `translate3d(0,${-dd * 48}px,0)`;
        w.style.opacity = Math.max(0, 1 - Math.abs(dd) * 1.9);
      });
    });
    fills.forEach((el, k) => { el.style.width = `${clamp(cur - k + 1, 0, 1) * 100}%`; });
    segBtns.forEach((b, k) => b.toggleAttribute('aria-current', k === Math.round(cur)));
    root.classList.toggle('moved', cur > 0.15);
    if (cur !== target && visible) win.requestAnimationFrame(frame); else running = false;
  }


  // Ambient motion that needs no scrolling: the ring flies in and settles when a slide appears, then keeps
  // turning slowly, and the object itself floats gently.
  const rings = slides.map((el) => el.querySelector('.hs-ring'));
  const objs = slides.map((el) => el.querySelector('.hs-obj'));
  const state = slides.map(() => ({ on: false, t0: 0 }));
  const ease = (x) => 1 - (1 - x) ** 3;
  function ambient(now) {
    if (visible) {
      const sgn = doc.documentElement.dir === 'rtl' ? -1 : 1;
      slides.forEach((el, k) => {
        const vis = Number(el.dataset.vis || 0), st = state[k];
        if (vis > 0.55 && !st.on) { st.on = true; st.t0 = now; }
        if (vis < 0.04) st.on = false;
        const ring = rings[k];
        if (ring) {
          const q = reduced ? 1 : st.on ? ease(clamp((now - st.t0) / 2000, 0, 1)) : 0, m = 1 - q;
          const spin = reduced ? 0 : now * 0.008 * sgn;
          ring.style.opacity = vis * Math.min(1, q * 3);
          ring.style.transform = `translate3d(${m * 18 * sgn}vw,${m * 120}vh,0) rotate(${spin - m * 260 * sgn}deg) scale(${(items[k].rs || 1.1) + m * 0.9 + Math.sin(now / 1900 + k) * 0.015})`;
        }
        if (!reduced && objs[k]) objs[k].style.transform = `translate3d(0,${Math.sin(now / 1500 + k * 1.7) * 9}px,0) rotate(${Math.sin(now / 2600 + k) * 1.2}deg)`;
      });
    }
    win.requestAnimationFrame(ambient);
  }
  win.requestAnimationFrame(ambient);

  // arrows, keys, swipe
  root.querySelector('.hs-prev').addEventListener('click', () => go(Math.round(cur) - 1));
  root.querySelector('.hs-next').addEventListener('click', () => go(Math.round(cur) + 1));
  segsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-seg]'); if (b) go(Number(b.dataset.seg)); });
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest('input,textarea,select,[contenteditable]')) return;
    const r = root.getBoundingClientRect();
    if (r.top > 0 || r.bottom < win.innerHeight * 0.5) return;
    const flip = doc.documentElement.dir === 'rtl' ? -1 : 1;
    go(Math.round(cur) + (e.key === 'ArrowRight' ? flip : -flip));
  });
  let sx = null, sy = null;
  pin.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  pin.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(Math.round(cur) + (dx < 0 ? 1 : -1));
    sx = sy = null;
  }, { passive: true });

  // "Full product page": the slide colour grows from the button, then the product page opens
  let wipe = null;
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-go]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (reduced) return;
    e.preventDefault();
    const r = a.getBoundingClientRect();
    const it = items[Math.round(cur)];
    wipe = doc.createElement('div');
    wipe.className = 'hero-wipe';
    wipe.style.cssText = `--wx:${r.left + r.width / 2}px;--wy:${r.top + r.height / 2}px;background:${it.c1}`;
    doc.body.appendChild(wipe);
    wipe.getBoundingClientRect();
    wipe.classList.add('on');
    win.setTimeout(() => { win.location.href = a.href; }, 650);
  });
  win.addEventListener('pageshow', (e) => { if (e.persisted && wipe) { wipe.remove(); wipe = null; } });

  setLang(lang);
  frame();
  return { setLang };
}
