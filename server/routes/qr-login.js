// ============================================================
// الدخول بمسح الكود (QR) — زي واتساب ويب: جهاز غير مسجَّل دخول (عادة ديسكتوب) يولّد رمز QR
// يحتوي على رابط لنفس البرنامج بمعرّف جلسة مؤقت وعشوائي. يفتح المستخدم هذا الرابط بمسح الكود
// بكاميرا موبايله العادية (بدون أي ماسح داخل البرنامج نفسه)، وموبايله مسجَّل دخول بالفعل، فيوافق
// هناك على ربط الجهازين — فيدخل الجهاز الأول تلقائياً بنفس الحساب. كل جلسة QR صالحة لمرة واحدة
// فقط ولمدة 3 دقائق.
// الجلسات أصبحت في PostgreSQL (repo/qrLogin.repo.js) بدل Map داخل نسخة واحدة، فأي نسخة
// تستقبل create/status/info/approve/reject ترى نفس الحالة، والاستهلاك/الموافقة ذرّيان.
// ============================================================
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const authRepo = require('../repo/auth.repo');
const qrRepo = require('../repo/qrLogin.repo');
const { requireAuth, signToken } = require('../auth');
const { authLimiter, qrStatusLimiter } = require('../rate-limiters');

const QR_SESSION_TTL_MS = 3 * 60 * 1000;

router.post('/api/auth/qr-login/create', authLimiter, async (req, res) => {
  try {
    const id = crypto.randomBytes(24).toString('base64url');
    const expiresAt = Date.now() + QR_SESSION_TTL_MS;
    // نحفظ هوية الجهاز الطالب (IP + User-Agent) ليراها صاحب الحساب على شاشة الموافقة،
    // فلا يوافق على كود مسحه بالخطأ من صفحة/شخص آخر (هجوم "امسح الكود").
    const requesterIp = (req.ip || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    const requesterDevice = (req.headers['user-agent'] || '').toString().slice(0, 200);
    await qrRepo.createSession({ id, expiresAt: new Date(expiresAt), requesterIp, requesterDevice });
    res.json({ sessionId: id, expiresAt: new Date(expiresAt).toISOString() });
  } catch (e) {
    console.error('تعذّر إنشاء جلسة دخول بالكود:', e && e.message ? e.message : e);
    res.status(500).json({ error: 'تعذّر إنشاء جلسة الدخول' });
  }
});

router.get('/api/auth/qr-login/status/:id', qrStatusLimiter, async (req, res) => {
  try {
    // (١) قراءة الحالة أولاً: الـ polling المتكرر أثناء انتظار الموافقة (كل ~2 ثانية)
    // لا ينفّذ أي UPDATE، فلا كتابات ولا أقفال صفوف زائدة مع تعدد النسخ/المستخدمين.
    const session = await qrRepo.getById(req.params.id);
    if (!session || new Date(session.expires_at).getTime() <= Date.now() || session.consumed_at) {
      return res.json({ status: 'expired' });
    }
    if (session.status === 'pending') return res.json({ status: 'pending' });
    if (session.status === 'rejected') return res.json({ status: 'rejected' });
    if (session.status !== 'approved') return res.json({ status: 'expired' });

    // (٢) استهلاك ذرّي لجلسة معتمدة: أول poll فقط يأخذها، وأي poll تالٍ يجدها منتهية
    // (حتى لو تزامن طلبان على نسختين مختلفتين — UPDATE الشرطية في qrLogin.repo.js).
    const claimed = await qrRepo.claimApproved(req.params.id);
    if (!claimed) return res.json({ status: 'expired' });
    const user = await authRepo.findByUsername(claimed.username);
    if (!user || user.is_active === false) {
      return res.json({ status: 'expired' });
    }
    const token = signToken(user);
    return res.json({
      status: 'approved',
      token,
      username: user.username,
      role: user.role || 'staff',
      user: { username: user.username, displayName: user.display_name, role: user.role || 'staff' },
    });
  } catch (e) {
    console.error('تعذّر جلب حالة جلسة الدخول بالكود:', e && e.message ? e.message : e);
    res.status(500).json({ status: 'expired' });
  }
});

// معلومات الجهاز الطالب لعرضها في شاشة الموافقة (يتطلب تسجيل دخول الجهاز الموافق).
router.get('/api/auth/qr-login/info/:id', requireAuth, async (req, res) => {
  try {
    const session = await qrRepo.getPendingInfo(req.params.id);
    if (!session) {
      return res.status(404).json({ error: 'انتهت صلاحية الكود أو تم استخدامه بالفعل' });
    }
    res.json({
      ip: session.requester_ip || '',
      device: session.requester_device || '',
      createdAt: new Date(session.created_at).toISOString(),
    });
  } catch (e) {
    console.error('تعذّر جلب معلومات جلسة الدخول بالكود:', e && e.message ? e.message : e);
    res.status(500).json({ error: 'تعذّر إتمام العملية' });
  }
});

router.post('/api/auth/qr-login/approve/:id', requireAuth, async (req, res) => {
  try {
    const user = await authRepo.findByUsername(req.user.username);
    if (!user) return res.status(404).json({ error: 'الحساب غير موجود' });
    const role = user.role || 'staff';
    const ok = await qrRepo.approve(req.params.id, {
      username: user.username,
      role,
      user: { username: user.username, displayName: user.display_name, role },
    });
    if (!ok) {
      return res.status(404).json({ error: 'انتهت صلاحية الكود أو تم استخدامه بالفعل' });
    }

    const loginIp = (req.ip || req.socket.remoteAddress || '').toString().split(',')[0].trim();
    authRepo.resetFailedLogin(user.id)
      .catch(e => console.error('تعذّر تصفير عداد المحاولات الفاشلة:', e));
    authRepo.recordLogin({ username: user.username, role, ip: loginIp, device: 'دخول بمسح الكود (QR) — تمت الموافقة من جهاز آخر', success: true })
      .catch(e => console.error('تعذّر تسجيل عملية الدخول بالكود فى السجل:', e));

    res.json({ ok: true });
  } catch (e) {
    console.error('تعذّر الموافقة على طلب الدخول بالكود:', e);
    res.status(500).json({ error: 'تعذّر إتمام العملية' });
  }
});

router.post('/api/auth/qr-login/reject/:id', requireAuth, async (req, res) => {
  try {
    await qrRepo.reject(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    console.error('تعذّر رفض طلب الدخول بالكود:', e && e.message ? e.message : e);
    res.status(500).json({ error: 'تعذّر إتمام العملية' });
  }
});

module.exports = router;
