import { PRODUCTS, UI } from './content.js';

export function buildWhatsAppUrl(number, { name = '', phone = '', product = '', message = '' } = {}, lang = 'en') {
  const digits = String(number).replace(/\D/g, '');
  const T = UI[lang];
  const pname = PRODUCTS.find((p) => p.id === product)?.[lang].name || product;
  const lines = [
    `${T.waIam} ${name.trim()}`,
    pname && `${T.waInterest} ${pname}`,
    phone.trim() && `${T.waPhone} ${phone.trim()}`,
    message.trim(),
  ].filter(Boolean);
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

const greeting = (CONFIG, lang) =>
  `https://wa.me/${String(CONFIG.whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(`${UI[lang].waHello} ${CONFIG.brandName}`)}`;

export function updateContactLinks(doc, CONFIG, lang) {
  doc.querySelectorAll('[data-bind-wa]').forEach((a) => {
    a.href = greeting(CONFIG, lang);
    if (a.hasAttribute('data-show-number')) a.textContent = '+' + String(CONFIG.whatsapp).replace(/\D/g, '');
  });
}

export function initContact(doc, win, CONFIG, getLang) {
  const form = doc.getElementById('contact-form');
  const err = doc.getElementById('f-err');
  const ready = doc.getElementById('f-ready');
  const sel = doc.getElementById('f-product');

  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-pick]');
    if (a) sel.value = a.dataset.pick;
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const lang = getLang();
    if (!f.name || !f.name.trim()) {
      err.textContent = UI[lang].fErr;
      err.hidden = false;
      doc.getElementById('f-name').focus();
      return;
    }
    err.hidden = true;
    const url = buildWhatsAppUrl(CONFIG.whatsapp, f, lang);
    ready.href = url;
    ready.hidden = false;
    try { win.open(url, '_blank'); } catch { /* blocked: the visible link still works */ }
  });
}
