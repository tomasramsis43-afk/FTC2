const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const otplib = require('otplib');
const crypto = require('crypto');
const userRepo = require('./repo/user.repo');
const ephemeralRepo = require('./repo/ephemeral.repo');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('❌ متغيّر البيئة JWT_SECRET غير موجود. راجع ملف .env.example');
  process.exit(1);
}
// دعم تدوير (rotation) آمن للمفتاح: أثناء التدوير فقط، اضبط JWT_SECRET على القيمة الجديدة
// و JWT_SECRET_PREVIOUS على القيمة القديمة معاً. كل توكن جديد يُوقَّع بالمفتاح الجديد فوراً،
// بينما التوكنات القديمة (حتى 7 أيام افتراضياً، أو JWT_EXPIRES_IN إن ضُبط) تظل تعمل عبر المحاولة بالمفتاح
// القديم كخط رجعة، فلا يُسجَّل خروج أي مستخدم بالقوة أثناء التدوير. بعد انقضاء مدة الصلاحية على
// التدوير، احذف JWT_SECRET_PREVIOUS نهائياً من متغيرات البيئة.
const JWT_SECRET_PREVIOUS = process.env.JWT_SECRET_PREVIOUS || '';
function verifyAnyJwtSecret(token) {
  try {
    return jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch (e) {
    if (JWT_SECRET_PREVIOUS) return jwt.verify(token, JWT_SECRET_PREVIOUS, { algorithms: ['HS256'] });
    throw e;
  }
}

/* ---------------- حساب الطوارئ (Break-glass account) ----------------
   حساب دخول ثابت مخزّن بالكامل في متغيرات البيئة (اسم المستخدم + hash كلمة
   المرور)، مستقل تماماً عن جدول server_users وعن قاعدة البيانات بشكل عام.
   الغرض منه: ضمان إمكانية الدخول للنظام حتى لو تغيّرت قاعدة البيانات بالكامل،
   أو أُفرغت، أو حصل خطأ في جدول المستخدمين. إن لم تُضبط القيمتان في البيئة،
   يبقى هذا الحساب معطّلاً تلقائياً بدون أي تأثير على باقي النظام. */
const EMERGENCY_ADMIN_USERNAME = process.env.EMERGENCY_ADMIN_USERNAME || '';
const EMERGENCY_ADMIN_PASSWORD_HASH = process.env.EMERGENCY_ADMIN_PASSWORD_HASH || '';
// إبطال كل جلسات الطوارئ فوراً دون تعطيل الحساب: غيّر EMERGENCY_TOKEN_VERSION (أي قيمة جديدة)
// وأعد تشغيل السيرفر. كل توكن طوارئ يحمل النسخة التي صدر بها ويُرفض إن لم تطابق الحالية.
const EMERGENCY_TOKEN_VERSION = String(process.env.EMERGENCY_TOKEN_VERSION || '0');

async function verifyEmergencyAdmin(username, password) {
  if (!EMERGENCY_ADMIN_USERNAME || !EMERGENCY_ADMIN_PASSWORD_HASH) return false;
  // مقارنة ثابتة الزمن لتجنب timing attack
  try {
    if (username.length !== EMERGENCY_ADMIN_USERNAME.length) return false;
    if (!crypto.timingSafeEqual(Buffer.from(username), Buffer.from(EMERGENCY_ADMIN_USERNAME))) return false;
  } catch { return false; }
  try {
    return await bcrypt.compare(password, EMERGENCY_ADMIN_PASSWORD_HASH);
  } catch (e) {
    return false;
  }
}

function signEmergencyToken(username) {
  // صلاحية قصيرة (8 ساعات) لتقليل نافذة الخطر لو تسرّب التوكن.
  // لإبطال كل توكنات الطوارئ فوراً: غيّر EMERGENCY_TOKEN_VERSION (أو امسح EMERGENCY_ADMIN_USERNAME)
  // وأعد تشغيل السيرفر — requireAuth يرفض أي توكن طوارئ لا يطابق هذين المتغيّرين.
  return jwt.sign(
    { sub: 'emergency-admin', username, role: 'admin', emergency: true, etv: EMERGENCY_TOKEN_VERSION },
    JWT_SECRET,
    { expiresIn: '8h' }
  );
}

function signToken(user) {
  return jwt.sign(
    // أضفنا role داخل التوكن نفسه، حتى تصل صلاحية المستخدم (admin/staff) إلى الواجهة
    // فوراً بعد الدخول. tv (token_version) تُستخدم في requireAuth أدناه للتحقق من
    // أن هذا التوكن لم يُبطَل بعد (تسجيل خروج، تغيير كلمة مرور، تغيير صلاحية، حذف الحساب).
    // إصلاح أمني: قُلّلت الصلاحية من 30 يوماً إلى 7 أيام لتقليل نافذة الخطر بعد التسريب.
    { sub: user.id, username: user.username, role: user.role || 'staff', tv: user.token_version || 0 },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// المنطق الفعلي للتحقق من توكن ومعرفة هوية صاحبه — مستخرج بمعزل عن requireAuth حتى يُعاد
// استخدامه من أي مكان آخر لا يمر عبر ترويسة Authorization العادية (مثال: اتصال SSE فى
// sse-stream، حيث EventSource فى المتصفح لا يدعم إرسال ترويسات مخصّصة إطلاقاً، فيصل التوكن
// عبر query string بدلاً من ذلك). يرمي استثناءً برسالة مناسبة عند أي رفض؛ لا يكتب على res.
async function resolveUserFromToken(token) {
  if (!token) { const e = new Error('لم يتم تسجيل الدخول'); e.status = 401; throw e; }
  let payload;
  try {
    payload = verifyAnyJwtSecret(token);
  } catch (e) {
    const err = new Error('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً'); err.status = 401; throw err;
  }
  // توكن حساب الطوارئ: لا يمر على قاعدة البيانات إطلاقاً، فيستمر في العمل حتى لو
  // كانت قاعدة البيانات غير متاحة أو تم استبدالها بالكامل. نتحقق فقط أن متغيرات
  // البيئة لا تزال تطابق نفس اسم المستخدم المذكور في التوكن (تُبطَل الجلسات القديمة
  // تلقائياً لو غُيّر EMERGENCY_ADMIN_USERNAME لاحقاً).
  if (payload.emergency && payload.sub === 'emergency-admin') {
    if (!EMERGENCY_ADMIN_USERNAME || payload.username !== EMERGENCY_ADMIN_USERNAME
        || String(payload.etv || '0') !== EMERGENCY_TOKEN_VERSION) {
      const err = new Error('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً'); err.status = 401; throw err;
    }
    return { sub: 'emergency-admin', username: payload.username, role: 'admin' };
  }
  const dbUser = await userRepo.getUserAuth(payload.sub);
  // dbUser غير موجود = تم حذف الحساب. token_version مختلف = تم تسجيل خروج/تغيير كلمة
  // مرور أو صلاحية بعد إصدار هذا التوكن. في الحالتين نرفض التوكن فوراً بدل انتظار انتهائه.
  if (!dbUser || (payload.tv || 0) !== dbUser.token_version) {
    const err = new Error('انتهت صلاحية الجلسة، يرجى تسجيل الدخول مجدداً'); err.status = 401; throw err;
  }
  // الحساب معطّل من طرف المدير: نقطع الجلسة فوراً حتى لو كان التوكن لا يزال صالحاً،
  // بدل انتظار انتهاء صلاحيته.
  if (dbUser.is_active === false) {
    const err = new Error('هذا الحساب معطّل حالياً، تواصل مع المدير'); err.status = 401; throw err;
  }
  // نأخذ role من القاعدة الآن وليس من داخل التوكن القديم، حتى يُطبَّق أي تغيير
  // صلاحية فوراً على أي جلسة مفتوحة لنفس المستخدم دون انتظار تسجيل دخول جديد.
  return { sub: payload.sub, username: payload.username, role: dbUser.role };
}

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  try {
    req.user = await resolveUserFromToken(token);
    next();
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.error(e);
    return res.status(500).json({ error: 'تعذّر التحقق من الجلسة' });
  }
}

/* حارس إضافي اختياري: يُستخدم بعد requireAuth على أي مسار تريد قصره على المدراء فقط
   (مثال: app.delete('/api/storage/:key', requireAuth, requireRole('admin'), ...)).
   بهذا يصبح تقييد الصلاحيات فعلياً على مستوى الخادم، وليس مجرد إخفاء أزرار في الواجهة. */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'ليست لديك صلاحية كافية لتنفيذ هذا الإجراء' });
    }
    next();
  };
}

