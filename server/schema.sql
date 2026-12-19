-- ============================================================
-- قاعدة البيانات المركزية لبرنامج إدارة المركز
-- ============================================================
-- جدول المستخدمين المصرّح لهم بالدخول على الخادم (مستقل عن نظام
-- "المستخدمين" الداخلي في البرنامج نفسه — هذا الجدول يتحكم بمن يصل
-- إلى البيانات على الإطلاق، والنظام الداخلي يتحكم بصلاحيات كل
-- مستخدم داخل البرنامج بعد الدخول).
CREATE TABLE IF NOT EXISTS server_users (
  id            SERIAL PRIMARY KEY,
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- صلاحية المستخدم (admin = صلاحيات كاملة، staff = صلاحيات محدودة). تُضاف بأمان
-- على الجداول الموجودة مسبقاً؛ الافتراضي "staff" (الأضيق) حتى لا يُمنح أي حساب
-- قديم صلاحيات كاملة تلقائياً بمجرد إضافة العمود.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'staff';

-- عدّاد يُستخدم لإبطال كل توكنات JWT الحالية لهذا المستخدم فوراً (تسجيل خروج
-- حقيقي من طرف الخادم، أو عند تغيير كلمة المرور/الصلاحية من طرف admin) بدل
-- انتظار انتهاء صلاحية التوكن (30 يوماً). كل توكن يحمل القيمة وقت إصداره،
-- وأي زيادة في هذا العمود تُبطل فوراً كل التوكنات الأقدم لنفس المستخدم.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- تعطيل/تفعيل حساب المستخدم من طرف المدير (بدون حذفه نهائياً). الحساب المعطّل
-- يُرفض فوراً عند تسجيل الدخول، وأي جلسة مفتوحة له تُقطع فوراً أيضاً (راجع
-- requireAuth في auth.js) دون انتظار انتهاء صلاحية التوكن. الافتراضي "مفعّل"
-- حتى لا يتأثر أي حساب موجود مسبقاً بمجرد إضافة العمود.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- مخزن مفاتيح/قيم يطابق تماماً واجهة window.storage الحالية في البرنامج
-- (كل مفتاح = مصفوفة/كائن JSON واحد مشفّر بالكامل من طرف المتصفح،
-- الخادم لا يفكّ أي تشفير ولا يفهم محتوى القيمة، فقط يخزّنها).
-- عمود version يُستخدم للتحقق من عدم التعارض عند حفظ متزامن من أكثر
-- من جهاز لنفس المفتاح (Optimistic Concurrency Control).
CREATE TABLE IF NOT EXISTS kv_store (
  key         TEXT PRIMARY KEY,
  value       TEXT,
  version     INTEGER NOT NULL DEFAULT 1,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  TEXT
);

-- ============================================================
-- ربط هيئة الزكاة والضريبة والجمارك (ZATCA)
-- ------------------------------------------------------------
-- كان هنا سابقاً سطران يجريان
--   DROP TABLE IF EXISTS zatca_invoice_log;
--   DROP TABLE IF EXISTS zatca_credentials;
-- في *كل مرة يُشغَّل فيها السيرفر* (هذا الملف يُنفَّذ كاستعلام واحد عند كل إقلاع):
-- سلوك تدميري صامت على قاعدة الإنتاج بلا نسخة ولا مراجعة ولا رجوع — ممنوع كلياً.
-- الكود نفسه لا يحوي أي مسار ZATCA، والجدولان بقايا من ميزة أُزيلت كلياً من
-- الواجهة والخادم. الإزالة الصحيحة صارت Migration صريحة في server/migrations/
--   (id = 2026-01-01-zatca-drop-legacy-tables, safe: false)
-- تُشغَّل يدوياً فقط بعد نسخة احتياطية مؤكدة — لا تلقائياً عند الإقلاع إطلاقاً.
-- هذا الملف الآن غير هدّام تماماً: CREATE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS فقط.

-- ============================================================
-- جدول العملاء كصفوف حقيقية مفهرسة (Pagination من السيرفر)
-- ============================================================
-- المصدر الأساسي لبيانات العملاء يبقى مفتاح kv_store('clients') كما هو تماماً
-- (كل الشاشات الأخرى — اللوحة، التقارير، المحاسبة، مطابقة الشركات... — تقرأ منه
-- بلا أي تغيير). هذا الجدول نسخة "مفهرسة" منه فقط، تُحدَّث تلقائياً في كل مرة
-- يُحفظ فيها مفتاح clients عبر PUT /api/storage/clients (نفس مسار الحفظ الحالي
-- بدون أي تعديل في الواجهة الأمامية لبقية الشاشات)، وتُستخدم حصراً من نقطة
-- النهاية الجديدة GET /api/clients لعرض/بحث/ترقيم شاشة "جدول العملاء" فقط،
-- بدل تحميل كل الـ5000+ سجل للمتصفح وتقطيعها بجافاسكربت في كل مرة.
CREATE TABLE IF NOT EXISTS clients_rows (
  id            TEXT PRIMARY KEY,
  data          JSONB NOT NULL,
  name          TEXT,
  client_id     TEXT,
  refer_num     TEXT,
  nationality   TEXT,
  course_type   TEXT,
  course_number TEXT,
  invoice_no    TEXT,
  reg_date      TEXT,
  -- نسخة client_records التي بُني منها هذا الصف (مصدر الحقيقة) — تُملأ من الحفظ
  -- التزايدي في clients_rows.repo.js وتُستخدم في فحص التطابق رخيص (بلا إعادة كتابة).
  src_version   INTEGER,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE clients_rows ADD COLUMN IF NOT EXISTS src_version INTEGER;
-- تسريع البحث النصي ILIKE '%..%' عبر pg_trgm (يحتاج CREATE EXTENSION).
-- فهرس GIN واحد فقط على name: هذا هو العمود الوحيد من الأربعة الذي يمكن لبوستجرس
-- ربطه فعلاً بشرط البحث `name ILIKE '%..%'` (راجع GET /api/clients).
-- الفهرس القديم الثاني idx_clients_rows_search_trgm كان GIN على التعبير
-- (name || ' ' || client_id || ' ' || refer_num || ' ' || invoice_no) — وهو
-- **لا يمكن لأي استعلام أن يستخدمه**، لأن الاستعلام يختبر كل عمود على حدة
-- (name ILIKE ... OR client_id ILIKE ...)، وبوستجرس لا يحوّل شرطاً على عمود
-- إلى شرط على تعبير مركّب. أي أنه كان كلفة تخزين + كتابة (فهرس GIN على 4 حقول
-- نصية = غالباً أكبر من حجم الجدول نفسه) بلا أي فائدة بحثية إطلاقاً.
-- حُذف عبر Migration صريحة (2026-01-02-clients-rows-index-cleanup) بعد إثبات
-- عدم وجود أي استعلام في الكود يستخدم ذلك التعبير.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_clients_rows_name_trgm ON clients_rows USING gin (name gin_trgm_ops);
-- (name, id) بدل name وحدها: نفس العمود القائد (فلا يتأثر ORDER BY name إطلاقاً)
-- لكن يخدم أيضاً شرط الـ keyset pagination `(name > $ OR (name = $ AND id > $))`
-- بالكامل داخل الفهرس بدل الفرز على N صف — وبلا زيادة في عدد الفهارس.
CREATE INDEX IF NOT EXISTS idx_clients_rows_name_id ON clients_rows (name, id);
CREATE INDEX IF NOT EXISTS idx_clients_rows_client_id ON clients_rows(client_id);
CREATE INDEX IF NOT EXISTS idx_clients_rows_course_type ON clients_rows(course_type);
CREATE INDEX IF NOT EXISTS idx_clients_rows_nationality ON clients_rows(nationality);
CREATE INDEX IF NOT EXISTS idx_clients_rows_reg_date ON clients_rows(reg_date);

-- ملاحظة: كان هنا سابقاً جدول purchase_invoices منفصل، لكن تبيّن أن المشتريات
-- مُدارة بالفعل بالكامل عبر kv_store (window.storage) كباقي بيانات التطبيق —
-- فحُذف الجدول المنفصل لتفادي ازدواجية مصدر البيانات (تم الحذف فعلياً؛ إن
-- احتجت جدولاً بهذا الاسم لغرض آخر مستقبلاً، تأكد من عدم وجود أي DROP قديم
-- في هذا الملف قد يحذفه صامتاً في كل مرة يُشغَّل فيها السيرفر).

-- تخزين كل عميل "لوحده" كسجل مستقل، بدل الاعتماد فقط على مفتاح kv_store('clients') الذي يخزّن
-- كل العملاء ككتلة واحدة مشفّرة بمفتاح تشفير واحد على مستوى المصفوفة كلها. المشكلة العملية فى ذلك
-- (حتى بعد ضغط البيانات ENC2): أي إضافة/تعديل/حذف لعميل واحد كان لازم يعيد رفع كل المصفوفة (كل
-- الآلاف من العملاء) من جديد كل مرة، لأن التشفير مطبَّق على النص كله دفعة واحدة فمينفعش نعدّل جزء
-- منه لوحده. الحل: يُشفَّر كل عميل بمفرده على جهاز المستخدم (enc يبقى نصاً معتماً كالمعتاد تماماً،
-- السيرفر لا يفك تشفيره إطلاقاً ولا يعرف محتواه) ويُخزَّن هنا كصف مستقل، فيصبح تسجيل/تعديل/حذف
-- عميل واحد = صف واحد يتغيّر فقط، بغض النظر عن إجمالي عدد العملاء المسجَّلين.
CREATE TABLE IF NOT EXISTS client_records (
  id            TEXT PRIMARY KEY,
  enc           TEXT NOT NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    TEXT
);
-- عزل بيانات الاستقبال: كل عميل يُسجَّله مستخدم بدور 'reception' يُوسَم origin='reception'
-- ويبدأ status='pending' (مسودة معلّقة لا تظهر لغير الاستقبال/الأدمن ولا تدخل أي حسابات/تقارير/VAT)
-- لحد ما الأدمن "يعتمدها" (status يتحول confirmed) فتصبح عميلاً عادياً ظاهراً للجميع كباقي العملاء.
-- أي عميل أضافه أدمن/محاسب/موظف عام يبقى origin='general', status='confirmed' كالسابق تماماً (بلا أي تغيير).
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'general';
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';
CREATE INDEX IF NOT EXISTS idx_client_records_origin_status ON client_records(origin, status);
-- فهرس (status, id) لرؤية الأدوار غير الإدارية (clientRecordsVisibilitySql:
-- WHERE status='confirmed' ORDER BY id ASC): بدون هذا الفهرس لا يغطي idx_client_records_origin_status
-- (عموده القيادي origin) شرط status وحده فيضطر PostgreSQL لمسح الجدول كاملاً مع كل صفحة/عدّ.
CREATE INDEX IF NOT EXISTS idx_client_records_status_id ON client_records(status, id);
-- عزل كل مستخدم استقبال عن الآخر: created_by يُسجَّل مرة واحدة فقط عند إنشاء السجل ولا يتغيّر
-- بعدها أبداً (بعكس updated_by الذي يتحدّث مع كل تعديل)، فيبقى دائماً هوية صاحب السجل الأصلي
-- حتى لو حرّره الأدمن لاحقاً. للسجلات القديمة قبل هذا العمود نملأها افتراضياً من updated_by.
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS created_by TEXT;
-- تعبئة created_by = updated_by للسجلات القديمة كانت UPDATE على الجدول كله يتكرّر في كل
-- إقلاع (مسح كامل، وكتابة صفوف جديدة/ميتة إن طابق أي صف NULL). رُفعت إلى Migration
-- تُنفَّذ مرّة واحدة فقط (2026-01-04-backfill-created-by).
-- فهرس مركّب لتسريع استعلامات الاستقبال (clientRecordsVisibilitySql: WHERE origin='reception'
-- AND created_by=$2): بدون هذا الفهرس، عمود created_by وحده غير مفهرس، فيضطر بوستجرس لفحص كل
-- الصفوف التي origin='reception' (تتزايد مع الوقت) بحثاً عن مطابقة created_by بدل القفز مباشرة
-- لسجلات هذا المستخدم فقط. مفيد خصوصاً مع نمو عدد العملاء وتعدد مستخدمي الاستقبال.
-- فهرس مركّب (origin, created_by, id): تسريع استعلامات الاستقبال (clientRecordsVisibilitySql:
-- WHERE origin='reception' AND created_by=$2 مع ORDER BY id ASC للترقيم) — العمود id الأخير
-- يجعل الفهرس نفسه مرتّباً بترتيب الصفحات فلا يحتاج PostgreSQL فرزاً منفصلاً لكل صفحة.
-- استبدل الفهرس القديم (origin, created_by) الذي حُذف في migration 2026-12-19-scaling-readiness-indexes.
CREATE INDEX IF NOT EXISTS idx_client_records_origin_created_by_id ON client_records(origin, created_by, id);
-- فهرس جزئي صغير لتنظيف السجلات المرفوضة دورياً (WHERE status='rejected' AND rejected_at < ...):
-- بدونه كان الحذف اليومي يمسح الجدول كاملاً بلا داعٍ.
CREATE INDEX IF NOT EXISTS idx_client_records_rejected_at ON client_records(rejected_at) WHERE status = 'rejected';
-- رقم الهوية بنص صريح (غير مشفّر) لغرض واحد فقط: كشف التكرار عبر كل مستخدمي النظام (بما فيهم
-- الاستقبال المعزول عادةً عن رؤية باقي البيانات) قبل الحفظ، دون كشف أي بيانات أخرى عن العميل
-- (الاسم/الهاتف/المبالغ...) تبقى بالكامل داخل enc المشفّر كما هي تماماً بلا أي تغيير.
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS client_id TEXT;
CREATE INDEX IF NOT EXISTS idx_client_records_client_id ON client_records(client_id);
-- رفض الأدمن لسجل استقبال معلّق: بدل الحذف النهائي فوراً، status يتحول 'rejected' (بدل الحذف من
-- الجدول) ويُسجَّل وقت الرفض هنا. يبقى السجل ظاهراً لموظف الاستقبال صاحبه فقط (نفس عزل رؤيته
-- المعتاد) لمدة 15 يوماً ليعرف سبب/وقت الرفض قبل أن يُحذف نهائياً تلقائياً (راجع cleanRejectedClientRecords
-- فى server.js). لا يظهر لأي دور آخر غير الأدمن ولا يدخل أي حساب أو تقرير مطلقاً.
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ;
-- معرّف طلب فريد لكل دفعة مزامنة — يمنع الإدراج المزدوج عند إعادة إرسال نفس الطلب (Network Retry).
-- عند إدراج سجل بـ request_id موجود مسبقاً، تُتخطَّى العملية (ON CONFLICT DO NOTHING).
-- العمود اختياري: السجلات القديمة وعمليات القديمة بدون request_id تبقى كما هي.
ALTER TABLE client_records ADD COLUMN IF NOT EXISTS request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_client_records_request_id ON client_records(request_id) WHERE request_id IS NOT NULL;

-- ============================================================
-- تخزين عام لأي تصنيف بيانات كسجلات مستقلة (سجل واحد = صف واحد)
-- ============================================================
-- نفس فكرة client_records بالضبط لكن قابلة لإعادة الاستخدام لأي شيت آخر (الخزنة، المخزون،
-- المحاسبة، الشركات، المشتريات...) بدل تكرار جدول مستقل لكل شيت. عمود collection يفصل بيانات
-- كل شيت عن الآخر (مثال: 'vaultTx', 'bagStock', 'companies'...). enc مشفّر بالكامل من المتصفح
-- تماماً كباقي أنظمة التخزين — السيرفر لا يفك أي تشفير ولا يفهم المحتوى، فقط يخزّنه.
CREATE TABLE IF NOT EXISTS collection_records (
  collection    TEXT NOT NULL,
  id            TEXT NOT NULL,
  enc           TEXT NOT NULL,
  version       INTEGER NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by    TEXT,
  PRIMARY KEY (collection, id)
);
-- ملاحظة: لا حاجة لإندكس منفصل على عمود collection وحده — المفتاح الأساسي المركّب
-- PRIMARY KEY (collection, id) يغطي بالفعل أي استعلام WHERE collection = X (العمود القائد
-- فى الإندكس المركّب)، فأي إندكس إضافي عليه وحده تكرار بلا فائدة حقيقية.
-- كان يُحذف هنا بـ DROP INDEX IF EXISTS في كل إقلاع (DDL تدميري عند كل تشغيل) — رُفع
-- إلى Migration صريحة (2026-01-03-drop-unused-redundant-indexes).

-- عزل بيانات الاستقبال في السجلات العامة: نفس نمط client_records تماماً. أي سجل يسجّله
-- مستخدم بدور 'reception' في تصنيفات التشغيل (الخزنة/المخزون/الدورات) يُوسَم origin='reception'
-- ويبدأ status='pending' (مسودة معلّقة لا تظهر لغير صاحبه/الأدمن ولا تدخل أي مزامنة أو حساب
-- أو تقرير لأي دور آخر) حتى يعتمدها الأدمن (status -> confirmed). السجلات العامة كلها تبقى
-- confirmed تماماً كما كانت — بلا أي تغيير في سلوكها الحالي.
ALTER TABLE collection_records ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'general';
ALTER TABLE collection_records ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE collection_records ADD COLUMN IF NOT EXISTS created_by TEXT;
-- تعبئة created_by من updated_by للسجلات القديمة كانت عبارة عن UPDATE على الجدول كله
-- يتكرّر في كل إقلاع (مسح كامل + كتابة جديدة لصفوف جديدة/ميتة إن طابق أي صف). رُفعت
-- إلى Migration تُنفَّذ مرّة واحدة فقط (2026-01-04-backfill-created-by).
-- (origin, status) كان مكرراً كبادئة للفهرس المركّب idx_collection_records_pending_sort
-- (origin, status, updated_at DESC) ⇒ كتابة زائدة على كل سجل بلا أي استعلام يستفيد به.
-- حُذف عبر migration 2026-12-19-scaling-readiness-indexes.
-- فهرس رؤية الاستقبال للتصنيفات: WHERE collection=$1 AND origin='reception' AND created_by=$2
-- ORDER BY id ASC — يخدم الفلترة والترقيم معاً بلا فرز إضافي.
CREATE INDEX IF NOT EXISTS idx_collection_records_visibility ON collection_records(collection, origin, created_by, id);
-- نفس فهرس created_by المضاف لـ client_records أعلاه وبنفس السبب: يسرّع فلترة عزل الاستقبال
-- (وكذلك تقرير recordsVersions الذي يفلتر origin/created_by عبر كل التصنيفات بلا شرط collection).
CREATE INDEX IF NOT EXISTS idx_collection_records_origin_created_by ON collection_records(origin, created_by);
-- نفس فكرت client_records: request_id يمنع الإدراج المزدوج عند إعادة إرسال نفس طلب المزامنة.
ALTER TABLE collection_records ADD COLUMN IF NOT EXISTS request_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_collection_records_request_id ON collection_records(request_id) WHERE request_id IS NOT NULL;

-- سجل عمليات تسجيل الدخول الناجحة إلى الخادم (متى، من أي عنوان IP) — يُستخدم
-- في شاشة الإعدادات لمتابعة نشاط الحسابات (سجل الدخول والجلسات).
CREATE TABLE IF NOT EXISTS login_history (
  id           SERIAL PRIMARY KEY,
  username     TEXT NOT NULL,
  role         TEXT,
  ip_address   TEXT,
  device_info  TEXT,
  logged_in_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE login_history ADD COLUMN IF NOT EXISTS device_info TEXT;
-- محاولات الدخول الفاشلة (اسم مستخدم خطأ/كلمة مرور خطأ/حساب معطّل) — لرصد أنماط brute-force
-- أو محاولات دخول غير مصرّح بها لم تكتشفها rate limiting وحدها (مثال: محاولات متفرقة بطيئة).
ALTER TABLE login_history ADD COLUMN IF NOT EXISTS success BOOLEAN NOT NULL DEFAULT true;
-- الدولة/المدينة المستنتجة من عنوان IP وقت الدخول (عبر خدمة geolocation خارجية، best-effort —
-- قد تكون NULL لو تعذّر الاستعلام أو كان العنوان محلياً/خاصاً). تُستخدم لتنبيه المستخدم لو حصل
-- دخول من دولة غير معتادة لحسابه (راجع geolocateIp فى auth.js).
ALTER TABLE login_history ADD COLUMN IF NOT EXISTS country TEXT;
ALTER TABLE login_history ADD COLUMN IF NOT EXISTS city TEXT;

-- بصمات/Face ID المسجَّلة لكل حساب (WebAuthn) — تمكّن الدخول بدون كتابة كلمة المرور من نفس
-- الجهاز لاحقاً. public_key هو "مفتاح عام" فقط لا يمكن استخدامه للتنكر بدون الجهاز الفعلي
-- نفسه؛ لا تُخزَّن أي بيانات بيومترية (بصمة/وجه) على السيرفر إطلاقاً بأي شكل — تلك تبقى
-- محلية داخل الجهاز نفسه فقط، وفق معيار WebAuthn القياسي.
CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  credential_id TEXT UNIQUE NOT NULL,
  public_key    TEXT NOT NULL,
  counter       BIGINT NOT NULL DEFAULT 0,
  device_type   TEXT,
  backed_up     BOOLEAN NOT NULL DEFAULT false,
  transports    TEXT,
  nickname      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_username ON webauthn_credentials(username);

-- إيميل كل مستخدم (اختياري) — مطلوب فقط لمن يريد استخدام "الدخول عبر رابط بالإيميل" (magic
-- link)؛ باقي النظام لا يعتمد عليه إطلاقاً. يُملأ من شاشة "المستخدمون وكلمات المرور" فى الإعدادات.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS email TEXT;

-- روابط الدخول المؤقتة المرسلة بالإيميل (magic link) — نخزّن تجزئة (hash) الرابط فقط وليس
-- الرابط نفسه، تماماً كأكواد المصادقة الثنائية الاحتياطية، حتى لو تسرّبت قاعدة البيانات لا يقدر
-- أحد استخدام هذه الصفوف للدخول مباشرة. كل رابط صالح لمرة واحدة فقط ولمدة 15 دقيقة (راجع
-- server/routes/magic-link.js).
CREATE TABLE IF NOT EXISTS magic_link_tokens (
  id          SERIAL PRIMARY KEY,
  username    TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- كل استعلامات login_history الحقيقية (auth.repo.js) تشترط success مع username:
--   lastSuccessfulLogin/deviceSeen/ipSeen ⇒ (username, success, ...) أو (username, success, device_info/ip_address)
--   suspicious*                          ⇒ (logged_in_at DESC) WHERE success = false
--   loginHistory / cleanLoginHistory      ⇒ (logged_in_at DESC)
-- فـ idx_login_history_username (على username وحده) لا يخدم أياً منها: عمود username
-- هو العمود القائد في (username, success, logged_in_at) و(username, success, device_info)
-- و(username, success, ip_address)، فأي WHERE username = X يستفيد منها أصلاً.
-- كان كل تسجيل دخول يكتب في ٧ فهارس بلا داعٍ. حُذف عبر Migration صريحة.
CREATE INDEX IF NOT EXISTS idx_login_history_logged_in_at ON login_history(logged_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_history_failed ON login_history(logged_in_at DESC) WHERE success = false;
CREATE INDEX IF NOT EXISTS idx_login_history_user_success_time ON login_history(username, success, logged_in_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_history_user_device ON login_history(username, success, device_info);
CREATE INDEX IF NOT EXISTS idx_login_history_user_ip ON login_history(username, success, ip_address);
CREATE INDEX IF NOT EXISTS idx_collection_records_updated_at ON collection_records(collection, updated_at);
CREATE INDEX IF NOT EXISTS idx_collection_records_pending_sort ON collection_records(origin, status, updated_at DESC);
-- findValidMagicLink يبحث بـ (username, token_hash) و cleanMagicLinkTokens بـ created_at.
-- idx_magic_link_tokens_username على username وحده = بادئة الفهرس المركّب نفسه ⇒ تكرار
-- صِرف (لا يخدم استعلاماً لا يخدمه المركّب). حُذف عبر Migration صريحة.
CREATE INDEX IF NOT EXISTS idx_magic_link_tokens_lookup ON magic_link_tokens(username, token_hash);
CREATE INDEX IF NOT EXISTS idx_magic_link_created ON magic_link_tokens(created_at);
CREATE INDEX IF NOT EXISTS idx_kv_store_key_pattern ON kv_store(key text_pattern_ops);

-- نسخ احتياطية كاملة مُجدوَلة: "enc" هو نفس محتوى gatherFullBackupData() فى الواجهة، بعد تشفيره
-- بمفتاح المستخدم (نفس آلية encryptValue المستخدمة لكل بيانات البرنامج) — السيرفر لا يرى ولا
-- يقدر يفك أي بيانات فعلية هنا أبداً، فقط يخزّن الكتلة المشفّرة كما هي.
CREATE TABLE IF NOT EXISTS app_backups (
  id           SERIAL PRIMARY KEY,
  kind         TEXT NOT NULL DEFAULT 'auto', -- 'auto' أو 'manual'
  enc          TEXT NOT NULL,
  size_bytes   INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- فهرس قائمة النسخ/التقليم: الترتيب created_at DESC مع id لفض التعادل (نسختان بنفس
-- الثانية ⇒ ترتيب غير محدّد كان يجعل التقليم يختار أحياناً نسخة أقدم من اللازم).
-- (لاحظ: الفهرس يغطي الترتيب والعدّ فقط، ولا يغطي مسح عمود enc الكبير، الذي لا يمكن
-- تجنّبه عند التقليم — وعدد الصفوف محكوم بـ 30 + ميزانية البايت.)
CREATE INDEX IF NOT EXISTS idx_app_backups_created_at ON app_backups(created_at DESC, id DESC);

-- المصادقة الثنائية (TOTP) — متاحة لأي مستخدم لكن الاستخدام الفعلي حالياً مقتصر على الأدمن.
-- totp_secret مخزّن base32 خام (نفس ما تتطلبه تطبيقات المصادقة العادية Google/Microsoft Authenticator)؛
-- لا يُعتبر سراً حساساً بنفس درجة كلمة المرور (لا يُستخدم بمفرده للدخول)، فلا حاجة لتشفيره إضافياً.
-- pending_secret يُستخدم أثناء خطوة الإعداد فقط (قبل تأكيد أول كود بنجاح)، ثم يُنقل إلى totp_secret.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS totp_secret TEXT;
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS totp_pending_secret TEXT;
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS totp_backup_codes TEXT; -- JSON: مصفوفة { hash, usedAt } لأكواد احتياطية أحادية الاستخدام

-- قفل تلقائي مؤقت للحساب بعد محاولات دخول فاشلة متتالية (بغض النظر عن الـ IP، على عكس rate
-- limiting الحالي الذي يعمل بالـ IP فقط) — يحمي من محاولة تخمين موزّعة على عدة أجهزة/شبكات.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
-- آخر مرة راجع فيها هذا المستخدم (أدمن) شاشة "سجل الدخول" — تُستخدم لتنبيهه فور تسجيل الدخول
-- التالي لو ظهر نشاط مشبوه جديد لم يشاهده بعد، بدل انتظار فتحه شاشة الإعدادات بنفسه.
ALTER TABLE server_users ADD COLUMN IF NOT EXISTS last_login_history_seen_at TIMESTAMPTZ;

-- صلاحيات عرض الأقسام لكل دور (staff/accountant/reception — الأدمن دائماً كل شيء بلا استثناء).
-- مقصودة تبقى نص صريح (غير مشفّرة) بخلاف باقي kv_store، لأن هذا الجدول تحديداً يُقرأ من
-- السيرفر نفسه لفرض القيد الفعلي على الـ API (roleCanAccessView فى server.js)، وليس فقط
-- لإخفاء تبويب فى الواجهة. لو بقي مشفّراً بمفتاح المستخدم مثل بقية settings، لَما قدر السيرفر
-- يقرأه بدون فك تشفير الكتلة الكاملة (وده يحتاج معرفة clientId الترخيص فى كل طلب) — فقُصد فصله
-- هنا كمصدر حقيقة وحيد (single source of truth) يقرأه كل من الواجهة والسيرفر مباشرة، بدل التعارض
-- السابق بين ROLE_PERMISSIONS الثابتة بكود السيرفر وsettings.rolePermissions القابلة للتعديل من
-- الواجهة (كان تعديل الأدمن للصلاحيات من الإعدادات يُخفي/يُظهر التبويب فقط دون أي أثر فعلي
-- على فرض القيد الحقيقي فى الـ API، بل يبقى محكوماً بقائمة السيرفر الثابتة القديمة).
CREATE TABLE IF NOT EXISTS role_permissions (
  role         TEXT PRIMARY KEY,
  views        JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   TEXT
);

-- ============================================================
-- ربط كود الترخيص بالجهاز (IP + بصمة الجهاز) عند التحقق منه
-- ============================================================
-- صف واحد لكل clientId (المُستخرَج من داخل كود الترخيص نفسه) يحفظ "الجهاز الأصلي" الذي
-- فُعِّل عليه الترخيص أول مرة (bound_ip / bound_fingerprint)، بالإضافة لآخر IP/بصمة استُخدما
-- فعلياً (last_ip / last_fingerprint) لمتابعة النشاط الحالي. هذا الربط مصدره كامل من السيرفر
-- (IP يُحسب من الاتصال نفسه، بصمة الجهاز تُشتق من خصائص العتاد/المتصفح الفعلية عبر Web Crypto
-- في كل مرة يعمل فيها التطبيق) — لا علاقة له إطلاقاً بأي قيمة مخزَّنة في كاش/تخزين المتصفح،
-- فمسح الكاش أو localStorage لا يغيّر هذا الربط بأي شكل.
CREATE TABLE IF NOT EXISTS license_bindings (
  client_id          TEXT PRIMARY KEY,
  bound_ip           TEXT,
  bound_fingerprint  TEXT,
  last_ip            TEXT,
  last_fingerprint   TEXT,
  first_seen_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- سجل كل مرة اختلف فيها IP أو بصمة الجهاز عن القيم المرتبطة أصلاً بالترخيص — تنبيه/تسجيل فقط
-- (best-effort بالكامل)، لا يمنع التحقق من كود الترخيص من النجاح في أي حالة. يُستخدم لمتابعة
-- استخدام الترخيص من أكثر من موقع/جهاز لاحقاً من شاشة الإعدادات لو لزم الأمر مستقبلاً.
CREATE TABLE IF NOT EXISTS license_activity (
  id                  SERIAL PRIMARY KEY,
  client_id           TEXT NOT NULL,
  ip_address          TEXT,
  device_fingerprint  TEXT,
  country             TEXT,
  city                TEXT,
  is_new_ip           BOOLEAN NOT NULL DEFAULT false,
  is_new_device       BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_license_activity_client_id ON license_activity(client_id);
CREATE INDEX IF NOT EXISTS idx_license_activity_created_at ON license_activity(created_at DESC);

-- ============================================================
-- حالة مؤقتة مشتركة بين نسخ السيرفر (بدل الخرائط في ذاكرة نسخة واحدة)
-- ============================================================

-- مخزن مؤقت عام صغير العمر: تحديات WebAuthn، جلسات انتظار العامل الثاني بعد البصمة،
-- وأكواد TOTP المستهلكة (لمنع إعادة استخدامها عبر أي نسخة). كل صف له انتهاء صلاحية
-- ويُستهلك ذرّياً عبر SQL، ويُنظَّف دورياً في server.js.
CREATE TABLE IF NOT EXISTS ephemeral_store (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ephemeral_store_expires_at ON ephemeral_store(expires_at);

-- جلسات الدخول بمسح الكود (QR): كانت Map في ذاكرة نسخة واحدة فتفشل إذا وزّع
-- موازن التحميل create/status/approve على نسخ مختلفة. كل جلسة عمرها 3 دقائق
-- وتُستهلَك مرة واحدة فقط (consumed_at) ولا يُخزَّن فيها توكن JWT إطلاقاً.
CREATE TABLE IF NOT EXISTS qr_login_sessions (
  id               TEXT PRIMARY KEY,
  status           TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  requester_ip     TEXT,
  requester_device TEXT,
  username         TEXT,
  role             TEXT,
  user_json        JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at       TIMESTAMPTZ NOT NULL,
  consumed_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_qr_login_sessions_expires_at ON qr_login_sessions(expires_at);
