// ============================================================
// qrLogin.repo.js — جلسات الدخول بمسح الكود (QR) في PostgreSQL
// ------------------------------------------------------------
// كانت جلسة QR تخزَّن في Map داخل ذاكرة نسخة واحدة؛ فأي طلب create
// يصل لنسخة A ثم poll/approve يصل لنسخة B كان يفشل. الجدول هنا مصدر
// مشترك لكل النسخ، والانتقالات (pending → approved/rejected → consumed)
// ذرّية عبر UPDATE ... WHERE الشرط الحالي، فلا يمكن استهلاك جلسة مرتين
// ولا الموافقة على جلسة رُفضت/انتهت في نفس اللحظة.
// لا نخزّن توكن JWT في الجدول إطلاقاً: يُولَّد لحظة الاستهلاك من صف
// المستخدم الحالي (فيحمل أحدث token_version/role أيضاً).
// ============================================================
const { pool } = require('../db');

async function createSession({ id, expiresAt, requesterIp, requesterDevice }) {
  await pool.query(
    `INSERT INTO qr_login_sessions (id, status, requester_ip, requester_device, expires_at)
     VALUES ($1, 'pending', $2, $3, $4)`,
    [id, requesterIp || null, requesterDevice || null, expiresAt]
  );
}

async function getById(id) {
  const r = await pool.query(
    `SELECT id, status, username, role, user_json, requester_ip, requester_device,
            created_at, expires_at, consumed_at
     FROM qr_login_sessions WHERE id = $1`,
    [id]
  );
  return r.rows[0] || null;
}

// استهلاك ذرّي لجلسة معتمدة (مرة واحدة فقط): يرجع صف الجلسة إن نجح الاستهلاك
async function claimApproved(id) {
  const r = await pool.query(
    `UPDATE qr_login_sessions
     SET consumed_at = now()
     WHERE id = $1 AND status = 'approved' AND consumed_at IS NULL AND expires_at > now()
     RETURNING username, role, user_json`,
    [id]
  );
  return r.rows[0] || null;
}

// موافقة ذرّية: فقط جلسة pending ما زالت سارية ولم يسبق حسمها
async function approve(id, { username, role, user }) {
  const r = await pool.query(
    `UPDATE qr_login_sessions
     SET status = 'approved', username = $2, role = $3, user_json = $4::jsonb
     WHERE id = $1 AND status = 'pending' AND expires_at > now()
     RETURNING id`,
    [id, username, role, JSON.stringify(user || {})]
  );
  return r.rowCount > 0;
}

async function reject(id) {
  const r = await pool.query(
    `UPDATE qr_login_sessions
     SET status = 'rejected'
     WHERE id = $1 AND status = 'pending' AND expires_at > now()`,
    [id]
  );
  return r.rowCount > 0;
}

async function getPendingInfo(id) {
  const r = await pool.query(
    `SELECT requester_ip, requester_device, created_at
     FROM qr_login_sessions
     WHERE id = $1 AND status = 'pending' AND expires_at > now()`,
    [id]
  );
  return r.rows[0] || null;
}

// تنظيف الصفوف المنتهية/المستهلكة القديمة (أطول من ساعة بعد الانتهاء/الاستهلاك)
async function cleanup() {
  const r = await pool.query(
    `DELETE FROM qr_login_sessions
     WHERE expires_at < now() - INTERVAL '1 hour'
        OR (consumed_at IS NOT NULL AND consumed_at < now() - INTERVAL '1 hour')`
  );
  return r.rowCount;
}

module.exports = { createSession, getById, claimApproved, approve, reject, getPendingInfo, cleanup };
