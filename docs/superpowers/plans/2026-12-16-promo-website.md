# موقع الدعاية الموحّد — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** موقع عربي RTL من صفحة واحدة يعرض المستشفى ونَبْض (FTC) والـERP وTrova IPTV بمشاهد 3D وحركة وتفاعل، مع واتساب ونموذج تواصل.

**Architecture:** صفحة ثابتة بلا build داخل `website/`. المحتوى بيانات في `content.js` تُرسم أقسامه من `render.js`. كل مشهد 3D وحدة مستقلة بواجهة موحدة `createXScene(canvas, opts) -> SceneHandle` يديرها `engine.js` (جودة، إيقاف خارج الشاشة، fallback). الحركة كلها في `motion.js`.

**Tech Stack:** HTML/CSS/ES modules، Three.js 0.170.0، GSAP 3.12.5 + ScrollTrigger — كلها **منسوخة محلياً** في `website/vendor/` (لا CDN وقت التشغيل). خطوط Cairo وTajawal woff2 محلية. اختبارات: `node --test` + Playwright المثبت مسبقاً.

**Spec:** `docs/superpowers/specs/2026-12-16-promo-website-design.md`

## Global Constraints
- `<html lang="ar" dir="rtl">`؛ خصائص CSS منطقية (`margin-inline-start`…) لا left/right.
- الـERP يُكتب "نظام ERP" فقط — ممنوع اختراع اسم تجاري له.
- لا أرقام عملاء/مبيعات مخترعة؛ الأرقام = قدرات (عدد الوحدات، المنصات، اللغات…).
- بيانات التواصل والاسم فقط في `website/js/config.js`؛ اسم الشركة `brandName: "Trova org"` (يظهر في الـnav والهيرو والفوتر وعنوان الصفحة)؛ رقم الواتساب placeholder `201000000000` لحين يرسله المالك.
- لا تعديل على أي ملف خارج `website/` و`docs/superpowers/`.
- devicePixelRatio للرسم ≤ 2 ديسكتوب، ≤ 1.5 موبايل؛ المشاهد خارج الشاشة لا ترسم.
- `prefers-reduced-motion: reduce` ⇒ لا دوران/parallax/عدّادات متحركة، المحتوى ظاهر فوراً.
- لا WebGL ⇒ تدرج لوني ثابت مكان الـcanvas بلا أخطاء console.
- الأسماء اللاتينية داخل النص العربي ملفوفة بـ`<bdi>`.

## Review Focus
1. جهاز بلا WebGL: الصفحة كاملة ومقروءة بلا أخطاء → اختبار في Task 3.
2. reduced-motion: كل الأقسام والأرقام النهائية ظاهرة بدون سكرول → اختبار في Task 5.
3. موبايل 360px: لا scroll أفقي (`scrollWidth <= innerWidth`) → اختبار في Task 7.
4. لوحة المفاتيح: كل رابط/زر يصل بـTab وله focus ظاهر، والكروت المائلة قابلة للتفعيل بـEnter → اختبار في Task 5.
5. أول تحميل بلا إنترنت خارجي: لا طلب لأي نطاق غير localhost → اختبار في Task 1.

---

## File Structure
```
website/
  index.html            هيكل الصفحة: nav، hero، #products، 4 أقسام فارغة بـdata-product، #stats، #why، #contact، زر واتساب
  css/main.css          tokens، تخطيط، زجاجيات، ألوان المنتجات عبر [data-product]
  css/fonts.css         @font-face محلي
  js/config.js          export const CONFIG = { brandName, whatsapp, email, tagline }
  js/content.js         export const PRODUCTS = [...]; export const STATS = [...]; export const WHY = [...]
  js/render.js          export function renderAll(doc, {PRODUCTS, STATS, WHY, CONFIG}): void
  js/scenes/engine.js   export function detectQuality(win): 'high'|'low'|'none'; export function mountScene(canvas, factory, opts): SceneHandle
  js/scenes/hero.js     export function createHeroScene(canvas, opts): SceneHandle
  js/scenes/hospital.js / nabd.js / erp.js / iptv.js  نفس التوقيع createXScene
  js/motion.js          export function initMotion(doc, win, {reduced}): void
  js/contact.js         export function buildWhatsAppUrl(number, fields): string; export function initContact(doc, CONFIG): void
  js/main.js            يربط الكل
  assets/mockups/{hospital,nabd,erp,iptv}.svg
  assets/posters/       صور مولدة إن نجحت أداة التوليد (اختياري)
  vendor/three.module.min.js, vendor/gsap.min.js, vendor/ScrollTrigger.min.js
  fonts/*.woff2
  tests/helpers.mjs     export async function openPage(opts): {browser, page, errors, requests}  — يشغّل static server على منفذ حر
  tests/*.test.mjs
```
`SceneHandle = { start(): void, stop(): void, dispose(): void, isRunning(): boolean }`
`opts = { quality: 'high'|'low', reduced: boolean, palette: {primary, secondary} }`

