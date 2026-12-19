// ============================================================
// redis-rate-limit-store.js — مخزن مشترك لعدّادات express-rate-limit
// ------------------------------------------------------------
// يُستخدم فقط عند ضبط REDIS_URL؛ عدّاد واحد لكل مفتاح (IP/جلسة) في
// Redis فيصبح الحد الفعلي موحّداً عبر كل نسخ السيرفر بدل أن تحسب كل
// نسخة عدّادها الخاص (ما يضاعف الحد المسموح بعدد النسخ).
//
// Lua يجعل INCR + PEXPIRE عملية ذرّية واحدة بنافذة ثابتة (نفس دلالات
// MemoryStore: النافذة تبدأ مع أول طلب ولا تُمدَّد مع الطلبات التالية).
// عند غياب Redis أو فشله مؤقتاً نرتد إلى MemoryStore محلي بدل تعليق
// الطلب أو فتح الباب بلا حدّ.
// ============================================================
const { MemoryStore } = require('express-rate-limit');
const redis = require('./redis');

const INCR_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

const DECR_LUA = `
local current = redis.call('DECR', KEYS[1])
if current <= 0 then
  redis.call('DEL', KEYS[1])
end
return current
`;

class RedisRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.local = new MemoryStore();
    this.windowMs = 60 * 1000;
    this._lastErrLog = 0;
    // كل نسخة Store خاصة بمسار limiter واحد وذرّتها المحلية مستقلة ⇒ نُعرّفها
    // localKeys حتى يعزل express-rate-limit مفاتيح المسارات المختلفة في نفس الطلب.
    this.localKeys = true;
  }

  init(options) {
    this.windowMs = options.windowMs;
    this.local.init(options);
  }

  _logError(e) {
    const now = Date.now();
    if (now - this._lastErrLog < 30000) return;
    this._lastErrLog = now;
    console.warn('⚠️ Redis rate-limit store غير متاح — ارتداد احتياطي إلى العدّاد المحلي:', e && e.message ? e.message : e);
  }

  async increment(key) {
    const client = redis.getClient();
    if (client) {
      try {
        const res = await client.eval(INCR_LUA, {
          keys: [this.prefix + key],
          arguments: [String(this.windowMs)],
        });
        const totalHits = Number(Array.isArray(res) ? res[0] : res && res.totalHits);
        const pttl = Number(Array.isArray(res) ? res[1] : res && res.pttl);
        if (Number.isFinite(totalHits)) {
          return {
            totalHits,
            resetTime: new Date(Date.now() + (Number.isFinite(pttl) && pttl > 0 ? pttl : this.windowMs)),
          };
        }
      } catch (e) {
        this._logError(e);
      }
    }
    return this.local.increment(key);
  }

  async decrement(key) {
    const client = redis.getClient();
    if (client) {
      try {
        await client.eval(DECR_LUA, { keys: [this.prefix + key], arguments: [] });
        return;
      } catch (e) {
        this._logError(e);
      }
    }
    return this.local.decrement(key);
  }

  async resetKey(key) {
    const client = redis.getClient();
    if (client) {
      try {
        await client.del(this.prefix + key);
        return;
      } catch (e) {
        this._logError(e);
      }
    }
    return this.local.resetKey(key);
  }
}

/** يرجع null عند عدم ضبط REDIS_URL ⇒ يستخدم express-rate-limit مخزنه المحلي الافتراضي. */
function createRateLimitStore(name) {
  if (!redis.isConfigured()) return null;
  redis.start();
  return new RedisRateLimitStore(`${redis.KEY_PREFIX}rl:${name}:`);
}

module.exports = { createRateLimitStore, RedisRateLimitStore, INCR_LUA, DECR_LUA };
