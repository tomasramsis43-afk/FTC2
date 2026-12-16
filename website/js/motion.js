import { UI } from './content.js';

const setFinal = (doc) => {
  doc.querySelectorAll('[data-count]').forEach((el) => { el.textContent = el.dataset.count + (el.dataset.suffix || ''); });
  doc.querySelectorAll('.reveal').forEach((el) => { el.style.opacity = '1'; });
};

export function initMotion(doc, win, { reduced }) {
  const nav = doc.querySelector('.nav');
  const bar = doc.querySelector('.progress');
  const onScroll = () => {
    nav.classList.toggle('scrolled', win.scrollY > 40);
    const max = doc.documentElement.scrollHeight - win.innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? win.scrollY / max : 0})`;
  };
  win.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // expanding photo gallery: hover, focus or tap opens a panel
  const panels = [...doc.querySelectorAll('.panel')];
  const playable = !reduced;
  const syncVideo = (x) => {
    const v = x.querySelector('video');
    if (!v) return;
    if (x.classList.contains('on') && playable && x.dataset.seen) v.play().catch(() => {});
    else v.pause();
  };
  const openPanel = (p) => panels.forEach((x) => { x.classList.toggle('on', x === p); syncVideo(x); });
  // videos start only once the gallery is on screen
  const gio = new IntersectionObserver((es) => es.forEach((e) => {
    panels.forEach((x) => { if (e.isIntersecting) x.dataset.seen = '1'; else delete x.dataset.seen; syncVideo(x); });
  }));
  const gal = doc.getElementById('gallery');
  if (gal) gio.observe(gal);

  // showreel: plays while visible, with a pause/play button
  const reel = doc.getElementById('reel-video');
  const rbtn = doc.getElementById('reel-btn');
  if (reel && rbtn) {
    let userPaused = reduced;
    const setBtn = () => {
      const paused = reel.paused;
      rbtn.classList.toggle('paused', paused);
      rbtn.dataset.i18nLabel = paused ? 'play' : 'pause';
      rbtn.setAttribute('aria-label', UI[doc.documentElement.lang][rbtn.dataset.i18nLabel]);
    };
    reel.addEventListener('play', setBtn);
    reel.addEventListener('pause', setBtn);
    rbtn.addEventListener('click', () => {
      if (reel.paused) { userPaused = false; reel.play().catch(() => {}); } else { userPaused = true; reel.pause(); }
    });
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !userPaused) reel.play().catch(() => {}); else reel.pause();
    }, { threshold: 0.25 }).observe(reel);
    setBtn();
  }
  panels.forEach((p) => {
    p.addEventListener('pointerenter', () => openPanel(p));
    p.addEventListener('focus', () => openPanel(p));
    p.addEventListener('click', (e) => {
      if (!p.classList.contains('on') && win.matchMedia('(min-width:801px)').matches) { e.preventDefault(); openPanel(p); }
    });
  });

  const gsap = win.gsap;
  if (reduced || !gsap || !win.ScrollTrigger) { setFinal(doc); return; }
  gsap.registerPlugin(win.ScrollTrigger);

  // ظهور تدريجي مع السكرول
  win.ScrollTrigger.batch('.reveal', {
    start: 'top 90%',
    once: true,
    onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true }),
  });

  // عدّادات
  doc.querySelectorAll('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count), suf = el.dataset.suffix || '';
    el.textContent = '0' + suf;
    const o = { v: 0 };
    win.ScrollTrigger.create({
      trigger: el, start: 'top 90%', once: true,
      onEnter: () => gsap.to(o, { v: end, duration: 1.8, ease: 'power2.out', onUpdate: () => { el.textContent = Math.round(o.v) + suf; } }),
    });
  });

  // parallax خفيف لنص الهيرو
  gsap.to('.hero-in', { yPercent: 18, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: '#hero', start: 'top top', end: 'bottom top', scrub: true } });

  // كروت مائلة 3D
  if (win.matchMedia('(pointer:fine)').matches) {
    doc.querySelectorAll('.product-card').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        card.style.transform = `rotateY(${(x - 0.5) * 20}deg) rotateX(${(0.5 - y) * 20}deg) translateZ(10px)`;
        card.style.setProperty('--mx', x * 100 + '%');
        card.style.setProperty('--my', y * 100 + '%');
      });
      card.addEventListener('pointerleave', () => { card.style.transform = ''; });
    });

    // مؤشر مخصص
    const cur = doc.querySelector('.cursor');
    let cx = 0, cy = 0, tx = 0, ty = 0;
    win.addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; cur.classList.add('on'); }, { passive: true });
    doc.addEventListener('pointerover', (e) => cur.classList.toggle('big', !!e.target.closest('a,button,.product-card,input,select,textarea')));
    gsap.ticker.add(() => { cx += (tx - cx) * 0.2; cy += (ty - cy) * 0.2; cur.style.transform = `translate(${cx}px,${cy}px)`; });
  }
}
