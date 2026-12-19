// ============================================================
// event-bus.js — ناقل أحداث خفيف بين نسخ السيرفر عبر Redis Pub/Sub
// ------------------------------------------------------------
// عند ضبط REDIS_URL: كل نسخة تنشر الأحداث المحلية على قناة مشتركة،
// وكل النسخ (بما فيها الناشرة) تستقبلها — لكننا نتجاهل الرسائل التي
// أصلها نفس النسخة (origin = معرّف عشوائي يُولَّد لكل عملية) لأن
// الناشرة تخدم عملاءها محلياً بالفعل. بهذا لا يتكرر الحدث ولا يفوت.
// بدون Redis: publish لا يفعل شيئاً (يرجع false) والمستمعون المحليون
// لا يُستدعون إطلاقاً — سلوك النسخة الواحدة يبقى كما هو بالضبط.
// ============================================================
const crypto = require('crypto');
const redis = require('./redis');

const INSTANCE_ID = crypto.randomUUID();
const handlers = new Map(); // event -> Set<fn>
const subscribed = new Set();
const CHANNEL_PREFIX = 'event:';

function ensureSubscribed(event) {
  if (subscribed.has(event)) return;
  subscribed.add(event);
  redis.subscribeChannel(CHANNEL_PREFIX + event, (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || msg.origin === INSTANCE_ID) return;
    const set = handlers.get(event);
    if (!set) return;
    for (const fn of set) {
      try { fn(msg.data); } catch (e) {
        console.error(`⚠️ خطأ في مستمع الحدث ${event}:`, e && e.message ? e.message : e);
      }
    }
  });
}

/** يسجّل مستمعاً للأحداث الواردة من النسخ الأخرى فقط (لا الأحداث المحلية). */
function onRemote(event, handler) {
  if (!handlers.has(event)) handlers.set(event, new Set());
  handlers.get(event).add(handler);
  ensureSubscribed(event);
}

/** ينشر حدثاً لكل النسخ الأخرى (لا يخدم محلياً — الناشر يخدم عملاءه بنفسه). */
async function publish(event, data) {
  return redis.publish(CHANNEL_PREFIX + event, { origin: INSTANCE_ID, data });
}

module.exports = { onRemote, publish, INSTANCE_ID };