async function hashPassword(plain) {
  return bcrypt.hash(plain, 12);
}
async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

/* ---------------- المصادقة الثنائية (TOTP) ---------------- */
// otplib v13 يستخدم دوال مستقلة بمعاملات-كائن بدل كائن authenticator القديم (v12).
// epochTolerance:1 = تسامح خطوة واحدة (٣٠ ثانية) قبل/بعد — تعويض فروق ساعة بسيطة بين
// جهاز المستخدم والسيرفر، نفس الإعداد الافتراضي الشائع فى تطبيقات المصادقة.
function generateTotpSecret() {
  return otplib.generateSecret(); // base32
}
function totpOtpauthUrl(secret, username) {
  return otplib.generateURI({ issuer: 'FTC2', label: username, secret });
}
function verifyTotpToken(token, secret) {
  try {
    const cleaned = String(token || '').replace(/\s/g, '');
    if (!cleaned) return false;
    return !!otplib.verifySync({ secret, token: cleaned, epochTolerance: 1 }).valid;
  } catch (e) { return false; }
}
// أكواد احتياطية أحادية الاستخدام (10 أكواد، 12 حرف base62 لكل كود ~71bit entropy) — لحالة فقدان جهاز المصادقة.
// تُخزَّن كـ bcrypt hash فقط، وتُستهلك (تُحذف) فور استخدام أي كود منها مرة واحدة.
function generateBackupCodes(count = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بدون 0/O/1/I لتجنب الالتباس
  const codes = [];
  for (let i = 0; i < count; i++) {
    let code = '';
    const bytes = crypto.randomBytes(12);
    for (let j = 0; j < 12; j++) code += chars[bytes[j] % chars.length];
    // تنسيق XXXX-XXXX-XXXX لسهولة القراءة والنسخ
    codes.push(code.slice(0,4) + '-' + code.slice(4,8) + '-' + code.slice(8,12));
  }
  return codes;
}
async function hashBackupCodes(codes) {
  const hashed = [];
  for (const c of codes) hashed.push({ hash: await bcrypt.hash(c, 10), usedAt: null });
  return hashed;
}
async function consumeBackupCode(storedJson, code) {
  let list;
  try { list = JSON.parse(storedJson || '[]'); } catch (e) { list = []; }
  for (let i = 0; i < list.length; i++) {
    if (list[i].usedAt) continue;
    if (await bcrypt.compare(String(code || ''), list[i].hash)) {
      list.splice(i, 1); // استهلاك فوري: حذف الكود المستخدم نهائياً بدل مجرد وضع علامة عليه
      return { ok: true, remaining: JSON.stringify(list) };
    }
  }
  return { ok: false, remaining: storedJson };
}

