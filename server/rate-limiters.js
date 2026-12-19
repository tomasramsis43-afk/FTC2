const rateLimit = require('express-rate-limit');
const { createRateLimitStore } = require('./redis-rate-limit-store');

/* عند ضبط REDIS_URL تُشارَك عدّادات كل حاوية عبر Redis بين كل نسخ السيرفر
   (عبر store مخصّص يرتد تلقائياً للعدّاد المحلي لو تعطّل Redis). عند غيابه
   نُبقي السلوك الافتراضي (ذاكرة كل نسخة) كما هو. */
function makeLimiter(name, options) {
  const store = createRateLimitStore(name);
  return rateLimit(store ? { ...options, store } : options);
}

/* حماية من محاولات التخمين المتكررة (Brute-force) على المسارات التي لا تتطلب
   تسجيل دخول مسبق. نحدّد بالـ IP لأن هذين المسارين تحديداً هما هدف مباشر
   لأي محاولة تخمين آلية (كلمة مرور أو كود ترخيص). */
const authLimiter = makeLimiter('auth', {
  windowMs: 15 * 60 * 1000, // 15 دقيقة
  max: 20, // 20 محاولة كحد أقصى لكل IP خلال النافذة الزمنية
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'محاولات كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});
const licenseLimiter = makeLimiter('license', {
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'محاولات كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});

const storageLimiter = makeLimiter('storage', {
  windowMs: 60 * 1000, // نافذة دقيقة واحدة
  max: 120,            // 120 عملية حفظ كحد أقصى لكل IP في الدقيقة — يكفي دفعات "مسح + رفع استعادة" كاملة
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'طلبات حفظ كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});
// نقاط الذكاء الاصطناعي (قراءة فواتير OCR / تصنيف مصروفات) هي الوحيدة فى كل السيرفر التي تستدعي
// Anthropic API خارجياً بتكلفة فعلية لكل طلب — بدون حد لمعدل الطلبات، حساب مُخترَق أو مسيء يقدر
// يستهلك رصيد الـ API بسرعة (خصوصاً read-invoices اللي بتقبل حتى 30 ملف فى الطلب الواحد).
const aiLimiter = makeLimiter('ai', {
  windowMs: 15 * 60 * 1000,
  max: 20, // 20 طلب لكل IP خلال 15 دقيقة (كل طلب read-invoices قد يحتوي حتى 30 ملف بالفعل)
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'طلبات ذكاء اصطناعي كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});
// إرسال الإيميلات (فواتير/تقارير) يستهلك اتصال SMTP فعلي لكل طلب — حد معقول يكفي
// الاستخدام العادي (إرسال فاتورة بعد كل تسجيل، تقرير بين الحين والآخر) دون فتح الباب
// لحساب مخترَق يستخدم السيرفر لإرسال بريد جماعي (spam) عبر حساب SMTP الخاص بالمركز.
const emailLimiter = makeLimiter('email', {
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'طلبات إرسال إيميل كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});
// نقاط أركان (الجلب/التالي من منصة أركان) تشغّل متصفحاً مخفياً ثقيلاً (Playwright) بمهلة تصل
// إلى 90 ثانية لكل طلب — بدون حد لمعدلها، حساب مخترَق أو مسيء يقدر يستنزف موارد السيرفر
// (كل طلب يحجز اتصالاً وذاكرة لوقت طويل) ويكرّره كما يشاء. حدّ معتدل يكفي الاستخدام العادي.
const arkkanLimiter = makeLimiter('arkkan', {
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'طلبات أركان كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});

// polling حالة دخول الـ QR: الواجهة تسأل كل ~2 ثانية (≈30 طلب/دقيقة)، فلا يصح أن يشترك في
// authLimiter (20 طلب/15 دقيقة لكل IP) وإلا يُقفل تسجيل الدخول لكل من على نفس الشبكة.
// المفتاح = معرّف الجلسة العشوائي نفسه (بلا IP، فلا مشاكل NAT/IPv6).
const qrStatusLimiter = makeLimiter('qr-status', {
  windowMs: 60 * 1000,
  max: 45,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => 'qr:' + String(req.params.id || '').slice(0, 64),
  validate: { keyGeneratorIpFallback: false },
  message: { status: 'expired' },
});

// بروكسي شيتات جوجل (/gsheet-csv) وإشعار الاعتماد: كل طلب يفتح اتصالاً خارجياً من السيرفر.
// حدّ واسع يكفي التحديث الدوري للشيتات، ويمنع استخدام السيرفر كأداة جلب بلا حدود.
const gsheetLimiter = makeLimiter('gsheet', {
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'طلبات شيت جوجل كثيرة جداً، يرجى الانتظار قليلاً قبل إعادة المحاولة' },
});

module.exports = { qrStatusLimiter, authLimiter, licenseLimiter, storageLimiter, aiLimiter, emailLimiter, arkkanLimiter, gsheetLimiter };
