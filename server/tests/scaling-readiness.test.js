const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';
process.env.LICENSE_SECRET = process.env.LICENSE_SECRET || 'test-license-secret';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgres://u:p@localhost:5432/db';
delete process.env.REDIS_URL;

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8');

test('Redis اختياري: بدون REDIS_URL لا يُنشأ store مشترك ويعمل الارتداد المحلي', async () => {
  const redis = require('../redis');
  assert.strictEqual(redis.isConfigured(), false);
  assert.strictEqual(redis.getClient(), null);
  assert.strictEqual(await redis.publish('noop', { a: 1 }), false);

  const { createRateLimitStore, RedisRateLimitStore } = require('../redis-rate-limit-store');
  assert.strictEqual(createRateLimitStore('auth'), null, 'بدون REDIS_URL نُبقي مخزن express-rate-limit الافتراضي');

  // حتى لو مُرّر مخزن Redis لمحدّد ما، فشل Redis يرتد إلى MemoryStore المحلي بنفس دلالات العدّ.
  const store = new RedisRateLimitStore('rl:test:');
  store.init({ windowMs: 60000 });
  const first = (await store.increment('1.2.3.4')).totalHits;
  const second = (await store.increment('1.2.3.4')).totalHits;
  assert.strictEqual(first, 1);
  assert.strictEqual(second, 2);
  await store.resetKey('1.2.3.4');
  const afterReset = (await store.increment('1.2.3.4')).totalHits;
  assert.strictEqual(afterReset, 1);
});

test('جاهزية التوسّع: حالة مشتركة في PostgreSQL + فهارس + أقفال مهام + توثيق Redis', () => {
  const schema = read('server', 'schema.sql');
  const migrations = read('server', 'migrations', 'index.js');
  const serverJs = read('server', 'server.js');
  const permissions = read('server', 'permissions.js');
  const envExample = read('server', '.env.example');

  // جداول الحالة المؤقتة المشتركة بين النسخ (QR / WebAuthn / TOTP replay)
  for (const table of ['ephemeral_store', 'qr_login_sessions']) {
    assert.ok(schema.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `جدول ${table} مفقود من schema.sql`);
  }
  // الفهارس الجديدة المضافة لتسريع الاستقبال والتنظيف وترقيم الأدوار غير الإدارية
  for (const idx of [
    'idx_client_records_origin_created_by_id',
    'idx_client_records_rejected_at',
    'idx_client_records_status_id',
    'idx_collection_records_visibility',
  ]) {
    assert.ok(schema.includes(`CREATE INDEX IF NOT EXISTS ${idx}`), `الفهرس ${idx} مفقود من schema.sql`);
  }
  // الترحيل الآمن يزيل الفهارس القديمة ويبني الجديدة على قواعد الإنتاج القائمة
  assert.ok(/id:\s*'2026-12-19-scaling-readiness-indexes'/.test(migrations));
  for (const old of ['idx_client_records_origin_created_by', 'idx_collection_records_origin_status']) {
    assert.ok(migrations.includes(`DROP INDEX IF EXISTS ${old}`), `لم يُحذف الفهرس القديم ${old} في الترحيل`);
  }
  assert.ok(migrations.includes('CREATE INDEX IF NOT EXISTS idx_collection_records_visibility'));
  assert.ok(migrations.includes('CREATE INDEX IF NOT EXISTS idx_client_records_origin_created_by_id'));

  // أقفال المهام الدورية ومنع تكرار التنظيف/المزامنة بين النسخ
  for (const lock of ['JOB_LOCKS.startupSync', 'JOB_LOCKS.integrity', 'JOB_LOCKS.loginHistory',
    'JOB_LOCKS.magicLinks', 'JOB_LOCKS.rejectedRecords', 'JOB_LOCKS.ephemeral']) {
    assert.ok(serverJs.includes(`tryWithLock(${lock}`), `المهمة ${lock} غير محمية بقفل`);
  }
  assert.ok(/redis\.start\(\)/.test(serverJs) && /redis\.close\(\)/.test(serverJs),
    'دورة حياة Redis يجب أن تبدأ عند الإقلاع وتُغلق عند الإغلاق السلس');
  assert.ok(/permissionsRefreshTimer/.test(serverJs), 'تحديث كاش الصلاحيات الدوري مفقود');

  // إبطال كاش الصلاحيات عبر نشر/استقبال حدث Redis بين النسخ
  assert.ok(/eventBus\.publish\('permissions:changed'/.test(permissions));
  assert.ok(/eventBus\.onRemote\('permissions:changed'/.test(permissions));

  assert.ok(envExample.includes('# REDIS_URL='), 'توثيق REDIS_URL مفقود من .env.example');
});
