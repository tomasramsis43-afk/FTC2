// ============================================================
// redis.js — اتصال Redis اختياري (يُفعَّل بضبط REDIS_URL فقط)
// ------------------------------------------------------------
// الهدف: تشغيل أكثر من نسخة من السيرفر بأمان دون تغيير سلوك النسخة
// الواحدة. عند ترك REDIS_URL فارغاً لا يُنشأ أي اتصال إطلاقاً، ويعمل
// السيرفر محلياً كما كان (rate limiting في الذاكرة، SSE داخل النسخة).
// عند ضبطه:
//   · عدّادات rate limiting تُشارَك بين كل النسخ (redis-rate-limit-store.js)
//   · أحداث SSE تنتشر بين النسخ عبر Pub/Sub (event-bus.js)
//   · تعديل صلاحيات الأدوار يُبطِل كاش بقية النسخ فوراً
// أي تعذّر في Redis لا يُسقط السيرفر: هناك ارتداد محلي تلقائي لكل ميزة.
// ============================================================
const { createClient } = require('redis');

const REDIS_URL = (process.env.REDIS_URL || '').trim();
const KEY_PREFIX = process.env.REDIS_KEY_PREFIX || 'ftc:';

let client = null;
let subscriber = null;
let started = false;
let closing = false;
let lastLogAt = 0;
// قنوات طُلِب الاشتراك فيها قبل جهوزية اتصال المشترك (تُنفَّذ عند 'ready')
const pendingSubscriptions = [];

function logThrottled(msg) {
  const now = Date.now();
  if (now - lastLogAt < 30000) return;
  lastLogAt = now;
  console.warn(msg);
}

function isConfigured() {
  return !!REDIS_URL;
}

function isReady() {
  return !!(client && client.isReady);
}

/** عميل الأوامر فقط إن كان جاهزاً فعلاً — وإلا null (ليستخدم المتصل الارتداد المحلي). */
function getClient() {
  return client && client.isReady ? client : null;
}

function getSubscriber() {
  return subscriber && subscriber.isReady ? subscriber : null;
}

function makeClient(name) {
  const c = createClient({
    url: REDIS_URL,
    // لا نكدّس الأوامر أثناء انقطاع الاتصال: الفشل السريع أفضل لتحويل
    // مسار rate limiting إلى العدّاد المحلي بدل تعليق الطلبات.
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => {
        if (closing) return false;
        return Math.min(retries * 250 + 100, 5000);
      },
    },
  });
  c.on('error', (e) => logThrottled(`⚠️ Redis (${name}): ${e && e.message ? e.message : e}`));
  c.on('ready', () => console.log(`✅ Redis (${name}) جاهز`));
  return c;
}

function flushPendingSubscriptions() {
  if (!subscriber || !subscriber.isReady) return;
  for (const sub of pendingSubscriptions) {
    if (sub.registered) continue;
    sub.registered = true;
    subscriber.subscribe(sub.channel, sub.listener).catch((e) => {
      sub.registered = false;
      logThrottled(`⚠️ تعذّر الاشتراك في قناة Redis (${sub.channel}): ${e && e.message ? e.message : e}`);
    });
  }
}

/** يبدأ الاتصال في الخلفية دون انتظار (لا يُعطّل إقلاع السيرفر لو Redis متأخر/معطّل). */
function start() {
  if (!REDIS_URL || started) return;
  started = true;
  closing = false;
  client = makeClient('commands');
  subscriber = makeClient('subscriber');
  subscriber.on('ready', flushPendingSubscriptions);
  client.connect().catch((e) => { if (!closing) logThrottled(`⚠️ تعذّر اتصال Redis (commands): ${e.message}`); });
  subscriber.connect().catch((e) => { if (!closing) logThrottled(`⚠️ تعذّر اتصال Redis (subscriber): ${e.message}`); });
}

/** الاشتراك في قناة Pub/Sub (يُسجَّل مرة واحدة ويُنفَّذ فور جهوزية المشترك). */
function subscribeChannel(channel, listener) {
  if (!REDIS_URL) return;
  start();
  const full = KEY_PREFIX + channel;
  const entry = { channel: full, listener, registered: false };
  pendingSubscriptions.push(entry);
  if (subscriber && subscriber.isReady) {
    entry.registered = true;
    subscriber.subscribe(full, listener).catch((e) => {
      entry.registered = false;
      logThrottled(`⚠️ تعذّر الاشتراك في قناة Redis (${full}): ${e && e.message ? e.message : e}`);
    });
  }
}

/** نشر رسالة JSON على قناة — يرجع false فوراً لو Redis غير جاهز (بلا انتظار). */
async function publish(channel, message) {
  const c = getClient();
  if (!c) return false;
  try {
    await c.publish(KEY_PREFIX + channel, JSON.stringify(message));
    return true;
  } catch (e) {
    logThrottled(`⚠️ تعذّر النشر على Redis (${channel}): ${e && e.message ? e.message : e}`);
    return false;
  }
}

async function close() {
  closing = true;
  const clients = [client, subscriber].filter(Boolean);
  await Promise.allSettled(clients.map(async (c) => {
    if (!c.isOpen) return;
    try { await c.quit(); } catch (e) {
      try { await c.disconnect(); } catch (e2) { /* مغلق أصلاً */ }
    }
  }));
  client = null;
  subscriber = null;
  started = false;
  pendingSubscriptions.length = 0;
}

module.exports = {
  isConfigured, isReady, getClient, getSubscriber,
  start, close, publish, subscribeChannel,
  KEY_PREFIX, REDIS_URL,
};