---

### Task 1: الهيكل والمكتبات المحلية وأداة الاختبار

**Files:** Create `website/index.html`, `css/main.css`, `css/fonts.css`, `js/config.js`, `js/main.js`, `vendor/*`, `fonts/*`, `tests/helpers.mjs`, `tests/skeleton.test.mjs`

**Interfaces:** Produces `openPage({viewport?, reducedMotion?, args?}) -> {browser, page, errors: string[], requests: string[]}`; `CONFIG`.

- [ ] **Step 1:** اكتب `tests/skeleton.test.mjs`:
  - `lang === 'ar'` و`dir === 'rtl'`؛ `document.title` يحتوي `Trova org`؛ `.brand` في الـnav نصه `Trova org` داخل `bdi`.
  - وجود `#hero, #products, #stats, #why, #contact` و4 عناصر `section[data-product]` بالقيم `hospital, nabd, erp, iptv` بالترتيب.
  - `a.whatsapp-fab` href يبدأ بـ`https://wa.me/201000000000`.
  - `errors.length === 0`.
  - كل `requests` تبدأ بـ`http://127.0.0.1` (Review Focus 5).
- [ ] **Step 2:** `node --test website/tests/` → FAIL (لا ملفات).
- [ ] **Step 3:** helpers.mjs: `http.createServer` يخدم `website/` بـmime صحيح، Playwright `chromium.launch()`, يجمع `console.error` و`pageerror` في errors وكل `request.url()` في requests.
- [ ] **Step 4:** انسخ المكتبات: `npm pack three@0.170.0 gsap@3.12.5` في scratchpad، استخرج `build/three.module.min.js`, `dist/gsap.min.js`, `dist/ScrollTrigger.min.js`. الخطوط من `@fontsource/cairo` و`@fontsource/tajawal` (arabic subset، أوزان 400/700/900 للـCairo و400/500/700 للـTajawal).
- [ ] **Step 5:** index.html + main.css (tokens ليلية: خلفية `#05070f`، نص `#eef2ff`) + config.js. `three` عبر importmap يشير لـ`./vendor/three.module.min.js`.
- [ ] **Step 6:** `node --test website/tests/` → PASS.
- [ ] **Step 7:** Commit `website: skeleton, vendored libs, test harness`.

### Task 2: المحتوى ورسم الأقسام

**Files:** Create `js/content.js`, `js/render.js`, `tests/content.test.mjs`; Modify `js/main.js`

**Interfaces:** Consumes CONFIG. Produces `PRODUCTS[i] = {id, name, nameLatin?, tagline, color:{primary, secondary}, features: string[3..5], platforms: string[], mockup}`، `STATS[i] = {value:number, suffix, label}`، `renderAll(...)`.

- [ ] **Step 1:** اختبار وحدة (بدون متصفح) على content.js: 4 منتجات بالـids المحددة؛ كل `features.length` بين 3 و5؛ منتج `erp` اسمه `"نظام ERP"`؛ لا توجد كلمة "عميل" مع رقم في STATS (regex `/\d+.*عميل/` لا يطابق أي label).
- [ ] **Step 2:** اختبار متصفح: كل `section[data-product]` فيه `h2`, `ul.features > li` بعدد features، و`img.mockup`؛ أربع كروت `#products .product-card` كل منها `a[href="#<id>"]`؛ الأسماء اللاتينية داخل `bdi`.
- [ ] **Step 3:** FAIL → اكتب content.js بمحتوى مستخلص من الريبوهات (المستشفى: الوحدات + تطبيق أندرويد؛ نَبْض: مالية + بصمة/2FA + تقارير؛ ERP: ويب/موبايل/سطح مكتب، مخزون، محاسبة بفروع؛ IPTV: Android وAndroid TV). نصوص بلهجة عربية فصحى مبسطة جذابة (استخدم design:ux-copy لمراجعتها). STATS مثل: 4 منتجات، 3 منصات، +15 وحدة للمستشفى، 100% عربي.
- [ ] **Step 4:** render.js يملأ القوالب بـ`textContent` (لا innerHTML لنصوص المحتوى).
- [ ] **Step 5:** PASS → Commit `website: product content and section rendering`.

