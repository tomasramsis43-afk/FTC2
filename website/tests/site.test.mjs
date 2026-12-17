import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './helpers.mjs';
import { buildWhatsAppUrl } from '../js/contact.js';

test('English is the default, LTR, with the five Trova products', async () => {
  const { page, errors, requests, close } = await openPage();
  try {
    assert.equal(await page.getAttribute('html', 'lang'), 'en');
    assert.equal(await page.getAttribute('html', 'dir'), 'ltr');
    assert.deepEqual(await page.$$eval('section[data-product]', (s) => s.map((x) => x.dataset.product)), ['hospital', 'nabd', 'erp', 'water', 'iptv']);
    assert.deepEqual(await page.$$eval('#cards h3', (h) => h.map((x) => x.textContent.trim())), ['Trova Hospital', 'Trova Training Center', 'Trova ERP', 'Trova Water', 'Trova IPTV']);
    assert.match(await page.getAttribute('.whatsapp-fab', 'href'), /^https:\/\/wa\.me\/201559287757\?text=/);
    assert.deepEqual(errors, []);
    assert.ok(requests.every((u) => u.startsWith('http://127.0.0.1') || u.startsWith('data:')), 'no external requests');
  } finally { await close(); }
});

test('hero: five product slides, in both languages', async () => {
  const { page, errors, close } = await openPage();
  try {
    assert.equal(await page.locator('#hero-slides .hs').count(), 5);
    assert.equal((await page.locator('#hero-slides .hs-h').first().textContent()).replace(/\s+/g, ' ').trim(), 'Run the whole company');
    assert.equal(await page.$eval('#hero', (e) => e.offsetHeight <= innerHeight + 2), true, 'the hero is one screen tall, not a scroll scene');
    await page.click('#lang');
    assert.ok((await page.textContent('.hs[data-i="1"] .hs-sub')).includes('الأقساط'));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('hero: slides change by themselves and the colour blends', async () => {
  const { page, errors, close } = await openPage();
  try {
    const colour = () => page.$eval('.hero-pin', (e) => e.style.getPropertyValue('--c1'));
    const first = await colour();
    await page.waitForTimeout(7600);                                  // the timer fires at 6.5s, the blend settles after
    assert.notEqual(await colour(), first);
    assert.equal(await page.$eval('.hs[data-i="1"]', (e) => getComputedStyle(e).visibility), 'visible');
    assert.equal(await page.$eval('.hs[data-i="0"]', (e) => getComputedStyle(e).visibility), 'hidden');
    assert.equal(await page.getAttribute('.seg:nth-child(2)', 'aria-current'), '');
    assert.equal(await page.$eval('.hs-obj', (e) => getComputedStyle(e).animationName), 'hsfloat', 'the object floats with a CSS animation');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('hero: the arrows move between products and wrap around', async () => {
  const { page, close } = await openPage();
  try {
    await page.click('.hs-next');
    await page.waitForTimeout(2200);
    assert.equal(await page.$eval('.hs[data-i="1"]', (e) => getComputedStyle(e).visibility), 'visible');
    await page.click('.hs-prev');
    await page.click('.hs-prev');
    await page.waitForTimeout(2200);
    assert.equal(await page.$eval('.hs[data-i="4"]', (e) => getComputedStyle(e).visibility), 'visible');
    assert.equal(await page.getAttribute('.seg:nth-child(5)', 'aria-current'), '');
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

test('every product has a full overview in both languages, and photos instead of 3D', async () => {
  const { page, errors, close } = await openPage({ args: ['--disable-webgl', '--disable-3d-apis'] });
  try {
    assert.equal(await page.locator('canvas').count(), 0);
    assert.equal(await page.locator('.overview').count(), 5);
    assert.equal(await page.locator('.stage .frame img').count(), 5);
    const en = await page.textContent('#water .overview');
    assert.ok(en.includes('Contracts & installments'));
    assert.ok(!(await page.textContent('#erp .overview')).includes('installments'), 'contracts belong to Trova Water, not Trova ERP');
    await page.click('#lang');
    const ar = await page.textContent('#water .overview');
    assert.ok(ar.includes('العقود والأقساط'));
    assert.ok(!(await page.textContent('body')).includes('undefined'));
    await page.click('#lang');
    assert.ok((await page.textContent('h1')).includes('Software that'));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('reduced motion: content and final numbers visible immediately', async () => {
  const { page, close } = await openPage({ reducedMotion: 'reduce' });
  try {
    await page.waitForTimeout(500);
    assert.deepEqual(await page.$$eval('[data-count]', (e) => e.map((x) => x.textContent)), ['5', '15+', '4', '24/7']);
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
    await page.waitForFunction(() => document.getElementById('reel-btn').getAttribute('aria-label') === 'Play video', null, { timeout: 3000 });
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

for (const [slug, id, name, item, itemAr] of [
  ['hospital', 'hospital', 'Trova Hospital', 'Blood bank', 'بنك الدم'],
  ['training', 'nabd', 'Trova Training Center', 'Search by ID', 'بحث بالرقم القومي'],
  ['erp', 'erp', 'Trova ERP', 'Commission rules', 'قواعد العمولات'],
  ['water', 'water', 'Trova Water', '5-stage and 7-stage filter models', 'موديلات فلاتر 5 مراحل و7 مراحل'],
  ['iptv', 'iptv', 'Trova IPTV', 'M3U playlists', 'قوائم M3U'],
]) {
  test(`product page /${slug}: full modules in both languages, form preselects the product`, async () => {
    const { page, errors, close } = await openPage({ path: slug });
    try {
      assert.equal(await page.getAttribute('body', 'data-product'), id);
      assert.ok((await page.textContent('h1')).includes(name));
      assert.ok((await page.textContent('#modules')).includes(item));
      assert.equal(await page.inputValue('#f-product'), id);
      assert.equal(await page.locator('.cards.others .product-card').count(), 4);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await page.click('#lang');
      assert.equal(await page.getAttribute('html', 'dir'), 'rtl');
      assert.ok((await page.textContent('#modules')).includes(itemAr));
      assert.ok(!(await page.textContent('body')).includes('undefined'));
      assert.deepEqual(errors, []);
    } finally { await close(); }
  });
}

test('home page links every product to its own page', async () => {
  const { page, close } = await openPage();
  try {
    const hrefs = await page.$$eval('#cards a', (as) => as.map((a) => a.getAttribute('href')));
    assert.deepEqual(hrefs, ['hospital', 'training', 'erp', 'water', 'iptv']);
  } finally { await close(); }
});

test('IPTV offers a free APK download on the home page and its own page', async () => {
  for (const path of ['/', '/iptv']) {
    const { page, close } = await openPage({ path: path.slice(1) });
    try {
      const href = await page.locator('a.dl[href$=".apk"]').first().getAttribute('href');
      assert.match(href, /trova-iptv\/releases\/latest\/download\/.+\.apk$/);
    } finally { await close(); }
  }
});

test('ERP offers a free-trial signup link on the home page and its own page', async () => {
  for (const path of ['/', '/erp']) {
    const { page, close } = await openPage({ path: path.slice(1) });
    try {
      const href = await page.locator('a.dl[href$="/signup"]').first().getAttribute('href');
      assert.match(href, /^https:\/\/.+\/signup$/);
    } finally { await close(); }
  }
});
