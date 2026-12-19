require('dotenv').config();
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const https = require('https'); // مطلوب لراوت /gsheet-csv (بروكسي جلب شيتات جوجل) — كان ناقصاً فيسبب ReferenceError عند كل محاولة جلب
const { pool, ensureSchema, tryWithLock } = require('./db');
const redis = require('./redis');
const recordsRepo = require('./repo/records.repo');
const authRepo = require('./repo/auth.repo');
const ephemeralRepo = require('./repo/ephemeral.repo');
const qrLoginRepo = require('./repo/qrLogin.repo');
const syncService = require('./services/sync');
const { centralErrorHandler } = require('./errors');
const { requireAuth } = require('./auth');
const { loadRolePermissionsCache, roleCanAccessView } = require('./permissions');
const { gsheetLimiter } = require('./rate-limiters');
const backupsRouter = require('./routes/backups');
const aiRouter = require('./routes/ai');
const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const webauthnRouter = require('./routes/webauthn');
const magicLinkRouter = require('./routes/magic-link');
const qrLoginRouter = require('./routes/qr-login');
const emailRouter = require('./routes/email');
const { router: permissionsRouter } = require('./permissions');
const { router: recordsRouter } = require('./routes/records');
const arkkanRouter = require('./routes/arkkan');
const { conflictLogger, routeContext, startEgressReport } = require('./metrics');

// مفاتيح أقفال PostgreSQL للمهام الدورية (ثوابت لا تتغيّر، ومختلفة عن أقفال schema/migrations/records)
const JOB_LOCKS = {
  startupSync: 7_310_931,
  integrity: 7_310_932,
  loginHistory: 7_310_933,
  magicLinks: 7_310_934,
  rejectedRecords: 7_310_935,
  ephemeral: 7_310_936,
};