### Task 3: محرك المشاهد

**Files:** Create `js/scenes/engine.js`, `tests/engine.test.mjs`; Modify `js/main.js`, `css/main.css`

**Interfaces:** Produces `detectQuality(win)` و`mountScene(canvas, factory, opts) -> SceneHandle`.

- [ ] **Step 1:** اختبارات:
  - تشغيل بـ`args: ['--disable-webgl','--disable-3d-apis']` ⇒ `document.documentElement.classList.contains('no-webgl')`، كل canvas مخفي، و`errors.length === 0` (Review Focus 1).
  - viewport 390×844 ⇒ `window.__scenes.hero.quality === 'low'`.
  - بعد التمرير لـ`#contact` ⇒ `window.__scenes.hero.isRunning() === false`؛ بعد الرجوع لأعلى ⇒ `true`.
- [ ] **Step 2:** FAIL → نفذ: `detectQuality` = `'none'` لو `getContext('webgl2')||getContext('webgl')` فشل، `'low'` لو `matchMedia('(pointer:coarse)')` أو `innerWidth<768` أو `hardwareConcurrency<=4`، وإلا `'high'`. `mountScene` يستخدم IntersectionObserver (threshold 0) لـstart/stop، ويسجل في `window.__scenes[canvas.dataset.scene]`. resize عبر ResizeObserver مع حد pixelRatio.
- [ ] **Step 3:** PASS → Commit `website: scene engine with quality tiers and offscreen pause`.

### Task 4: المشاهد الخمسة

**Files:** Create `js/scenes/hero.js, hospital.js, nabd.js, erp.js, iptv.js`, `tests/scenes.test.mjs`

**Interfaces:** Consumes `mountScene`؛ كل factory: `(canvas, opts) => ({renderer-owned loop})` ترجع SceneHandle.

- [ ] **Step 1:** اختبار: لكل canvas (بعد scrollIntoView وانتظار 800ms) خذ screenshot للعنصر وتأكد أن أكثر من 5% من البكسلات تختلف عن لون الخلفية `#05070f` بفارق > 24 (استخدم `pngjs` من npm كـdevDependency في `website/package.json` الخاص بالاختبارات فقط).
- [ ] **Step 2:** FAIL → نفذ المشاهد حسب الـspec:
  - hero: 4 "عوالم" (كرات زجاجية MeshPhysicalMaterial transmission) بألوان المنتجات تدور حول نواة متوهجة + حقل نجوم Points (3000 high / 800 low)؛ الكاميرا تتبع الماوس أو `deviceorientation`.
  - hospital: قلب (ExtrudeGeometry من Shape قلب) زجاجي سماوي + صليب طبي + خط ECG (Line يتحدث كل frame).
  - nabd: قبعة تخرج (Box + Cylinder) كهرمانية + أعمدة صاعدة فيروزية تكبر بالتتابع.
  - erp: شبكة 5×5 مكعبات كحلية بحواف ذهبية تتجمع من التشتت + خطوط ضوء بينها.
  - iptv: شاشة منحنية (CylinderGeometry جزئي) بتدرج متحرك shader + زر تشغيل + أيقونات قنوات (Planes) تطير.
  - إضاءة: Ambient + 2 PointLight بألوان المنتج؛ `reduced` ⇒ frame ثابت واحد بلا دوران.
- [ ] **Step 3:** PASS، وخذ screenshots ديسكتوب للمراجعة البصرية (anthropic-skills:artifact-emulator أو Playwright deviceScaleFactor 1) وعدّل التكوين حتى يبدو احترافياً.
- [ ] **Step 4:** Commit `website: hero and four product 3D scenes`.

### Task 5: الحركة والتفاعل

**Files:** Create `js/motion.js`, `tests/motion.test.mjs`; Modify `js/main.js`, `css/main.css`

**Interfaces:** Produces `initMotion(doc, win, {reduced})`. العدّادات: عناصر `[data-count]` بالقيمة النهائية؛ الكروت `.product-card` tilt.