/* ---------------- تحقق موحّد من العامل الثاني لمسارات الدخول البديلة ----------------
   نفس دلالات مسار /api/auth/login تماماً (كود TOTP مباشر أو كود احتياطي باستهلاك ذري
   ضد TOCTOU عبر SELECT ... FOR UPDATE) — لكن دون تعديل المسار الرئيسي المُجرَّب.
   النتيجة:
   - { needed: true }            الحساب مفعّل عنده TOTP ولم يُرسَل أي كود → الواجهة تعرض حقل الإدخال
   - { ok: true }                تحقق ناجح → يُصدَر التوكن في المستدعي
   - { ok: false }               كود خاطئ/منتهٍ → يُرفض الدخول */
async function verifySecondFactor(user, body) {
  const { totpCode, backupCode } = body || {};
  if (!totpCode && !backupCode) return { needed: true };
  let verified = false;
  // نجرّب TOTP أولاً؛ ولو فشل (أو كان الإدخال أصلاً كوداً احتياطياً من 8 أرقام) نجرب
  // الاستهلاك الذري للأكواد الاحتياطية — فيقبل الحوار الواحد نوعَي الأكواد كما في تطبيقات المصادقة.
  if (totpCode) {
    verified = verifyTotpToken(totpCode, user.totp_secret);
    // منع إعادة استخدام نفس كود TOTP (replay) خلال نافذة صلاحيته: الكود المقبول مرة يُرفض بعدها.
    if (verified) {
      // منع إعادة استخدام نفس كود TOTP (replay) خلال نافذة صلاحيته. كان Map في ذاكرة
      // نسخة واحدة، فإعادة إرسال الكود نفسه لنسخة أخرى تمرّ؛ الآن إدراج ذرّي مشترك
      // (INSERT ... ON CONFLICT WHERE expires_at <= now()) في ephemeral_store.
      // أي خطأ في قاعدة البيانات يرفض الكود (fail-closed) بدل السماح بإعادة استخدامه.
      const codeHash = crypto.createHash('sha256').update(String(totpCode).replace(/\s/g, '')).digest('hex');
      try {
        const fresh = await ephemeralRepo.putIfAbsent(`totp-used:${user.id}:${codeHash}`, true, 120 * 1000);
        if (!fresh) verified = false;
      } catch (e) {
        console.error('تعذّر تسجيل كود TOTP المستخدم (سيُرفض الكود احترازياً):', e && e.message ? e.message : e);
        verified = false;
      }
    }
  }
  if (!verified && backupCode) {
    try {
      const result = await userRepo.consumeBackupCodeAtomic(user.id, (storedJson) => consumeBackupCode(storedJson, backupCode));
      verified = result.ok;
    } catch (e) {
      console.error(e);
      verified = false;
    }
  }
  return { ok: verified };
}

module.exports = {
  signToken, requireAuth, requireRole, resolveUserFromToken, hashPassword, verifyPassword, verifyEmergencyAdmin, signEmergencyToken,
  generateTotpSecret, totpOtpauthUrl, verifyTotpToken, generateBackupCodes, hashBackupCodes, consumeBackupCode,
  verifySecondFactor,
};
