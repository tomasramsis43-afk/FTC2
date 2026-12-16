/* ═══════════════════════════════════════════════════════════
   شاشة الدخول التفاعلية — يكمّل login-fx.css
   لا يغيّر منطق الدخول: يراقب ظهور الشاشة/رسالة الخطأ فقط ويضيف الحركة.
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const screen = document.getElementById('server-login-screen');
  if (!screen) return;
  const card = screen.querySelector('.login-container');
  const box = screen.querySelector('.login-box');
  const form = document.getElementById('server-login-form');
  const errEl = document.getElementById('server-login-error');
  const passEl = document.getElementById('server-login-pass');
  const btn = form && form.querySelector('button[type="submit"]');
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = !(window.matchMedia && window.matchMedia('(hover: none)').matches);

  /* ── عناصر الزينة ── */
  const geo = screen.querySelector('.geo-bg-abs');
  if (geo) {
    const reveal = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    reveal.setAttribute('class', 'lfx-reveal');
    reveal.setAttribute('aria-hidden', 'true');
    reveal.innerHTML = '<use href="#geo-art" width="100%" height="100%"/>';
    geo.after(reveal);
  }
  const spot = document.createElement('div');
  spot.className = 'lfx-spot';
  spot.setAttribute('aria-hidden', 'true');
  screen.insertBefore(spot, screen.firstChild);
  ['o1', 'o2'].forEach(k => {
    const o = document.createElement('div');
    o.className = 'lfx-orb ' + k;
    o.setAttribute('aria-hidden', 'true');
    screen.insertBefore(o, screen.firstChild);
  });
  if (card) {
    const glare = document.createElement('div');
    glare.className = 'lfx-glare';
    glare.setAttribute('aria-hidden', 'true');
    card.appendChild(glare);
  }
  // لفّ اللوجو بحاوية تتحرك وتنبض
  const logoImg = screen.querySelector('.login-logo-panel img');
  let logoWrap = null;
  if (logoImg && !logoImg.parentElement.classList.contains('lfx-logo-wrap')) {
    logoWrap = document.createElement('span');
    logoWrap.className = 'lfx-logo-wrap';
    logoImg.replaceWith(logoWrap);
    logoWrap.appendChild(logoImg);
  }
  // ترقيم العناصر للدخول المتتابع
  if (box) {
    const items = [box.querySelector('h2'), box.querySelector('p.sub'), ...box.querySelectorAll('#server-login-form > .field, #server-login-form > button')];
    items.filter(Boolean).forEach((el, i) => { el.classList.add('lfx-stagger'); el.style.setProperty('--i', i); });
  }
  // شريط امتلاء كلمة المرور
  if (passEl) {
    const wrap = passEl.closest('.password-field-wrap') || passEl;
    const meter = document.createElement('div');
    meter.className = 'lfx-pass-meter';
    meter.innerHTML = '<i></i>';
    wrap.after(meter);
    const upd = () => meter.style.setProperty('--lfx-fill', Math.min(100, (passEl.value.length / 10) * 100) + '%');
    passEl.addEventListener('input', upd);
    passEl.addEventListener('focus', () => screen.classList.add('lfx-secret'));
    passEl.addEventListener('blur', () => screen.classList.remove('lfx-secret'));
    upd();
  }

  // توقيع المطوّر أسفل الشاشة
  if (!screen.querySelector('.lfx-credit')) {
    const credit = document.createElement('div');
    credit.className = 'lfx-credit';
    credit.setAttribute('dir', 'ltr');
    credit.innerHTML = '<span class="lfx-credit-line"></span><span>Created by</span><b>TR</b><span class="lfx-credit-line"></span>';
    screen.appendChild(credit);
  }

  /* ── تتبّع الماوس (بحركة ناعمة lerp) ── */
  let tx = 0.5, ty = 0.5, cx = 0.5, cy = 0.5, raf = 0, active = false;
  const visible = () => screen.style.display !== 'none' && screen.getClientRects().length > 0;

  function frame() {
    raf = 0;
    if (!visible()) return;
    cx += (tx - cx) * 0.12;
    cy += (ty - cy) * 0.12;
    const W = screen.clientWidth || 1, H = screen.clientHeight || 1;
    screen.style.setProperty('--mx', (cx * W).toFixed(1) + 'px');
    screen.style.setProperty('--my', (cy * H).toFixed(1) + 'px');
    const dx = cx - 0.5, dy = cy - 0.5;
    screen.style.setProperty('--lfx-px', (-dx * 36).toFixed(2) + 'px');
    screen.style.setProperty('--lfx-py', (-dy * 28).toFixed(2) + 'px');
    if (card) {
      const r = card.getBoundingClientRect();
      const lx = (cx * W - r.left) / r.width, ly = (cy * H - r.top) / r.height;
      const near = Math.max(0, 1 - Math.hypot(lx - 0.5, ly - 0.5) / 1.4);
      card.style.setProperty('--lfx-rx', (-(ly - 0.5) * 9 * near).toFixed(2) + 'deg');
      card.style.setProperty('--lfx-ry', ((lx - 0.5) * 11 * near).toFixed(2) + 'deg');
      card.style.setProperty('--gx', (lx * 100).toFixed(1) + '%');
      card.style.setProperty('--gy', (ly * 100).toFixed(1) + '%');
    }
    if (logoWrap) {
      const r = logoWrap.getBoundingClientRect();
      const ox = cx * W - (r.left + r.width / 2), oy = cy * H - (r.top + r.height / 2);
      const d = Math.hypot(ox, oy) || 1, k = Math.min(10, d / 30);
      logoWrap.style.setProperty('--lfx-lx', (ox / d * k).toFixed(2) + 'px');
      logoWrap.style.setProperty('--lfx-ly', (oy / d * k).toFixed(2) + 'px');
    }
    if (Math.abs(tx - cx) > 0.0005 || Math.abs(ty - cy) > 0.0005) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  if (fine && !reduce) {
    screen.addEventListener('pointermove', e => {
      tx = e.clientX / (screen.clientWidth || 1);
      ty = e.clientY / (screen.clientHeight || 1);
      if (!active) { active = true; screen.classList.add('lfx-on'); }
      kick();
    }, { passive: true });
    screen.addEventListener('pointerleave', () => {
      tx = 0.5; ty = 0.5; active = false;
      screen.classList.remove('lfx-on');
      kick();
    });
    // زر مغناطيسي
    if (btn) {
      btn.addEventListener('pointermove', e => {
        const r = btn.getBoundingClientRect();
        btn.style.setProperty('--lfx-bx', ((e.clientX - r.left - r.width / 2) * 0.12).toFixed(1) + 'px');
        btn.style.setProperty('--lfx-by', ((e.clientY - r.top - r.height / 2) * 0.25).toFixed(1) + 'px');
      });
      btn.addEventListener('pointerleave', () => { btn.style.setProperty('--lfx-bx', '0px'); btn.style.setProperty('--lfx-by', '0px'); });
    }
  }

  // موجة عند الضغط
  if (btn && !reduce) {
    btn.addEventListener('pointerdown', e => {
      const r = btn.getBoundingClientRect();
      const s = document.createElement('span');
      s.className = 'lfx-ripple';
      s.style.left = (e.clientX - r.left) + 'px';
      s.style.top = (e.clientY - r.top) + 'px';
      btn.appendChild(s);
      setTimeout(() => s.remove(), 650);
    });
  }

  /* ── دخول متتابع كلما ظهرت الشاشة ── */
  let wasVisible = false, submitting = false, busyTimer = 0;
  function playEnter() {
    if (reduce) return;
    screen.classList.remove('lfx-enter');
    void screen.offsetWidth;
    screen.classList.add('lfx-enter');
    setTimeout(() => screen.classList.remove('lfx-enter'), 1600);
  }
  function setBusy(on) {
    if (!form) return;
    form.classList.toggle('lfx-busy', on);
    clearTimeout(busyTimer);
    if (on) busyTimer = setTimeout(() => form.classList.remove('lfx-busy'), 20000);
  }
  function playSuccess() {
    if (reduce) return;
    const ov = document.createElement('div');
    ov.className = 'lfx-exit';
    ov.style.background = getComputedStyle(screen).background;
    ov.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><path d="M30 52 L45 66 L71 38"/></svg>';
    document.body.appendChild(ov);
    setTimeout(() => ov.remove(), 1500);
  }
  function onScreenChange() {
    const v = screen.style.display !== 'none';
    if (v && !wasVisible) { playEnter(); kick(); }
    if (!v && wasVisible && submitting) playSuccess();
    if (!v) { submitting = false; setBusy(false); screen.classList.remove('lfx-error'); }
    wasVisible = v;
  }
  new MutationObserver(onScreenChange).observe(screen, { attributes: true, attributeFilter: ['style'] });
  onScreenChange();

  /* ── خطأ: اهتزاز ── */
  if (errEl) {
    new MutationObserver(() => {
      const shown = errEl.style.display !== 'none' && String(errEl.textContent || '').trim();
      if (!shown) return;
      setBusy(false);
      submitting = false;
      screen.classList.add('lfx-error');
      if (card && !reduce) {
        card.classList.remove('lfx-shake');
        void card.offsetWidth;
        card.classList.add('lfx-shake');
        setTimeout(() => card.classList.remove('lfx-shake'), 550);
      }
    }).observe(errEl, { attributes: true, attributeFilter: ['style'], childList: true, characterData: true, subtree: true });
  }
  if (form) {
    form.addEventListener('submit', () => { submitting = true; setBusy(true); screen.classList.remove('lfx-error'); }, true);
    form.addEventListener('input', () => screen.classList.remove('lfx-error'));
  }
})();