- [ ] **Step 1:** اختبارات:
  - عادي: بعد التمرير لـ`#stats` وانتظار 2500ms، كل `[data-count]` نصه = قيمته النهائية + suffix.
  - `reducedMotion: 'reduce'`: فوراً عند التحميل بلا تمرير، كل `[data-count]` بقيمته النهائية، وكل `.reveal` له `opacity === '1'` (Review Focus 2).
  - لوحة المفاتيح: الضغط على Tab بشكل متكرر يصل لكل `.product-card a`؛ و`:focus-visible` له outline غير `none`؛ والضغط على Enter على أول كارت يغيّر `location.hash` إلى `#hospital` (Review Focus 4).
- [ ] **Step 2:** FAIL → نفذ: GSAP ScrollTrigger reveal (`.reveal` من y:40/opacity:0)، عدّادات، tilt بـpointermove (±10°) مع لمعة متحركة، مؤشر مخصص (فقط `pointer:fine`)، nav يتغير عند التمرير، تقدّم تمرير أعلى الصفحة. reduced ⇒ لا يُسجَّل أي tween.
- [ ] **Step 3:** PASS → Commit `website: scroll reveals, counters, tilt cards, cursor`.

### Task 6: الـmockups والتواصل والصور الدعائية

**Files:** Create `assets/mockups/*.svg`, `js/contact.js`, `tests/contact.test.mjs`; optional `assets/posters/*`

**Interfaces:** Produces `buildWhatsAppUrl(number, {name, phone, product, message}) -> string`.

- [ ] **Step 1:** اختبار وحدة: `buildWhatsAppUrl('201000000000', {name:'أحمد', phone:'0100', product:'erp', message:'مرحبا'})` يبدأ بـ`https://wa.me/201000000000?text=` ويحتوي `encodeURIComponent('أحمد')` و`encodeURIComponent('نظام ERP')`؛ رقم يحتوي `+` أو مسافات يُنظَّف لأرقام فقط.
- [ ] **Step 2:** اختبار متصفح: إرسال النموذج بحقل اسم فاضي ⇒ لا تنقل ورسالة خطأ `[role=alert]` ظاهرة؛ بقيم صحيحة ⇒ `window.open` استُدعي بالرابط (stub عبر `page.addInitScript`).
- [ ] **Step 3:** FAIL → نفذ contact.js.
- [ ] **Step 4:** ارسم 4 mockups SVG (إطار لابتوب/موبايل/تلفزيون + واجهة تمثيلية عربية بألوان المنتج، بدون بيانات حقيقية).
- [ ] **Step 5:** جرّب توليد خلفيات/بوسترات عبر `mcp__Figma__generate_image` (load via ToolSearch). لو نجح: احفظ WebP ≤ 300KB لكل صورة في `assets/posters/` واستخدمها كخلفيات أقسام بشفافية؛ لو فشل: سجّل السبب في رسالة الـcommit واستخدم anthropic-skills:canvas-design لبوسترات PNG بديلة. اختبار Task 1 للطلبات الخارجية يظل PASS.
- [ ] **Step 6:** PASS → Commit `website: mockups, contact form, promo imagery`.

### Task 7: الاستجابة والجودة والنشر

**Files:** Modify `css/main.css` وما يلزم; Create `tests/responsive.test.mjs`, `website/README.md`

- [ ] **Step 1:** اختبار: لكل viewport من `[360x740, 768x1024, 1440x900]`: `document.documentElement.scrollWidth <= innerWidth` (Review Focus 3)، والـnav لا يغطي عنوان الهيرو (bounding boxes لا تتقاطع).
- [ ] **Step 2:** وزن الصفحة: مجموع bytes كل الطلبات عند التحميل الأول ≤ 3.5MB (اختبار يجمع `response.body().length`).
- [ ] **Step 3:** FAIL ما يفشل → صلّح.
- [ ] **Step 4:** مراجعة: screenshots موبايل وديسكتوب، ثم design:design-critique وdesign:accessibility-review (تباين ≥ 4.5:1 للنص) وصلّح النتائج المهمة.
- [ ] **Step 5:** README: كيف تفتح محلياً (`npx serve website`)، أين تغيّر config.js، كيف تشغّل الاختبارات، كيف تنشر على Vercel (static، root = `website`).
- [ ] **Step 6:** `node --test website/tests/` كله PASS → Commit `website: responsive polish, QA, README`، push للفرع.
- [ ] **Step 7:** انشر معاينة خاصة (claude-artifacts publish_files لمجلد website) وأعطِ الرابط. النشر على Vercel فقط بعد موافقة المالك.