const app = express();
// Render (وأغلب منصّات الاستضافة السحابية) تعمل خلف reverse proxy، فبدون هذا
// الإعداد يقرأ Express IP واحد للجميع (IP الـ proxy نفسه) بدل IP الزائر الحقيقي
// من X-Forwarded-For، مما يُبطل عمل rate limiting أدناه تماماً (كل الطلبات
// تُحسب كأنها من نفس المصدر). القيمة 1 تعني "ثق بأول proxy فقط" وهو ترتيب Render.
app.set('trust proxy', 1);
// رؤوس أمان HTTP أساسية (X-Content-Type-Options, X-Frame-Options, HSTS...).
// Content-Security-Policy: script-src صارم (بدون 'unsafe-inline' ولا 'unsafe-eval') — الواجهة
// لا تحتوي أي سكريبت مضمّن ولا معالجات on* مضمّنة (تُربط كلها عبر addEventListener)، وhelmet
// يضيف افتراضياً script-src-attr 'none' و form-action 'self'. 'unsafe-inline' موجودة في
// style-src فقط (أكثر من 1000 سمة style في app.html) — خطرها أقل بكثير لأنها لا تنفّذ كوداً.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:    ["'self'"],
      // cdnjs.cloudflare.com مطلوب للمكتبات الخارجية (xlsx, qrious, html2canvas, jspdf).
      scriptSrc:     ["'self'", "cdnjs.cloudflare.com"],
      styleSrc:      ["'self'", "'unsafe-inline'", "fonts.googleapis.com"],
      fontSrc:       ["'self'", "fonts.gstatic.com"],
      imgSrc:        ["'self'", "data:", "blob:"],
      // api.anthropic.com مطلوب لميزة قراءة الفواتير بالذكاء الاصطناعي.
      // fonts.googleapis.com و cdnjs.cloudflare.com مطلوبان لأن Service Worker
      // (sw.js) يعترض طلبات هذه الموارد ويعيد تنفيذ fetch() لها من داخله، وهذا
      // الـ fetch الداخلي يخضع لـ connect-src (وليس فقط style-src/script-src)،
      // فبدون إضافتهما هنا كانت هذه الموارد (الخطوط، xlsx، qrious، html2canvas،
      // jspdf) تفشل بصمت ويُعيد الـ Service Worker استجابة 503 بدلاً منها.
      connectSrc:    ["'self'", "https://api.anthropic.com", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
      workerSrc:     ["'self'"],
      frameAncestors:["'none'"],   // حماية من Clickjacking
      objectSrc:     ["'none'"],
      baseUri:       ["'self'"],
    },
  },
}));
// السماح فقط بالأصول المحدَّدة صراحة عبر متغيّر البيئة CORS_ORIGIN (قائمة مفصولة بفواصل).
// الفرونت-إند والـ API يُخدَّمان أصلاً من نفس الأصل (نفس الدومين)، فلا حاجة فعلية لفتح CORS
// للعالم كله؛ ده كان بيسمح لأي موقع تاني يكلّم الـ API مباشرة من متصفح أي زائر.
const allowedOrigins = (process.env.CORS_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors(allowedOrigins.length ? { origin: allowedOrigins } : { origin: false }));
// ضغط كل الاستجابات (gzip) — يقلّل حجم app.html (~1.8MB) أثناء النقل عبر الشبكة.
// نستثني مسارات البيانات المشفّرة (ENC2) لأن النص المشفّر عشوائي لا يضغط إطلاقاً —
// محاولة gzip عليه تهدر CPU السيرفر وتطيل الاستجابة. استجابات /api/records-versions و
// /api/storage-versions (أرقام صغيرة جداً) تظل مضغوطة كالمعتاد.
app.use(compression({
  filter: (req, res) => {
    const p = req.path;
    // اتصال البث اللحظي (SSE) يجب أن يبقى دائماً بلا ضغط: gzip يعمل على تجميع (buffering) البيانات
    // داخل zlib حتى تتوفر كمية كافية لإنتاج كتلة مضغوطة، فتتأخر كل الأحداث حتى تصل هذه الكمية أو
    // يُغلَق الاتصال — بينما اتصال SSE مصمم أصلاً ليبقى مفتوحاً لفترة طويلة يبعث كل حدث فور وقوعه.
    // ضغطه هو تحديداً ما كان يسبب ظهور الاتصال "معلّقاً"/متأخراً، وتنافساً غريباً بين اتصالات
    // مستخدمين مختلفين على نفس الموارد (تبديل الاتصال بينهم بدل بقاء الاثنين مفتوحين معاً).
    if (p === '/api/events/stream') return false;
    if (p === '/api/storage-versions' || p === '/api/records-versions') return true;
    if (p.startsWith('/api/storage')) return false;               // قيم مشفّرة كبيرة
    if (p.startsWith('/api/records/') && !p.endsWith('/versions') && !p.endsWith('/pending')) return false;
    if (p.startsWith('/api/client-records') && !p.endsWith('/version') && !p.endsWith('/ids')) return false;
    return true;
  }
}));
const bulkJsonParser = express.json({ limit: '10mb' });
app.use('/api/client-records/bulk-migrate', bulkJsonParser);
app.use('/api/records/:collection/bulk-migrate', bulkJsonParser);
// محوّلات JSON مخصّصة للمسارات التي تحتاج bodies أكبر (إرفاق PDF / قراءة فواتير بالذكاء
// الاصطناعي). لازم تكون مُركّبة قبل المحوّل العام أدناه، وإلا فالمحوّل العام سيحلّل الـ body
// أولاً ويضع req._body، فيتخطّى body-parser أي محوّل تالٍ بدل أن يرفضه — أي أن الحدود الخاصة
// بهذه المسارات (40MB للذكاء الاصطناعي / المرفق) كانت غير قابلة للوصول فعلياً.
app.use('/api/ai/read-invoices', express.json({ limit: '28mb' }));
app.use('/api/email/invoice', express.json({ limit: '12mb' }));
app.use('/api/email/report', express.json({ limit: '12mb' }));
app.use(express.json({ limit: '2mb' })); // إصلاح أمني/أداء: كان 25mb يسمح بهجوم OOM. ترتيب bulk والمخصّصين قبل العام حتى لا يحجبهم 2mb
app.use(routeContext()); // سياق المسار لقياس نقل بيانات قاعدة البيانات (dbegress)
startEgressReport();
app.use(conflictLogger()); // قياس 409 فقط (لوج + عدّاد) — لا يغيّر أي استجابة

