import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './helpers.mjs';
import { buildWhatsAppUrl } from '../js/contact.js';

test('English is the default, LTR, with the four Trova products', async () => {
  const { page, errors, requests, close } = await openPage();
  try {
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
    assert.deepEqual(await page.$$eval('section[data-product]', (s) => s.map((x) => x.dataset.product)), ['hospital', 'nabd', 'erp', 'iptv']);
    assert.deepEqual(await page.$$eval('#cards h3', (h) => h.map((x) => x.textContent.trim())), ['Trova Hospital', 'Trova Training Center', 'Trova ERP', 'Trova IPTV']);
    assert.match(await page.getAttribute('.whatsapp-fab', 'href'), /^https:\/\/wa\.me\/201559287757\?text=/);
    assert.deepEqual(errors, []);
    assert.ok(requests.every((u) => u.startsWith('http://127.0.0.1') || u.startsWith('data:')), 'no external requests');
  } finally { await close(); }
});

test('language switch turns the page Arabic and RTL', async () => {
  const { page, errors, close } = await openPage();
  try {
    await page.click('#lang');
    assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
    assert.equal(await page.textContent('#products-h'), 'اختار العالم اللي يناسبك');
    assert.equal(await page.textContent('#lang'), 'EN');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('no WebGL: page still renders without errors', async () => {
  const { page, errors, close } = await openPage({ args: ['--disable-webgl', '--disable-3d-apis'] });
  try {
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('no-webgl')));
    assert.ok((await page.textContent('h1')).includes('Software that'));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('reduced motion: content and final numbers visible immediately', async () => {
  const { page, close } = await openPage({ reducedMotion: 'reduce' });
  try {
    await page.waitForTimeout(500);
    assert.deepEqual(await page.$$eval('[data-count]', (e) => e.map((x) => x.textContent)), ['4', '15+', '4', '100%']);
    assert.ok(await page.$$eval('.reveal', (e) => e.every((x) => getComputedStyle(x).opacity === '1')));
  } finally { await close(); }
});

for (const width of [360, 768, 1440]) {
  test(`no horizontal overflow at ${width}px`, async () => {
    const { page, close } = await openPage({ viewport: { width, height: 800 } });
    try {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await close(); }
  });
}

test('contact form: empty name shows an error, valid form builds a WhatsApp link', async () => {
  const { page, close } = await openPage();
  try {
    await page.click('#contact-form button[type=submit]');
    assert.equal(await page.isVisible('#f-err'), true);
    await page.fill('#f-name', 'Ahmed');
    await page.selectOption('#f-product', 'erp');
    await page.evaluate(() => { window.open = () => null; });
    await page.click('#contact-form button[type=submit]');
    const href = await page.getAttribute('#f-ready', 'href');
    assert.ok(href.includes(encodeURIComponent('Trova ERP')));
  } finally { await close(); }
});

test('buildWhatsAppUrl strips non-digits and encodes Arabic', () => {
  const url = buildWhatsAppUrl('+20 155 928 7757', { name: 'أحمد', product: 'hospital' }, 'ar');
  assert.ok(url.startsWith('https://wa.me/201559287757?text='));
  assert.ok(url.includes(encodeURIComponent('أحمد')));
});

test('showreel video plays when visible and the button pauses it', async () => {
  const { page, errors, close } = await openPage();
  try {
    await page.evaluate(() => document.getElementById('reel').scrollIntoView({ behavior: 'instant' }));
    await page.waitForFunction(() => !document.getElementById('reel-video').paused, null, { timeout: 5000 });
    await page.click('#reel-btn');
    assert.equal(await page.evaluate(() => document.getElementById('reel-video').paused), true);
    assert.equal(await page.getAttribute('#reel-btn', 'aria-label'), 'Play video');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('reduced motion: showreel does not autoplay', async () => {
  const { page, close } = await openPage({ reducedMotion: 'reduce' });
  try {
    await page.evaluate(() => document.getElementById('reel').scrollIntoView({ behavior: 'instant' }));
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(() => document.getElementById('reel-video').paused), true);
  } finally { await close(); }
});