/* حماية من محاولات التخمين المتكررة (Brute-force) على المسارات التي لا تتطلب
   تسجيل دخول مسبق. نحدّد بالـ IP لأن هذين المسارين تحديداً هما هدف مباشر
   لأي محاولة تخمين آلية (كلمة مرور أو كود ترخيص) — الحدود الفعلية الآن فى rate-limiters.js */

/* ---------------- المصادقة الثنائية (TOTP) — أدمن فقط حالياً ---------------- */
app.use(authRouter);
app.use(webauthnRouter);
app.use(magicLinkRouter);
app.use(qrLoginRouter);
app.use(emailRouter);


/* ---------------- مخزن المفاتيح/القيم (يطابق واجهة window.storage) ---------------- */

app.use(permissionsRouter);

app.use(recordsRouter);


app.use(aiRouter);
app.use(backupsRouter);
app.use(healthRouter);

/* ---------------- بروكسي Google Sheets CSV (للعمل من المتصفح/السيرفر) ----------------
   الجلب المباشر من المتصفح إلى docs.google.com يُحجب بـ CORS، فنجلب server-to-server
   ونعيد النتيجة. نفس معايير الأمان (SSRF + allowlist) الموجودة في electron main.js. */
// الرابط الأول يجب أن يكون docs.google.com/spreadsheets/... (هذا كل ما تبنيه الواجهة — راجع toCsvUrl
// في gsheet-workflow.js). جوجل يعيد توجيه التصدير إلى خوادم *.googleusercontent.com، فهي وحدها
// المسموحة بعد إعادة التوجيه. أُزيل السماح العام بـ *.google.com (كان يشمل نطاقات محتوى المستخدمين
// مثل sites.google.com) وصار نوع المحتوى المُعاد ثابتاً CSV حتى لا يُخدَم أي HTML من أصل البرنامج.
const GSHEET_MAX_BYTES = 20 * 1024 * 1024;
function isGsheetStartUrl(u) {
  return u.protocol === 'https:' && u.hostname.toLowerCase() === 'docs.google.com' && /^\/spreadsheets\//.test(u.pathname);
}
function isGsheetRedirectHost(u) {
  const h = u.hostname.toLowerCase();
  return u.protocol === 'https:' && (h === 'docs.google.com' || h.endsWith('.googleusercontent.com'));
}
app.get('/gsheet-csv', requireAuth, gsheetLimiter, (req, res) => {
  let start;
  try { start = new URL(String(req.query.url || '')); } catch (e) { start = null; }
  if (!start || !isGsheetStartUrl(start)) {
    return res.status(400).json({ error: 'رابط غير صالح — يجب أن يكون رابط Google Docs Spreadsheet (https://docs.google.com/spreadsheets/...)' });
  }
  let hops = 0;
  let done = false;
  function fail(status, msg) {
    if (done) return;
    done = true;
    if (!res.headersSent) res.status(status).json({ error: msg });
    else res.end();
  }
  function fetchCsv(target) {
    const req2 = https.get(target, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 25000 }, remoteRes => {
      const status = remoteRes.statusCode || 0;
      if (status >= 300 && status < 400 && remoteRes.headers.location) {
        remoteRes.resume(); // تفريغ جسم الرد حتى يُحرَّر الاتصال
        if (++hops > 5) return fail(502, 'إعادة توجيه كثيرة جداً من جوجل');
        let next;
        try { next = new URL(remoteRes.headers.location, target); } catch (e) { return fail(400, 'رابط redirect غير صالح'); }
        if (!isGsheetRedirectHost(next)) {
          return fail(403, 'اعادة توجيه لنطاق غير مسموح — تأكد أن الشيت منشور أو مشارك "لأي شخص لديه الرابط"');
        }
        return fetchCsv(next);
      }
      if (status < 200 || status >= 300) {
        remoteRes.resume();
        return fail(502, 'جوجل رد بالحالة ' + status + ' — تأكد من صلاحية مشاركة الشيت');
      }
      done = true;
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'attachment; filename="sheet.csv"',
        'Cache-Control': 'no-store',
      });
      let total = 0;
      remoteRes.on('data', chunk => {
        total += chunk.length;
        if (total > GSHEET_MAX_BYTES) { remoteRes.destroy(); res.destroy(); return; }
        res.write(chunk);
      });
      remoteRes.on('end', () => res.end());
      remoteRes.on('error', () => res.destroy());
    });
    req2.on('error', err => fail(502, 'تعذّر جلب شيت جوجل: ' + err.message));
    req2.on('timeout', function () { this.destroy(new Error('timeout')); });
  }
  fetchCsv(start);
});

/* ===================== إشعار اعتماد شيت جوجل (Apps Script Web App) =====================
   عند اعتماد عميل مستورد من شيت جوجل، نبعت إشعار لسكربت Apps Script منشور على الشيت
   نفسه عشان يكتب "معتمد" في عمود الحالة بجانب صف العميل. الرابط والـ secret يفضلوا هنا
   فقط على السيرفر (env vars لو موجودة، وإلا القيم الافتراضية اللي جهزها المستخدم) —
   الواجهة الأمامية بتنادي /gsheet-approve-notify بس، من غير ما تعرف السر أو الرابط. */
const GSHEET_APPROVE_WEBHOOK_URL = process.env.GSHEET_APPROVE_WEBHOOK_URL || '';
const GSHEET_APPROVE_SECRET = process.env.GSHEET_APPROVE_SECRET || '';

// المسموح لإشعار Apps Script: script.google.com ثم إعادة توجيهه المعتادة لـ script.googleusercontent.com.
function isAppsScriptHost(u) {
  const h = u.hostname.toLowerCase();
  return u.protocol === 'https:' && (h === 'script.google.com' || h === 'script.googleusercontent.com');
}
app.post('/gsheet-approve-notify', requireAuth, gsheetLimiter, (req, res, next) => {
  // اعتماد العملاء يتم من شاشة العملاء — من لا يملك صلاحيتها لا يرسل إشعار اعتماد للشيت.
  if (!roleCanAccessView(req.user.role, 'clients')) return res.status(403).json({ ok: false, error: 'ليست لديك صلاحية كافية' });
  next();
}, (req, res) => {
  const clientId = String((req.body && req.body.clientId) || '').trim();
  const sheetName = String((req.body && req.body.sheetName) || '').trim();
  if (!clientId) return res.status(400).json({ ok: false, error: 'clientId مطلوب' });
  if (!GSHEET_APPROVE_WEBHOOK_URL || !GSHEET_APPROVE_SECRET) return res.status(400).json({ ok: false, error: 'إشعار اعتماد الشيت غير مُعدّ على الخادم (GSHEET_APPROVE_WEBHOOK_URL / GSHEET_APPROVE_SECRET)' });

  let target;
  try { target = new URL(GSHEET_APPROVE_WEBHOOK_URL); } catch (e) {
    return res.status(500).json({ ok: false, error: 'رابط Apps Script غير صالح' });
  }
  if (!isAppsScriptHost(target)) {
    return res.status(500).json({ ok: false, error: 'GSHEET_APPROVE_WEBHOOK_URL يجب أن يكون رابط https://script.google.com/...' });
  }
  const payload = JSON.stringify({ secret: GSHEET_APPROVE_SECRET, clientId, sheetName, statusText: 'معتمد' });

  function callScript(url, hops) {
    let u; try { u = new URL(url); } catch (e) { return res.status(500).json({ ok: false, error: 'رابط إعادة توجيه غير صالح' }); }
    // السر يُرسل في جسم الطلب، فلا نتبع أي إعادة توجيه خارج نطاقات Apps Script
    if (!isAppsScriptHost(u)) {
      if (!res.headersSent) res.status(502).json({ ok: false, error: 'إعادة توجيه لنطاق غير مسموح من Apps Script' });
      return;
    }
    const reqOut = https.request(u, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
      timeout: 15000
    }, remoteRes => {
      if (remoteRes.statusCode >= 300 && remoteRes.statusCode < 400 && remoteRes.headers.location && hops < 5) {
        remoteRes.resume();
        return callScript(new URL(remoteRes.headers.location, u).toString(), hops + 1);
      }
      const chunkBufs = [];
      remoteRes.on('data', c => chunkBufs.push(c));
      remoteRes.on('end', () => {
        // نجمع Buffer خام ونفكّه لنص UTF-8 مرة واحدة فى النهاية بدل تجميع نصي لكل حزمة على حدة
        // (نفس إصلاح fetchText/readJsonBody أعلاه — يمنع تقطيع محارف عربي متعددة البايت)
        const chunks = Buffer.concat(chunkBufs).toString('utf8');
        if (!res.headersSent) {
          res.writeHead(remoteRes.statusCode || 200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(chunks || JSON.stringify({ ok: remoteRes.statusCode < 400 }));
        }
      });
    });
    reqOut.on('error', err => {
      if (!res.headersSent) res.status(502).json({ ok: false, error: 'تعذّر الاتصال بسكربت جوجل: ' + err.message });
    });
    reqOut.on('timeout', function () { this.destroy(new Error('timeout')); });
    reqOut.write(payload);
    reqOut.end();
  }
  callScript(target.toString(), 0);
});

app.use(arkkanRouter);
// arkkanSyncRouter (جلب أركان عبر Playwright جوّه السيرفر) اتشال نهائياً —
// الجلب بقى بيتم عبر arkkan-agent.js محلياً على جهاز المستخدم (localhost:9955)
// عشان نمنع استهلاك RAM Chromium على استضافة Render.

app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.get('*', (req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'المسار غير موجود' });
  }
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.sendFile(path.join(__dirname, '..', 'frontend', 'app.html'));
});

// معالج أخطاء مركزي — شبكة أمان لأي خطأ يفلت من معالجات الـ routes (يُثبَّت بعد كل الـ routes)
app.use(centralErrorHandler);

const PORT = process.env.PORT || 3000;
ensureSchema()
  .then(async () => {
    // ترحيلات البنية: تُطبَّق بعد إنشاء/تحديث الجداول (ensureSchema) وقبل أي خدمة.
    // مبدأ المشروع: لا DDL تدميري عند الإقلاع — الترحيلات الآمنة فقط تُطبَّق تلقائياً،
    // أما الترحيلات التدميرية (حذف جداول ZATCA الباقيا) فمؤجَّلة حتى أمر صريح من
    // المشغّل:  node server/migrations/run.js --allow-destructive
    // (이는 تغيير سلوكي مقصود: كان DROP يجري بصمت في كل إقلاع، وهو ما يجعل إعادة
    // تشغيل السيرفر على قاعدة خاطئة عملية غير قابلة للتراجع).
    try {
      const { runMigrations } = require('./migrations');
      const res = await runMigrations({ allowDestructive: false });
      if (res.skipped.length) {
        console.log(`ℹ️  ${res.skipped.length} ترحيل تدميري مؤجَّل — لتطبيقه: node server/migrations/run.js --allow-destructive`);
      }
      if (res.failed.length) console.error('⚠️  بعض الترحيلات الآمنة فشلت (استمر التشغيل على البنية الحالية):', res.failed.map(f => f.id).join(', '));
    } catch (e) { console.error('⚠️  تعذّر تشغيل الترحيلات (استمر التشغيل على البنية الحالية):', e.message); }

    // Redis اختياري تماماً: عند ضبط REDIS_URL نبدأ الاتصال في الخلفية (لا يُعطّل الإقلاع
    // لو Redis متأخر/معطّل) لمشاركة عدّادات rate limiting وأحداث SSE وإبطال كاش الصلاحيات.
    redis.start();

    try {
      await loadRolePermissionsCache();
      console.log('✅ تم تحميل صلاحيات الأدوار (role_permissions)');
    } catch (e) { console.error('❌ تعذّر تحميل صلاحيات الأدوار — سيُعتمد وضع الحظر الاحترازي حتى إعادة المحاولة التالية:', e.message); }

    // تحديث دوري لكاش الصلاحيات (كل 60 ثانية): يضمن تقارب النسخ حتى لو تعطّل Redis
    // لحظة تعديل الصلاحيات، فيسري تغيير الصلاحيات على كل النسخ خلال دقيقة كحد أقصى.
    const permissionsRefreshTimer = setInterval(async () => {
      try { await loadRolePermissionsCache(); } catch (e) {
        console.error('⚠️ تعذّر تحديث كاش صلاحيات الأدوار دورياً:', e && e.message ? e.message : e);
      }
    }, 60 * 1000);
    permissionsRefreshTimer.unref();

    // فحص سلامة فهرس العملاء عند الإقلاع — **قراءة فقط** (بلا إعادة كتابة كاملة):
    // كان يعيد بناء clients_rows بالكامل عند كل إقلاع من الكتلة التراثية الجمودة
    // (O(N) كتابة + WAL عند كل إعادة تشغيل) مع DELETE لكل صف غير موجود فيها، وهو ما
    // كان يمسح فهرس كل العملاء المضافين بعد الترحيل. الآن: فحص بعدّاد + تصحيح
    // الصفوف اليتيمة فقط (آمنة لأنها غير موجودة في المصدر)، والتهيئة الأولية من
    // الكتلة التراثية تتم مرة واحدة فقط عند فراغ الفهرس. التفاصيل في services/sync.js.
    // قفل على مستوى PostgreSQL: عند إقلاع نسختين معاً يشغّل الفحص نسخة واحدة فقط.
    const startupSync = await tryWithLock(JOB_LOCKS.startupSync, async () => {
      await syncService.startupCheckAndSync();
    });
    if (!startupSync.acquired) {
      console.log('ℹ️ فحص سلامة فهرس العملاء يعمل بالفعل على نسخة أخرى — تخطّي هذه النسخة.');
    }

    // فحص دوري رخيص لسلامة فهرس العملاء (استعلام واحد) — يلتقط الصفوف اليتيمة فقط.
    // كل 6 ساعات: يكفي لأن اليتيم لا يظهر إلا بعد حذف عميل، والفحص التالي يلتقطه.
    async function runPeriodicIntegrityCheck() {
      try {
        await tryWithLock(JOB_LOCKS.integrity, () => syncService.periodicIntegrityCheck());
      } catch (e) {
        console.error('تعذّر فحص سلامة فهرس العملاء الدوري:', e && e.message ? e.message : e);
      }
    }
    runPeriodicIntegrityCheck();
    setInterval(runPeriodicIntegrityCheck, 6 * 60 * 60 * 1000);

    // تنظيف دوري لجدول login_history: نحتفظ بآخر 90 يوماً فقط حتى لا يكبر الجدول للأبد.
    async function cleanLoginHistory() {
      try {
        const out = await tryWithLock(JOB_LOCKS.loginHistory, () => authRepo.cleanLoginHistory());
        if (out.acquired && out.value > 0) console.log(`🧹 حُذف ${out.value} سجل قديم من login_history`);
      } catch (e) { console.error('تعذّر تنظيف login_history:', e && e.message ? e.message : e); }
    }
    cleanLoginHistory();
    setInterval(cleanLoginHistory, 24 * 60 * 60 * 1000); // كل 24 ساعة

    // تنظيف دوري لجدول magic_link_tokens: روابط الدخول المستهلكة أو المنتهية لا قيمة لها
    // بعد أسبوع — بدون هذا التنظيف كان الجدول ينمو للأبد (كل رابط مطلوب = صف دائم).
    async function cleanMagicLinkTokens() {
      try {
        const out = await tryWithLock(JOB_LOCKS.magicLinks, () => authRepo.cleanMagicLinkTokens());
        if (out.acquired && out.value > 0) console.log(`🧹 حُذف ${out.value} رابط دخول قديم من magic_link_tokens`);
      } catch (e) { console.error('تعذّر تنظيف magic_link_tokens:', e && e.message ? e.message : e); }
    }
    cleanMagicLinkTokens();
    setInterval(cleanMagicLinkTokens, 24 * 60 * 60 * 1000); // كل 24 ساعة

    // حذف نهائي تلقائي لسجلات العملاء المرفوضة من الأدمن بعد 15 يوماً من وقت الرفض (رفض تسلسلي
    // "لطيف": السجل يبقى ظاهراً لموظف الاستقبال صاحبه فقط خلال هذه المهلة — راجع تعليق
    // /api/client-records/:id/reject و clientRecordsVisibilitySql أعلاه فى نفس الملف).
    async function cleanRejectedClientRecords() {
      try {
        const out = await tryWithLock(JOB_LOCKS.rejectedRecords, () => recordsRepo.cleanRejectedClientRecords());
        if (out.acquired && out.value > 0) console.log(`🧹 حُذف ${out.value} سجل عميل مرفوض تجاوز مهلة الـ15 يوماً`);
      } catch (e) { console.error('تعذّر تنظيف سجلات العملاء المرفوضة:', e && e.message ? e.message : e); }
    }
    cleanRejectedClientRecords();
    setInterval(cleanRejectedClientRecords, 24 * 60 * 60 * 1000); // كل 24 ساعة

    // تنظيف الحالات المؤقتة المشتركة (تحديات WebAuthn/العامل الثاني/أكواد TOTP المستهلكة)
    // وجلسات QR المنتهية/المستهلكة — جدولان صغيران بفهرسة expires_at، والتنظيف كل 10 دقائق.
    async function cleanEphemeralState() {
      try {
        const out = await tryWithLock(JOB_LOCKS.ephemeral, async () => {
          const eph = await ephemeralRepo.cleanup();
          const qr = await qrLoginRepo.cleanup();
          return { eph, qr };
        });
        if (out.acquired && (out.value.eph > 0 || out.value.qr > 0)) {
          console.log(`🧹 حُذف ${out.value.eph} حالة مؤقتة و${out.value.qr} جلسة QR منتهية/مستهلكة`);
        }
      } catch (e) { console.error('تعذّر تنظيف الحالات المؤقتة:', e && e.message ? e.message : e); }
    }
    cleanEphemeralState();
    setInterval(cleanEphemeralState, 10 * 60 * 1000);

    const server = app.listen(PORT, () => console.log(`✅ الخادم يعمل على المنفذ ${PORT}`));

    // إغلاق سلس (Graceful shutdown): عند استقبال إشارة إيقاف من المنصة (SIGTERM يرسله Render
    // عند re-deploy/قيام، و SIGINT عند Ctrl+C محلياً) نتوقف عن قبول طلبات جديدة ونُنهي الطلبات
    // الجارية ثم نغلق pool قاعدة البيانات ونخرج — بدل أن يُقتل الخادم فوراً فتقطع استعلامات
    // قاعدة بيانات كانت قيد التنفيذ (كان يمكن أن يترك بيانات في حالة وسط/ناقصة).
    function shutdown(signal) {
      console.log(`⏳ استلام ${signal} — بدء الإغلاق السلس...`);
      server.close(async () => {
        try { await redis.close(); } catch (e) { console.error('تعذّر إغلاق اتصال Redis:', e && e.message ? e.message : e); }
        try { await pool.end(); } catch (e) { console.error('تعذّر إغلاق pool قاعدة البيانات:', e); }
        console.log('✅ أُغلقت الاتصالات بنجاح.');
        process.exit(0);
      });
      // شبكة أمان: لو علّقت طلبات جارية، نُجبر الخروج بعد 10 ثوانٍ (بدل البقاء معلّقاً للأبد).
      setTimeout(() => { console.error('⏰ مهلة الإغلاق انتهت — إيقاف إجباري.'); process.exit(1); }, 10000).unref();
    }
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // شبكة أمان أخيرة: أي خطأ يفلت خارج دورة الطلب/الاستجابة تماماً (centralErrorHandler
    // يغطي فقط ما يحدث داخل route handlers) — مثلاً throw متزامن داخل callback مؤقّت،
    // أو Promise مرفوض بدون .catch فى أي مكان بالكود. بدون هذا، Node يوقف العملية فوراً
    // (سلوكه الافتراضي) فيسقط السيرفر بالكامل بصمت، ولا يظهر إلا "توقف الخدمة" فى Render
    // من غير أي تفصيل فى نفس اللحظة. هنا نسجّل بوضوح أولاً، ثم نحاول إغلاقاً سلساً كالمعتاد
    // بدل الخروج المفاجئ — وبنفس مهلة الأمان (10 ثوانٍ إجبارية) لو تعلّق الإغلاق نفسه.
    process.on('uncaughtException', (err) => {
      console.error('🔴 uncaughtException — خطأ غير متوقع أوقف تدفق الكود الطبيعي:', err);
      shutdown('uncaughtException');
    });
    process.on('unhandledRejection', (reason) => {
      // نسجّل ونكمل: Promise مرفوض واحد لا يستحق إسقاط السيرفر بالكامل وقطع كل المستخدمين.
      console.error('🔴 unhandledRejection — Promise مرفوض بدون معالجة:', reason);
    });
  })
  .catch(e => {
    console.error('❌ تعذّر تجهيز قاعدة البيانات:', e);
    process.exit(1);
  });
