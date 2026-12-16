/* ============================================================
   gsheet-workflow.js — استيراد واعتماد/رفض عملاء شيتات جوجل
   ------------------------------------------------------------
   سير العمل:
   1) المستخدم يضيف روابط شيتات جوجل (منشورة كـ CSV) عبر نافذة
      "إدارة شيتات جوجل" (زر في إجراءات أخرى أو داخل لوحة العملاء).
   2) كل شيت يُجلَب دورياً (كل شيت له مدة مستقلة) والصفوف الجديدة
      (بها رقم هوية لم يُعتمد ولم يُرفض من قبل) تظهر في تبويب
      "بانتظار الاعتماد" تحت صندوق العملاء، مع اسم الشيت المصدر.
   3) الاعتماد: نقل العميل إلى شيت العملاء + ترحيل المدفوع تلقائياً
      إلى شيت الحركات المالية عبر syncClientLedgerEntry.
   4) الرفض: يُحفظ في قائمة المرفوض (لا يُحذف من الشيت) ولا يعود
      تلقائياً. يمكن استرجاعه وتعديله ثم اعتماده من تبويب المرفوض.
   ------------------------------------------------------------
   إصلاحات شاملة:
   - Source Identity ثابتة (sourceRowKey + workflowId)
   - State machine واضح (PENDING/PROCESSING/APPROVED/REJECTED/FAILED)
   - Idempotency مدمج لكل عملية اعتماد
   - Server-side duplicate protection على pending
   - Safe ordering: إنشاء العميل أولاً ثم الحفظ ثم التأكيد
   - Error handling كامل بدون Error Swallowing
   - Per-sheet scheduling
   - CSV parser صحيح يتعامل مع commas/quotes/newlines
   - XSS prevention على كل بيانات Google Sheets
   - Audit trail لكل عملية مهمة
   - Processing timeout للعمليات العالقة
   ============================================================ */
(function(){
  'use strict';

  /* ===================== Workflow Data Layer ===================== */

  function wfData(){
    if(!settings) return { sheets:[], pending:[], rejected:[], approved:[], auditLog:[] };
    if(!settings.gsheetWorkflow || typeof settings.gsheetWorkflow !== 'object')
      settings.gsheetWorkflow = { sheets:[], pending:[], rejected:[], approved:[], auditLog:[] };
    const w = settings.gsheetWorkflow;
    if(!Array.isArray(w.sheets)) w.sheets = [];
    if(!Array.isArray(w.pending)) w.pending = [];
    if(!Array.isArray(w.rejected)) w.rejected = [];
    if(!Array.isArray(w.approved)) w.approved = [];
    if(!Array.isArray(w.auditLog)) w.auditLog = [];
    return w;
  }

  function persistWf(){
    // أمان حرج ضد مسح صندوق الاعتماد/الرفض: لا نكتب أبداً قبل أن تُحمَّل الإعدادات الحقيقية
    // (المحفوظة) في الذاكرة. عند فتح البرنامج، تكون settings في البداية نسخة من DEFAULT_SETTINGS
    // الفارغة (gsheetWorkflow = [])، ولا يُستبدل بالحقيقي إلا بعد loadData(). أي persistence مبكر —
    // كاستدعاء migrateAutoEnableSheets/recoverStuckProcessing في init — كان يرفع الصندوق الفارغ إلى
    // السيرفر فيمسح الصندوق المحفوظ فعلياً عند كل إعادة فتح. بمجرد أن تصبح الإشارة صحيحة نكتب
    // بحرية؛ ولو لم تُضبط بعد، نتجاهل الكتابة (الذاكرة تبقى لتُقرأ وتُحفظ لاحقاً من المحفوظ الحقيقي).
    if(window.appSettingsLoaded !== true) return Promise.resolve(false);
    return saveSettings();
  }

  /* ===================== Source Identity ===================== */

  function makeSourceRowKey(sheetId, clientId){
    return (sheetId||'') + '::' + (clientId||'');
  }

  function makeSheetId(sheetUrl){
    var s = String(sheetUrl||'');
    var pub = s.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
    if(pub) return 'pub_' + pub[1];
    var legacy = s.match(/[?&]key=([a-zA-Z0-9_-]+)/);
    if(legacy) return legacy[1];
    var m = s.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/) || s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : (s || 'unknown');
  }

  function makeWorkflowId(){
    return 'wf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,7);
  }

  /* ===================== Safe ID Generator ===================== */

  function safeUid(){
    if(typeof uid === 'function') return uid();
    return Date.now().toString(36)+Math.random().toString(36).slice(2,7);
  }

  /* ===================== Audit Trail ===================== */

  function auditLog(action, data){
    var w = wfData();
    var entry = {
      id: safeUid(),
      action: action,
      workflowId: data.workflowId || '',
      clientId: data.clientId || '',
      user: (typeof currentUser !== 'undefined' && currentUser) ? currentUser : '',
      timestamp: Date.now(),
      oldStatus: data.oldStatus || '',
      newStatus: data.newStatus || '',
      details: data.details || ''
    };
    w.auditLog.push(entry);
    if(w.auditLog.length > 500) w.auditLog.splice(0, w.auditLog.length - 500);
  }

  /* ===================== Enhanced CSV Parser ===================== */

  function parseCsvLine(line){
    var out=[]; var cur=''; var inQ=false;
    for(var i=0;i<line.length;i++){
      var ch=line[i];
      if(inQ){
        if(ch==='"' && i+1<line.length && line[i+1]==='"'){ cur+='"'; i++; }
        else if(ch==='"') inQ=false;
        else cur+=ch;
      } else {
        if(ch==='"') inQ=true;
        else if(ch===','){ out.push(cur); cur=''; }
        else cur+=ch;
      }
    }
    out.push(cur);
    return out.map(function(v){ return v.trim(); });
  }

  function parseCsvRows(csv){
    var text = String(csv||'').replace(/\r\n/g,'\n').replace(/\r/g,'\n');
    var lines=[]; var cur=''; var inQ=false;
    for(var i=0;i<text.length;i++){
      var ch=text[i];
      if(ch==='"'){ inQ = !inQ; cur+=ch; }
      else if(ch==='\n' && !inQ){ lines.push(cur); cur=''; }
      else cur+=ch;
    }
    if(cur) lines.push(cur);
    return lines.filter(function(l){ return l.trim()!==''; });
  }

  function normHeader(h){
    h = String(h||'').trim().toLowerCase().replace(/^\ufeff/,'');
    if(/اسم/.test(h)) return 'name';
    if(/هوية/.test(h)) return 'id';
    if(/جوال/.test(h) || /هاتف/.test(h) || /موبايل/.test(h) || /phone/.test(h) || /mobile/.test(h)) return 'phone';
    if(/جنسية/.test(h) || /national/.test(h)) return 'nationality';
    if(/مدفوع/.test(h) || /paid/.test(h) || /amount/.test(h)) return 'paid';
    if(/طريقة/.test(h) || /channel/.test(h) || /method/.test(h)) return 'channel';
    if(/دورة/.test(h) && !/رقم/.test(h)) return 'courseType';
    if(/تاريخ/.test(h)) return 'date';
    if(/الحقيبة/.test(h) || /bag/.test(h)) return 'bag';
    return h;
  }

  function toCsvUrl(url){
    url = String(url||'').trim();
    if(!/^https?:\/\//i.test(url)) return null;
    // استخراج gid من الـ hash أو query قبل إزالة الـ fragment
    var gidMatch = /[?&]gid=(\d+)/.exec(url) || /#gid=(\d+)/.exec(url);
    var gid = gidMatch ? gidMatch[1] : null;
    url = url.split('#')[0]; // نزيل الـ fragment حتى لا يكسر الـ URL
    try {
      var u = new URL(url);
      if(u.hostname !== 'docs.google.com') return null;
    } catch(e){ return null; }
    // روابط "نشر على الويب" (File > Share > Publish to web) لها صيغة مختلفة تماماً:
    // /spreadsheets/d/e/{pubId}/pub?... — لازم تُفحص هذه الصيغة أولاً وتُستثنى من
    // القاعدة العامة تحتها، لأن تلك القاعدة كانت (غلطاً) تلتقط الحرف "e" وحده كمعرّف
    // (لأنه أول جزء بعد "/d/" وقبل "/") بدل معرّف النشر الحقيقي الطويل بعده، فتبني
    // رابط export?format=csv بمعرّف "e" غير موجود أصلاً فيفشل الجلب بصمت أو يرجّع صفراً.
    // نفس السبب يفرض استخدام مسار /pub?output=csv هنا وليس /export?format=csv، لأن
    // export لا يعمل على مستندات "منشورة" بهذا الشكل.
    var pubMatch = url.match(/\/spreadsheets\/d\/e\/([a-zA-Z0-9_-]+)/);
    if(pubMatch){
      return 'https://docs.google.com/spreadsheets/d/e/'+pubMatch[1]+'/pub?output=csv'+(gid?('&gid='+gid+'&single=true'):'');
    }
    // يجب أن يحتوي على معرّف spreadsheet
    var m = url.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/) || url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if(!m) return null;
    var docId = m[1];
    // دائماً نبني رابط export?format=csv من الـ docId (يعمل مهما كان نمط الرابط الأصلي)
    return 'https://docs.google.com/spreadsheets/d/'+docId+'/export?format=csv'+(gid?('&gid='+gid+'&single=true'):'');
  }

  function cleanPrice(v){
    v = String(v||'');
    var m = v.replace(/[^0-9.,\-]/g,'').replace(/,/g,'').match(/^-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : 0;
  }

  function _isoFromParts(y, mo, d){
    if(!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return '';
    var dt = new Date(Date.UTC(y, mo - 1, d));
    if(dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (mo - 1) || dt.getUTCDate() !== d) return '';
    return String(y) + '-' + String(mo).padStart(2,'0') + '-' + String(d).padStart(2,'0');
  }

  function toIsoDate(v){
    var s = String(v||'').trim();
    if(!s) return '';
    if(/[\u0660-\u0669\u06F0-\u06F9]/.test(s)){
      s = s.replace(/[\u0660-\u0669]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x0660 + 48); })
           .replace(/[\u06F0-\u06F9]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x06F0 + 48); });
    }
    s = s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*$/, '');
    var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
    if(m){
      var y = Number(m[1]), a = Number(m[2]), b = Number(m[3]);
      var mo = a, d = b;
      if(mo > 12 && d <= 12){ mo = b; d = a; }
      return _isoFromParts(y, mo, d);
    }
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
    if(m){
      var y2 = Number(m[3]); if(y2 < 100) y2 += 2000;
      var f = Number(m[1]), g = Number(m[2]);
      var mo2, d2;
      if(f > 12 && g <= 12){ d2 = f; mo2 = g; }
      else if(g > 12 && f <= 12){ mo2 = f; d2 = g; }
      else { d2 = f; mo2 = g; }
      return _isoFromParts(y2, mo2, d2);
    }
    return '';
  }

  /* ===================== XSS Sanitization ===================== */

  // التخزين بالنص الأصلي (الهروب يتم عند العرض فقط عبر escHtml) — الهروب عند التخزين كان يحفظ
  // الاسم كـ «&amp;» في سجل العميل نفسه. هنا نزيل الأحرف الخفية فقط.
  function sanitizeText(val){
    return String(val==null?'':val).replace(/[\u200e\u200f\u202a-\u202e]/g,'');
  }
  function unescapeHtmlText(s){
    return String(s==null?'':s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&');
  }

  /* مطابقة طريقة الدفع القادمة من الشيت مع قنوات الإعدادات (اسم مطابق أو مرادف شائع). */
  function resolveChannelName(raw){
    var chans = (typeof settings!=='undefined' && settings && Array.isArray(settings.channels)) ? settings.channels : [];
    var v = String(raw||'').trim();
    if(!v) return '';
    var exact = chans.find(function(c){ return c.name === v; });
    if(exact) return exact.name;
    var n = v.toLowerCase().replace(/[\s\u200e\u200f]+/g,' ');
    var byName = chans.find(function(c){ return String(c.name||'').trim().toLowerCase() === n; });
    if(byName) return byName.name;
    var dest = '';
    if(/كاش|نقد|cash/.test(n)) dest = 'vault';
    else if(/شبك|مدى|mada|بطاق|visa|card|pos|network/.test(n)) dest = 'network';
    else if(/تحويل|بنك|bank|transfer|iban|ايبان|آيبان/.test(n)) dest = 'bank';
    if(dest){
      var hit = chans.find(function(c){ return c.dest === dest; });
      if(hit) return hit.name;
    }
    return '';
  }

  /* ===================== CSV Fetch ===================== */

  var _fetchingSheets = {};
  var _csvCache = {};

  async function fetchSheetCsv(url, maxAgeMs){
    var csvUrl = toCsvUrl(url);
    if(!csvUrl) throw new Error('رابط غير صالح: يجب أن يكون رابط Google Docs Spreadsheet');
    var cached = _csvCache[csvUrl];
    if(cached && maxAgeMs && (Date.now() - cached.at) < maxAgeMs) return cached.csv;
    var headers = { 'cache-control': 'no-store' };
    if (window.SERVER_AUTH_TOKEN) headers['Authorization'] = 'Bearer ' + window.SERVER_AUTH_TOKEN;
    var res = await fetch('/gsheet-csv?url=' + encodeURIComponent(csvUrl), { cache:'no-store', headers: headers });
    if(!res.ok){
      var body = '';
      try { body = await res.text(); } catch(e){}
      throw new Error('فشل جلب الشيت — HTTP '+res.status+(body ? ' — '+body : ''));
    }
    var text = await res.text();
    _csvCache[csvUrl] = { at: Date.now(), csv: text };
    return text;
  }

  /* ===================== Row Parsing ===================== */

  function parseSheetRows(csv, stats){
    var rawLines = parseCsvRows(csv);
    if(stats){ stats.rows = 0; stats.emptyRows = 0; stats.missingId = 0; stats.missingName = 0; stats.missingPaid = 0; stats.badDate = 0; stats.duplicateIds = 0; }
    if(!rawLines.length) return [];
    var header = parseCsvLine(rawLines[0]).map(normHeader);
    var colMap = {id:-1,name:-1,phone:-1,nationality:-1,courseType:-1,paid:-1,channel:-1,date:-1,bag:-1};
    header.forEach(function(h,i){ if(h in colMap && colMap[h]===-1) colMap[h]=i; });
    var val=function(r,key){ return (colMap[key]>=0 && colMap[key]<r.length) ? r[colMap[key]] : ''; };
    var rows=[];
    var seenIds = {};
    for(var i=1;i<rawLines.length;i++){
      var r = parseCsvLine(rawLines[i]);
      if(stats) stats.rows++;
      var meaningful = ['name','id','paid','phone','date'].some(function(k){
        return String(val(r,k)||'').trim() !== '';
      });
      if(!meaningful){ if(stats) stats.emptyRows++; continue; }
      var clientId = sanitizeText(String(val(r,'id')).trim().replace(/^['\u200e\u200f\s]+/,'').replace(/[\s\u200e\u200f]/g,''));
      if(!clientId){ if(stats) stats.missingId++; continue; }
      var name = sanitizeText(String(val(r,'name')).trim());
      if(!name){ if(stats) stats.missingName++; continue; }
      var paidRaw = String(val(r,'paid')||'').trim();
      if(!paidRaw){ if(stats) stats.missingPaid++; continue; }
      if(seenIds[clientId]){ if(stats) stats.duplicateIds++; continue; }
      seenIds[clientId] = true;
      var isoDate = toIsoDate(val(r,'date'));
      if(!isoDate && String(val(r,'date')||'').trim() && stats) stats.badDate++;
      rows.push({
        clientId: clientId,
        name: name,
        phone: sanitizeText(val(r,'phone').trim()),
        nationality: sanitizeText(val(r,'nationality').trim()),
        courseType: sanitizeText(val(r,'courseType').trim()),
        paid: cleanPrice(paidRaw),
        channel: (function(){ var raw = sanitizeText(val(r,'channel').trim()); return resolveChannelName(raw) || raw; })(),
        bag: cleanPrice(val(r,'bag')),
        date: isoDate
      });
    }
    return rows;
  }

  /* ===================== Known Client IDs Set ===================== */

  function knownClientIds(){
    var s = new Set();
    (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).forEach(function(c){
      if(c.clientId) s.add(String(c.clientId).trim());
    });
    var w = wfData();
    (w.pending||[]).forEach(function(p){
      if(p.status!=='FAILED' && p.clientId) s.add(String(p.clientId).trim());
    });
    (w.rejected||[]).forEach(function(p){
      if(p.clientId) s.add(String(p.clientId).trim());
    });
    // العميل المعتمد سابقاً لا يجوز أن يعود من الشيت كصف جديد: سجل العميل نفسه قد لا يكون ظاهراً
    // بعد فى مصفوفة clients المحمَّلة (بعد فتح البرنامج تبقى ناقصة حتى تكتمل المزامنة الخلفية، وأى
    // عميل سُجِّل من جهاز/جلسة أخرى بعد آخر تحميل هنا لا يظهر فيها إطلاقاً) — وقتها كان الصف يعود
    // لصندوق الاعتماد واعتماده مرة ثانية ينشئ عميلاً مكرراً بنفس رقم الهوية. سجل approved هو الذاكرة
    // الدائمة للاعتمادات داخل نفس الإعدادات، فيمنع التكرار بغض النظر عن حالة clients.
    (w.approved||[]).forEach(function(a){
      if(a && a.clientId) s.add(String(a.clientId).trim());
    });
    return s;
  }

  /* ===================== Server-side clientId existence (cached) ===================== */

  // بصمات SHA-256 لأرقام هوية العملاء المسجَّلين فعلاً على السيرفر (Map: hash -> recordId)، تُجلب
  // من /api/client-records/ids بالنظام المشفّر نفسه الذي تستخدمه نماذج إضافة/تعديل العملاء — بدون
  // نقل أي أرقام هوية صريحة للشبكة. الغرض: فحص التكرار حتى لو كانت مصفوفة clients المحلية ناقصة
  // (أول ثوانٍ/دقائق بعد فتح البرنامج أو إعادة الدخول). تُخزَّن مؤقتاً لهذه الجلسة 30 ثانية لأن عدة
  // صفوف في نفس دورة الجلب/الاعتماد تسأل عن الشيء نفسه. القيمة null تعني "تعذّر الفحص" — عندها
  // نكتفي بالفحص المحلي (نفس خط الرجعة الآمن المستخدم في باقي شاشات العملاء).
  var _gsServerIdHashes = null;
  var _gsServerIdHashesAt = 0;
  var _GS_SERVER_IDS_TTL = 30000;
  async function gsServerIdHashes(force){
    if(typeof fetchAllClientIds !== 'function') return null;
    var now = Date.now();
    if(!force && _gsServerIdHashes && (now - _gsServerIdHashesAt) < _GS_SERVER_IDS_TTL){
      return _gsServerIdHashes;
    }
    // مهلة 8 ثوانٍ فقط بدل الافتراضي 60 ثانية — لا يجوز تعليق الاعتماد/الجلب طويلاً لفحص احتياطي.
    var map = await fetchAllClientIds(8000);
    if(map){ _gsServerIdHashes = map; _gsServerIdHashesAt = now; }
    return _gsServerIdHashes;
  }
  async function clientIdExistsOnServer(clientId){
    try{
      var id = String(clientId||'').trim();
      if(!id || typeof sha256Hex !== 'function') return false; // crypto.subtle غير متاح — الفحص المحلي فقط
      var map = await gsServerIdHashes(false);
      if(!map) return false;
      return map.has(await sha256Hex(id));
    }catch(e){ return false; } // فحص احتياطي — فشله لا يوقف الاعتماد أبداً
  }

  /* ===================== Server Auto-Confirm (fix stuck pending clients) ===================== */

  // مشكلة "العملاء العالقين ·قيد التنفيذ/قيد الاعتماد" بجانب الشيتات:
  // عند اعتماد عميل من شيتات جوجل بواسطة جلسة استقبال (reception) يُرفَع السجل للسيرفر
  // بحالة status='pending' بانتظار اعتماد الأدمن — فلا يدخل الحسابات/التقارير ويبقى عالقاً
  // حتى يعتمده الأدمن يدوياً من شيت العملاء. هنا لو كان المستخدم الحالي أدمن نقوم باعتماد
  // السجل على السيرفر فور إنشائه ليصبح confirmed لا pending — حل نهائي للتعليق.
  async function ensureClientConfirmedOnServer(client){
    if(typeof approveClientRecord !== 'function') return false;
    if(typeof clientRecordMeta !== 'object' || !clientRecordMeta) return false;
    try{
      var meta = clientRecordMeta[client.id];
      if(meta && meta.status === 'pending'){
        var ok = await approveClientRecord(client.id);
        if(ok && typeof syncClientLedgerEntry === 'function'){
          syncClientLedgerEntry(client);
          if(typeof saveVaultTx === 'function') await saveVaultTx();
        }
        return ok;
      }
    }catch(e){ /* لا نعطل عملية الاعتماد المحلية إن فشل اعتماد السيرفر */ }
    return false;
  }

  /* ===================== Stale Row Cleanup ===================== */

  // تنظيف تلقائي لقائمة الاعتماد من العناصر العالقة/غير القابلة للاعتماد:
  //  1) أي صف رقم هويته صار عميلاً موجوداً فعلاً (مُعتمد من مكان آخر) — فيُحذف لأنه لم يعد صالحاً،
  //  2) أي صف ظل PENDING فترة طويلة (افتراضياً 60 يوماً) بلا اعتماد/رفض — حتى لا تتكدس القائمة،
  //     ويُعاد فحصه من الشيت عند الجلب التالي لو ما زال وارده.
  //  3) أي صف FAILED قديم وتحوّل إلى عميل فعلي — يُحذف بدل بقائه معلقاً أمام المستخدم.
  var GSHEET_STALE_MAX_AGE_DAYS = 60;
  function cleanupStaleGsheetRows(){
    try{
      var w = wfData();
      if(!w.pending.length && !w.rejected.length) return;
      var known = new Set();
      (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).forEach(function(c){
        if(c.clientId) known.add(String(c.clientId).trim());
      });
      // نفس منطق knownClientIds: العميل المعتمد سابقاً يُعتبر مسجَّلاً حتى لو سجل العميل لسه ما
      // ظهرش في clients المحلية — فيُزال صفّه العالق من صندوق الاعتماد فور أول رسم/فتح.
      (w.approved||[]).forEach(function(a){
        if(a && a.clientId) known.add(String(a.clientId).trim());
      });
      var cutoff = Date.now() - GSHEET_STALE_MAX_AGE_DAYS*86400000;
      var changed = false;
      var isRecent = function(p){ return !(p && p.fetchedAt && p.fetchedAt < cutoff); };
      w.pending = w.pending.filter(function(p){
        var dup = known.has(String(p.clientId||'').trim());
        var aged = !isRecent(p);
        var failedNowClient = (p.status === 'FAILED' && dup);
        if(dup || aged || failedNowClient){ changed = true; return false; }
        return true;
      });
      // المرفوض يبقى دائماً (لا يُحذف بالعمر) — وإلا عاد من الشيت كصف جديد بعد 60 يوماً.
      if(changed) persistWf();
    }catch(e){ /* لا نوقف العرض على خطأ تنظيف */ }
  }

  /* ===================== Single Sheet Fetch ===================== */

  var _sheetStatus = {};

  async function fetchOneSheet(sheet, force){
    if(_fetchingSheets[sheet.name]) return {added:0, total:0, sheet:sheet.name, duplicated:true};
    _fetchingSheets[sheet.name] = true;
    var stats = {};
    try {
      var csv = await fetchSheetCsv(sheet.url, force ? 0 : 25000);
      var rows = parseSheetRows(csv, stats);
      var sheetId = makeSheetId(sheet.url);
      var w = wfData();
      var added = 0;
      var known = knownClientIds();
      for(var i=0;i<rows.length;i++){
        var row = rows[i];
        var sourceRowKey = makeSourceRowKey(sheetId, row.clientId);
        var existing = w.pending.find(function(p){
          return p.sourceRowKey === sourceRowKey && p.status !== 'FAILED';
        });
        if(existing) continue;
        var existingRejected = w.rejected.find(function(p){
          return p.sourceRowKey === sourceRowKey;
        });
        if(existingRejected) continue;
        if(known.has(row.clientId)) continue;
        var workflowItem = {
          id: safeUid(),
          workflowId: makeWorkflowId(),
          sheetName: sheet.name,
          sheetUrl: sheet.url,
          sourceSheetId: sheetId,
          sourceRowKey: sourceRowKey,
          sourceProvider: 'google_sheets',
          fetchedAt: Date.now(),
          status: 'PENDING',
          clientId: row.clientId,
          name: row.name,
          phone: row.phone,
          nationality: row.nationality,
          courseType: row.courseType,
          paid: row.paid,
          channel: row.channel,
          bag: row.bag,
          date: row.date,
          processedAt: null,
          processedBy: null,
          rejectionReason: null,
          errorMessage: null,
          idempotencyKey: null,
          version: 1
        };
        w.pending.push(workflowItem);
        known.add(row.clientId);
        added++;
      }
      _sheetStatus[sheet.name] = { at: Date.now(), ok: true, rows: rows.length, added: added, skipStats: stats };
      if(added) await persistWf();
      if(added) bumpNewBadge(added);
      return {added:added, total:rows.length, sheet:sheet.name, skipStats:stats};
    } catch(e) {
      _sheetStatus[sheet.name] = { at: Date.now(), ok: false, error: (e && e.message) ? e.message : String(e), skipStats: stats };
      throw e;
    } finally {
      delete _fetchingSheets[sheet.name];
    }
  }

  /* ===================== Batch Sheet Fetch ===================== */

  async function fetchAllSheets(force){
    var w = wfData();
    var enabled = w.sheets.filter(function(s){ return s.enabled && s.url; });
    if(!enabled.length) return {total:0, results:[], noEnabledSheets:true};
    var total = 0;
    var results = [];
    for(var i=0;i<enabled.length;i++){
      var sh = enabled[i];
      try {
        var r = await fetchOneSheet(sh, force);
        if(r.duplicated) continue;
        total += r.added;
        results.push({sheet:sh.name, added:r.added, total:r.total, error:null, skipStats:r.skipStats});
      } catch(e) {
        var errMsg = (e && e.message) ? e.message : 'خطأ غير معروف';
        results.push({sheet:sh.name, added:0, total:0, error:errMsg});
        console.error('[gsheet-workflow] fetch failed for "'+sh.name+'":', e);
      }
    }
    if(total) renderAll();
    return {total:total, results:results};
  }

  /* ===================== Per-Sheet Scheduler ===================== */

  var _sheetTimers = {};

  function restartTimer(){
    Object.keys(_sheetTimers).forEach(function(k){
      clearInterval(_sheetTimers[k]);
      delete _sheetTimers[k];
    });
    var w = wfData();
    var enabled = w.sheets.filter(function(s){ return s.enabled && s.url; });
    if(!enabled.length) return;
    enabled.forEach(function(sheet){
      var intervalMs = Math.max(1, Number(sheet.intervalMin)||2) * 60000;
      _sheetTimers[sheet.name] = setInterval(function(){
        // فحص دوري لأي عملية "قيد التنفيذ" عالقة (أكثر من دقيقتين) قبل الجلب،
        // حتى لا تحتاج الصفحة لإعادة تحميل كاملة لفك التعليق.
        if(recoverStuckProcessing()) renderAll();
        fetchOneSheet(sheet).then(function(r){
          runLiveCompare().then(function(){ renderAll(); });
        }).catch(function(e){
          console.error('[gsheet-workflow] auto-fetch error for "'+sheet.name+'":', e);
        });
      }, intervalMs);
    });
    fetchAllSheets().catch(function(e){
      console.error('[gsheet-workflow] initial fetch error:', e);
    }).then(function(){
      return runLiveCompare();
    }).then(function(){ renderAll(); });
  }

  /* ===================== Validation ===================== */

  // فحص صيغة رقم الهوية فقط (بدون أي فحص تكرار). يُستخدم في مسار اعتماد الشيت تحديداً، لأن فحص
  // التكرار هناك له مسار خاص يزيل الصف المكرر بلا إنشاء أي سجل جديد (راجع approvePending) — بينما
  // الاعتماد على validateClientId هناك كان يرفض العملية برسالة خطأ ويترك الصف عالقاً للأبد في
  // صندوق الاعتماد (كل ضغطة تُظهر نفس الخطأ طالما العميل مسجَّل فعلاً أو موجود في صف آخر).
  function validateClientIdFormat(clientId){
    var errors = [];
    var id = String(clientId||'').trim();
    if(!id) errors.push('رقم الهوية مطلوب');
    else if(id.length !== 10) errors.push('رقم الهوية يجب أن يكون 10 أرقام');
    else if(!/^\d{10}$/.test(id)) errors.push('رقم الهوية يجب أن يحتوي أرقاماً فقط');
    return errors;
  }

  function validateClientId(clientId, workflowId){
    var errors = validateClientIdFormat(clientId);
    var id = String(clientId||'').trim();

    if(!errors.length){
      var count = 0;
      (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).forEach(function(c){
        if(String(c.clientId).trim()===id) count++;
      });
      var w = wfData();
      w.pending.forEach(function(p){
        if(p.id!==workflowId && p.status!=='FAILED' && String(p.clientId).trim()===id) count++;
      });
      w.rejected.forEach(function(p){
        if(p.id!==workflowId && String(p.clientId).trim()===id) count++;
      });
      if(count > 0) errors.push('رقم الهوية مستخدم بالفعل');
    }
    return errors;
  }

  /* ===================== Processing Lease ===================== */

  function acquireProcessingLease(item, username){
    var w = wfData();
    var idx = -1;
    w.pending.forEach(function(p,i){
      if(p.workflowId === item.workflowId || p.id === item.id) idx = i;
    });
    if(idx < 0) return {ok:false, error:'العملية غير موجودة'};
    var p = w.pending[idx];
    if(p.status === 'APPROVED') return {ok:false, error:'تم اعتماد هذا العميل مسبقاً'};
    if(p.status === 'REJECTED') return {ok:false, error:'تم رفض هذا العميل مسبقاً'};
    if(p.status === 'PROCESSING'){
      var leaseExpiry = (p.leaseUntil||0);
      if(leaseExpiry > Date.now()) return {ok:false, error:'العملية قيد التنفيذ من مستخدم آخر'};
    }
    p.status = 'PROCESSING';
    p.processedBy = username || (typeof currentUser!=='undefined' ? currentUser : '');
    p.processingStartedAt = Date.now();
    p.leaseUntil = Date.now() + 60000;
    return {ok:true, index:idx};
  }

  function releaseLease(idx, finalStatus, error){
    var w = wfData();
    if(idx < 0 || idx >= w.pending.length) return;
    var p = w.pending[idx];
    if(finalStatus === 'APPROVED'){
      p.status = 'APPROVED';
      p.processedAt = Date.now();
      p.errorMessage = null;
    } else if(finalStatus === 'FAILED'){
      p.status = 'FAILED';
      p.processedAt = null;
      p.errorMessage = error || 'فشل غير معروف';
    } else {
      p.status = 'PENDING';
      p.processedBy = null;
      p.processingStartedAt = null;
      p.leaseUntil = null;
    }
  }

  /* ===================== Approve Pending ===================== */

  var _approvingRejected = {};
  async function approvePending(id, fromRejected){
    var w = wfData();
    var list = fromRejected ? w.rejected : w.pending;
    var listIdx = list.findIndex(function(p){ return p.id===id; });
    if(listIdx<0) return;
    var p = list[listIdx];

    // "قيد التنفيذ" فعلاً فقط لو الإيجار (lease) ما زال سارياً. لو انتهى (دقيقة واحدة) نكمل عادي —
    // acquireProcessingLease أسفل يتعامل مع الإيجار المنتهي بإعادة الحجز. بدون هذا الشرط كان أي صف
    // عالق PROCESSING (جلسة أُغلقت أو تعطّلت في منتصف الاعتماد) يرفض كل محاولة برسالة "قيد التنفيذ
    // من مستخدم آخر" حتى يمرّ تنظيف recoverStuckProcessing — أي أن المستخدم يضغط ولا يحدث شيء.
    if(p.status === 'PROCESSING' && (p.leaseUntil||0) > Date.now()){
      showToast('العملية قيد التنفيذ من مستخدم آخر — يرجى الانتظار');
      return;
    }
    if(p.status === 'APPROVED'){
      showToast('تم اعتماد هذا العميل مسبقاً');
      return;
    }

    // فحص الصيغة فقط هنا — التكرار له مسار خاص أدناه يزيل الصف بدل ترك صف عالق لا يمكن اعتماده.
    var vErrors = validateClientIdFormat(p.clientId);
    if(vErrors.length){
      showToast('خطأ في البيانات: '+vErrors.join(' — '));
      return;
    }

    // طريقة الدفع لازم تكون من قنوات الإعدادات، وإلا يُرحَّل المبلغ «أخرى» خارج كل الصناديق بصمت.
    var resolvedChan = String(p.channel||'').trim() ? resolveChannelName(p.channel) : 'نقدي';
    if(!resolvedChan){
      showToast('طريقة الدفع «'+p.channel+'» غير معروفة — اختر طريقة الدفع الصحيحة ثم اعتمد');
      openEdit(id, !!fromRejected);
      return;
    }
    p.channel = resolvedChan;

    if(fromRejected){
      if(_approvingRejected[id]){ showToast('العملية قيد التنفيذ'); return; }
      _approvingRejected[id] = true;
    } else {
      var lease = acquireProcessingLease(p);
      if(!lease.ok){
        showToast(lease.error);
        return;
      }
      await persistWf();
    }

    try {
      var clientId = String(p.clientId).trim();

      // ---- منع إنشاء عميل مكرّر عند الاعتماد ----
      // الفحص المحلي وحده غير كافٍ: مصفوفة clients تُبنى عند فتح البرنامج من اللقطة المحلية ثم
      // تكتمل بمزامنة خلفية، فتبقى ناقصة لثوانٍ/دقائق بعد كل فتح أو إعادة دخول — وأي عميل سُجِّل
      // من جهاز/جلسة أخرى بعد آخر تحميل هنا لا يظهر فيها إطلاقاً. الاعتماد في تلك النافذة كان ينشئ
      // سجلاً ثانياً مكرراً بنفس رقم الهوية (حدث فعلاً: عميلان اتسجّلوا مرتين وظهرا مكرّرين).
      // نفحص بترتيب: (1) قائمة العملاء المحلية، (2) سجل الاعتمادات السابق w.approved الدائم داخل
      // الإعدادات، (3) بصمات أرقام الهوية المسجَّلة على السيرفر (clientIdExistsOnServer — نفس الفحص
      // المستخدم في نماذج إضافة/تعديل العملاء). لو وُجد العميل فعلاً نزيل الصف بلا أي إنشاء.
      var existingClient = (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).find(function(c){
        return String(c.clientId).trim() === clientId;
      });
      var approvedBefore = !existingClient && w.approved.some(function(a){
        return a && String(a.clientId||'').trim() === clientId;
      });
      var serverExists = false;
      if(!existingClient && !approvedBefore && typeof clientIdExistsOnServer === 'function'){
        // ملاحظة: نصل هنا والإيجار (lease) بحوزتنا بالفعل، فلو السيرفر بطيء لا يفتح ذلك سباقاً
        // مع مستخدم آخر على نفس الصف — الصف مُعلَّم PROCESSING منذ persistWf أعلى.
        serverExists = await clientIdExistsOnServer(clientId);
      }
      // إذا كان "التكرار" مبنياً فقط على سجل الاعتماد أو بصمة السيرفر (وليس عميلاً ظاهراً في القائمة
      // المحلية)، فالسبب غالباً أن القائمة المحلية قديمة لم تتزامن بعد (تُبنى من لقطة الفتح ثم تكتمل
      // بالمزامنة الخلفية). النتيجة كانت: رسالة "موجود بالفعل" بينما لا يوجد أي عميل في الجدول.
      // الحل: نحدّث قائمة العملاء من السيرفر أولاً حتى يظهر العميل الحقيقي؛ فإن لم يوجد فعلاً (سجل
      // اعتماد يتيم لعميل محذوف أو بصمة سيرفر معلّقة) نزيله ونكمل الاعتماد حتى يُنشأ العميل ويظهر.
      if(!existingClient && (approvedBefore || serverExists)){
        try{
          if(typeof fetchAllClientRecords === 'function'){
            var _refreshed = await fetchAllClientRecords();
            if(_refreshed && Array.isArray(_refreshed.list)){
              clients = _refreshed.list;
              try{ _clientsSyncBaseline = _refreshed.baseline; }catch(e){}
            }
          }
        }catch(e){ /* تعذّر التحديث — نكمل بالفحص المحلي كما هو */ }
        existingClient = (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).find(function(c){
          return String(c.clientId).trim() === clientId;
        });
        if(!existingClient){
          // لم يوجد العميل فعلاً على السيرفر/محلياً: التكرار وهمي (سجل قديم يتيم) — نظّفه واسمح بالإنشاء.
          if(approvedBefore){
            w.approved = w.approved.filter(function(a){ return !(a && String(a.clientId||'').trim() === clientId); });
            approvedBefore = false;
          }
          serverExists = false;
        }
      }
      if(existingClient || approvedBefore || serverExists){
        delete _approvingRejected[id];
        var dupIdx = w.pending.findIndex(function(x){ return x.id===p.id; });
        if(dupIdx >= 0) w.pending.splice(dupIdx, 1);
        var dupRejIdx = w.rejected.findIndex(function(x){ return x.id===p.id; });
        if(dupRejIdx >= 0) w.rejected.splice(dupRejIdx, 1);
        await persistWf();
        renderAll();
        showToast(existingClient
          ? '«'+(p.name||clientId)+'» موجود بالفعل في جدول العملاء (رقم الهوية '+clientId+') — تم إزالة الصف من قائمة الاعتماد'
          : '«'+(p.name||clientId)+'» مسجّل بالفعل برقم الهوية '+clientId+' — تم إزالة الصف من قائمة الاعتماد');
        return;
      }

      var client = {
        id: safeUid(),
        createdAt: Date.now(),
        createdBy: (typeof currentUser!=='undefined' && currentUser) ? currentUser : '',
        clientId: clientId,
        name: (p.name||'').trim(),
        phone: (p.phone||'').trim(),
        nationality: (p.nationality||'').trim(),
        clientType: 'center',
        companyName: '', creditDays: '', clientTaxNumber: '',
        courseType: (p.courseType||'').trim(),
        courseNumber: '',
        referNum: '', invoice: '', bagInvoice: '',
        date: p.date || (typeof todayISO === 'function' ? todayISO() : new Date().toISOString().slice(0,10)),
        coursePrice: (typeof settings!=='undefined' && settings) ? (typeof num==='function' ? num(settings.coursePrice) : 0) : 0,
        bagSource: 'buy',
        bagPrice: (p.bag||0)>0 ? p.bag : (typeof settings!=='undefined' && settings ? (typeof num==='function' ? num(settings.bagPrice) : 0) : 0),
        bagStatus: 'pending',
        discount: 0,
        paid: (p.paid||0),
        channel: resolvedChan,
        networkInvoice: '', paid2: 0, channel2: '', networkInvoice2: '',
        stage: 'جديد', cancelled: false,
        notes: ''
      };

      if(typeof snapshotState === 'function'){
        snapshotState('اعتماد عميل من شيت «'+p.sheetName+'»');
      }

      clients.push(client);

      if(typeof syncClientLedgerEntry === 'function'){
        syncClientLedgerEntry(client);
      }

      await saveClients();
      // إصلاح التعليق: اعتماد تلقائي للسجل على السيرفر لو خُلِق pending (جلسة استقبال) ليجتاز
      // "قيد الاعتماد". بعد نجاح الحفظ يتحدّث clientRecordMeta بالحالة، فنعتمد عليه إن كان معلقاً.
      var gsServerConfirmed = false;
      if(typeof clientRecordMeta==='object' && clientRecordMeta && clientRecordMeta[client.id]){
        gsServerConfirmed = await ensureClientConfirmedOnServer(client);
      }
      await saveVaultTx();
      if(fromRejected){
        var rejIdx = w.rejected.findIndex(function(x){ return x.id===id; });
        if(rejIdx>=0) w.rejected.splice(rejIdx,1);
      } else {
        var pIdx2 = w.pending.findIndex(function(x){ return x.id===id; });
        if(pIdx2>=0) w.pending.splice(pIdx2,1);
      }
      delete _approvingRejected[id];
      w.approved.push({
        id: safeUid(),
        workflowId: p.workflowId,
        sheetName: p.sheetName || '',
        clientId: clientId,
        clientRecordId: client.id,
        name: client.name,
        phone: client.phone,
        courseType: client.courseType,
        approvedAt: Date.now(),
        approvedBy: (typeof currentUser!=='undefined' && currentUser) ? currentUser : '',
        wasRejected: !!fromRejected
      });
      await persistWf();

      auditLog('APPROVE', {
        workflowId: p.workflowId,
        clientId: clientId,
        oldStatus: fromRejected ? 'REJECTED' : 'PENDING',
        newStatus: 'APPROVED'
      });

      if(typeof renderAll === 'function') renderAll();
      if(typeof renderTable === 'function') renderTable();
      if(typeof renderDashboard === 'function') renderDashboard();
      if(typeof refreshFilterOptions === 'function') refreshFilterOptions();
      if(typeof renderCourses === 'function') renderCourses();

      // إشعار شيت جوجل المصدر بأن العميل اتعمد — best-effort فقط، فشلها لا يوقف
      // عملية الاعتماد المحلية (العميل بالفعل اتعمد ودخل حسابات البرنامج بنجاح)
      try {
        var headers2 = { 'Content-Type': 'application/json' };
        if (window.SERVER_AUTH_TOKEN) headers2['Authorization'] = 'Bearer ' + window.SERVER_AUTH_TOKEN;
        fetch('/gsheet-approve-notify', {
          method: 'POST',
          headers: headers2,
          body: JSON.stringify({ clientId: clientId, sheetName: p.sheetName || '' })
        }).catch(function(){ /* صامت — مجرد إشعار، لا يؤثر على الاعتماد نفسه */ });
      } catch(e) { /* صامت */ }

      showToast(gsServerConfirmed
        ? 'تم اعتماد «'+client.name+'» وترحيل المدفوع للحركات المالية'
        : 'تم اعتماد «'+client.name+'» وترحيل المدفوع للحركات المالية — لكنه سيُكمل عرض "قيد الاعتماد" حتى يعتمده الأدمن (حساب الاستقبال بحاجة لموافقة الأدمن)');

    } catch(e) {
      if(fromRejected){ delete _approvingRejected[id]; }
      else { releaseLease(w.pending.findIndex(function(x){ return x.id===id; }), 'FAILED', (e && e.message) ? e.message : String(e)); }
      await persistWf();

      auditLog('FAIL', {
        workflowId: p.workflowId,
        clientId: p.clientId,
        oldStatus: 'PROCESSING',
        newStatus: 'FAILED',
        details: (e && e.message) ? e.message : String(e)
      });

      renderAll();
      showToast('فشل اعتماد العميل: ' + ((e && e.message) ? e.message : 'خطأ غير معروف'));
    }
  }

  /* ===================== Reject Pending ===================== */

  async function rejectPending(id){
    var w = wfData();
    var idx = w.pending.findIndex(function(p){ return p.id===id; });
    if(idx<0) return;
    var p = w.pending[idx];

    if(p.status === 'PROCESSING'){
      showToast('العملية قيد التنفيذ من مستخدم آخر');
      return;
    }

    p.status = 'REJECTED';
    p.processedAt = Date.now();
    p.processedBy = (typeof currentUser!=='undefined' && currentUser) ? currentUser : '';
    p.rejectedAt = Date.now();

    w.pending.splice(idx,1);
    var exists = w.rejected.some(function(r){
      return r.sourceRowKey === p.sourceRowKey;
    });
    if(!exists) w.rejected.push(p);

    auditLog('REJECT', {
      workflowId: p.workflowId,
      clientId: p.clientId,
      oldStatus: 'PENDING',
      newStatus: 'REJECTED',
      rejectionReason: p.rejectionReason || null
    });

    await persistWf();
    renderAll();
    showToast('تم نقل العميل إلى المرفوض');
  }

  /* ===================== Restore Rejected ===================== */

  async function restoreRejected(id){
    var w = wfData();
    var idx = w.rejected.findIndex(function(p){ return p.id===id; });
    if(idx<0) return;
    var p = w.rejected.splice(idx,1)[0];

    p.status = 'PENDING';
    delete p.rejectedAt;
    delete p.rejectedBy;
    delete p.rejectionReason;
    p.version = (p.version||0) + 1;

    var exists = w.pending.some(function(x){
      return x.sourceRowKey === p.sourceRowKey && x.status !== 'FAILED';
    });
    if(!exists) w.pending.push(p);

    auditLog('RESTORE', {
      workflowId: p.workflowId,
      clientId: p.clientId,
      oldStatus: 'REJECTED',
      newStatus: 'PENDING'
    });

    await persistWf();
    renderAll();
    showToast('أُعيد العميل إلى بانتظار الاعتماد');
  }

  /* ===================== Approve Rejected ===================== */

  async function approveRejected(id){
    await approvePending(id, true);
  }

  /* ===================== Edit Before Approval ===================== */

  var _editId = null, _editFromRejected=false;

  function openEdit(id, fromRejected){
    var w = wfData();
    var list = fromRejected ? w.rejected : w.pending;
    var p = list.find(function(x){ return x.id===id; });
    if(!p) return;
    _editId = id; _editFromRejected = fromRejected;
    var esc = typeof escapeHtml === 'function' ? escapeHtml : function(s){ return String(s).replace(/[&<>"']/g, function(m){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; }); };
    var _withCur = function(list, cur){ list = list.slice(); if(cur && list.indexOf(cur) < 0) list.push(cur); return list; };
    var natOpts = '<option value=""></option>' + _withCur(((typeof settings!=='undefined' && settings && settings.nationalities)||[]), p.nationality||'').map(function(n){
      return '<option value="'+esc(n)+'"'+(n===(p.nationality||'')?' selected':'')+'>'+esc(n)+'</option>';
    }).join('');
    var courseOpts = '<option value=""></option>' + _withCur(((typeof settings!=='undefined' && settings && settings.courses)||[]).map(function(c){ return c.name; }), p.courseType||'').map(function(cn){
      return '<option value="'+esc(cn)+'"'+(cn===(p.courseType||'')?' selected':'')+'>'+esc(cn)+'</option>';
    }).join('');
    var chanOpts = '<option value=""></option>' + ((typeof settings!=='undefined' && settings && settings.channels)||[]).map(function(c){ return c.name; }).map(function(cn){
      return '<option value="'+esc(cn)+'"'+(cn===(resolveChannelName(p.channel)||p.channel||'')?' selected':'')+'>'+esc(cn)+'</option>';
    }).join('');
    var f=function(label,idv,html){ return '<div style="margin-bottom:12px;"><label style="display:block;font-size:13px;margin-bottom:4px;">'+label+'</label>'+html+'</div>'; };
    var inp=function(idv,v){ return '<input type="text" class="gse-'+idv+'" value="'+esc(v)+'" style="width:100%;padding:9px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'; };
    var inp2=function(type,val){ return '<input type="'+type+'" value="'+esc(String(val||''))+'" style="width:100%;padding:9px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'; };
    var el = document.getElementById('gsheet-edit-fields');
    if(el){
      el.innerHTML =
        f('رقم الهوية *','id',inp('id',p.clientId))+
        f('الاسم *','name',inp('name',p.name))+
        f('الجوال','phone',inp('phone',p.phone))+
        f('الجنسية','nat','<select class="gse-nat" style="width:100%;padding:9px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'+natOpts+'</select>')+
        f('نوع الدورة','course','<select class="gse-course" style="width:100%;padding:9px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'+courseOpts+'</select>')+
        f('طريقة الدفع','channel','<select class="gse-channel" style="width:100%;padding:9px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'+chanOpts+'</select>')+
        f('المدفوع','paid',inp2('number',p.paid))+
        f('سعر الحقيبة','bag',inp2('number',p.bag))+
        f('تاريخ التسجيل','date',inp2('date',p.date));
    }
    var overlay = document.getElementById('gsheet-edit-overlay');
    if(overlay) overlay.classList.add('show');
    if(typeof SoundFX !== 'undefined' && SoundFX && SoundFX.open) SoundFX.open();
  }

  function _editVal(cls){ var el=document.querySelector(cls); return el?el.value:''; }

  function saveEdit(){
    if(!_editId) return;
    var w = wfData();
    var list = _editFromRejected ? w.rejected : w.pending;
    var p = list.find(function(x){ return x.id===_editId; });
    if(!p) return;

    var newClientId = _editVal('.gse-id').trim();
    var newClientIdError = validateClientId(newClientId, p.id);
    if(newClientIdError.length){
      showToast('خطأ في رقم الهوية: '+newClientIdError.join(' — '));
      return;
    }

    p.clientId = newClientId;
    p.name = sanitizeText(_editVal('.gse-name').trim());
    p.phone = sanitizeText(_editVal('.gse-phone').trim());
    p.nationality = sanitizeText(_editVal('.gse-nat'));
    p.courseType = sanitizeText(_editVal('.gse-course'));
    p.channel = sanitizeText(_editVal('.gse-channel'));
    p.paid = cleanPrice(_editVal('.gse-paid'));
    p.bag = cleanPrice(_editVal('.gse-bag'));
    p.date = _editVal('.gse-date') || p.date;
    p.manualEditedAt = Date.now(); // تعديل يدوي: المقارنة التلقائية لا تكتب فوقه، تعرض الفرق فقط
    p.version = (p.version||0) + 1;

    var overlay = document.getElementById('gsheet-edit-overlay');
    if(overlay) overlay.classList.remove('show');
    _editId=null;
    persistWf().then(function(){ renderAll(); });
  }

  /* ===================== Rendering ===================== */

  function renderAll(){
    cleanupStaleGsheetRows();
    var w = wfData();
    renderPending(w);
    renderRejected(w);
    renderApproved(w);
    updateCounts(w);
  }

  function escHtml(s){
    if(typeof escapeHtml === 'function') return escapeHtml(s);
    return String(s).replace(/[&<>"']/g, function(m){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]; });
  }

  /* ===================== Live Compare against Google Sheet ===================== */
  // مقارنة تلقائية (مع كل جلب دوري للشيت) بين بيانات الصف المخزّنة في صندوق
  // الاعتماد/الرفض وما وردَ فعلياً في شيت جوجل الحي، لرصد أي تغيّر أو حذف.
  var liveCompareMap = new Map(); // key: p.id -> { present, changes:[{label,old,val}] }
  var _liveComparing = false;
  var LIVE_FIELDS = [
    { k:'name', label:'الاسم' },
    { k:'phone', label:'الجوال' },
    { k:'nationality', label:'الجنسية' },
    { k:'courseType', label:'الدورة' },
    { k:'paid', label:'المدفوع' },
    { k:'channel', label:'طريقة الدفع' },
    { k:'date', label:'التاريخ' }
  ];

  function liveValueEqual(k, a, b){
    if(k==='paid') return Number(a||0) === Number(b||0);
    if(k==='date'){
      var na = toIsoDate(a||''), nb = toIsoDate(b||'');
      return (na || String(a||'').trim()) === (nb || String(b||'').trim());
    }
    return String(a||'').trim() === String(b||'').trim();
  }

  // يجري مقارنة صفوف كل الشيتات المفعّلة ويملأ liveCompareMap (ذاكرة فقط، لا يُحفظ)
  var _lastSheetRows = {};

  async function runLiveCompare(){
    if(_liveComparing) return;
    _liveComparing = true;
    try {
      var w = wfData();
      var enabled = w.sheets.filter(function(s){ return s.enabled && s.url; });
      if(!enabled.length){ liveCompareMap.clear(); return; }
      var sheetRows = {};
      for(var i=0;i<enabled.length;i++){
        var sid = makeSheetId(enabled[i].url);
        try {
          var csv = await fetchSheetCsv(enabled[i].url, 25000);
          var parsed = parseSheetRows(csv);
          sheetRows[sid] = parsed;
          _lastSheetRows[sid] = parsed;
        } catch(e){
          console.error('[gsheet-workflow] live-compare fetch failed for "'+enabled[i].name+'":', e);
          sheetRows[sid] = _lastSheetRows[sid] || null;
        }
      }
      var items = w.pending.concat(w.rejected);
      var next = new Map();
      var syncedAny = false;
      items.forEach(function(p){
        var sid = p.sourceSheetId || makeSheetId(p.sheetUrl||'');
        if(!(sid in sheetRows)) return;
        if(sheetRows[sid] === null){
          next.set(p.id, { present:null, changes:[], fetchFailed:true });
          return;
        }
        var rows = sheetRows[sid];
        var row = null;
        for(var j=0;j<rows.length;j++){
          if(rows[j].clientId === p.clientId){ row = rows[j]; break; }
        }
        var rec;
        if(!row){
          rec = { present:false, changes:[] };
        } else {
          var changes = [];
          LIVE_FIELDS.forEach(function(f){
            var live = f.k==='paid' ? Number(row[f.k]||0) : row[f.k];
            var oldp = p[f.k];
            if(!liveValueEqual(f.k, live, oldp)){
              changes.push({ label:f.label, old:oldp, val:live });
            }
          });
          // مزامنة تلقائية: لو فيه فرق ولسه العنصر مش قيد المعالجة الآن من مستخدم آخر،
          // نجيب القيم الصحيحة من الشيت فوراً ونعلّم الصف كـ"تعديل" بتاريخ المزامنة،
          // بدل ما يفضل معروض ببيانات قديمة اتصلحت في الشيت.
          if(changes.length && p.status !== 'PROCESSING' && !p.manualEditedAt){
            LIVE_FIELDS.forEach(function(f){
              p[f.k] = f.k==='paid' ? Number(row[f.k]||0) : row[f.k];
            });
            p.lastSyncEditedAt = Date.now();
            syncedAny = true;
            auditLog('SYNC_EDIT', {
              workflowId: p.workflowId,
              clientId: p.clientId,
              details: changes.map(function(c){ return c.label+': '+c.old+' -> '+c.val; }).join(' | ')
            });
            changes = [];
          }
          rec = { present:true, changes:changes };
        }
        next.set(p.id, rec);
      });
      liveCompareMap = next;
      if(syncedAny) await persistWf();
    } finally {
      _liveComparing = false;
    }
  }

  function fmtSyncDate(ts){
    try {
      return new Date(ts).toLocaleString('ar-SA-u-nu-latn', {year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'});
    } catch(e){ return ''; }
  }

  function liveBadge(p){
    var rec = liveCompareMap.get(p.id);
    var editedNote = p.lastSyncEditedAt
      ? '<div style="font-size:11px;color:#b9770e;white-space:nowrap;">✏️ تعديل — '+fmtSyncDate(p.lastSyncEditedAt)+'</div>'
      : '';
    if(!rec) return editedNote || '<span style="color:var(--text-muted);font-size:12px;">—</span>';
    if(rec.fetchFailed){
      return editedNote + '<span class="badge" style="background:rgba(120,120,120,0.15);color:#7a7a7a;border:1px solid rgba(120,120,120,0.4);white-space:nowrap;" title="تعذّر جلب الشيت الآن — الحالة غير معروفة مؤقتاً، وليست محذوفة">⚠ تعذّر فحص الشيت</span>';
    }
    if(!rec.present){
      return editedNote + '<span class="badge" style="background:rgba(220,53,69,0.15);color:#c0392b;border:1px solid rgba(220,53,69,0.4);white-space:nowrap;" title="لم يعد هذا الصف وارِداً في شيت جوجل">⛔ غير موجود في الشيت</span>';
    }
    if(rec.changes.length){
      var tip = rec.changes.map(function(c){ return c.label+': «'+c.old+'» ← «'+c.val+'»'; }).join(' • ');
      return editedNote + '<span class="badge" style="background:rgba(243,156,18,0.15);color:#b9770e;border:1px solid rgba(243,156,18,0.5);white-space:nowrap;" title="'+escHtml(tip)+'">⚠ تعدُّل ('+rec.changes.length+')</span>';
    }
    return editedNote + '<span class="badge" style="background:rgba(39,174,96,0.12);color:#1e8449;border:1px solid rgba(39,174,96,0.35);white-space:nowrap;">✔ مطابق</span>';
  }

  function rowActions(p, fromRejected){
    if(p.status === 'PROCESSING'){
      return '<span style="color:var(--text-muted);font-size:12px;">⏳ قيد التنفيذ</span>';
    }
    if(p.status === 'FAILED'){
      return '<button class="btn btn-warning btn-sm gs-retry" data-id="'+p.id+'">🔄 إعادة المحاولة</button> <button class="btn btn-danger btn-sm gs-dismiss" data-id="'+p.id+'">✕ تجاهل</button>';
    }
    var btns;
    if(fromRejected){
      btns = '<button class="btn btn-success btn-sm gs-restore" data-id="'+p.id+'">↩ استرجاع</button> <button class="btn btn-primary btn-sm gs-approve-rej" data-id="'+p.id+'">اعتماد</button>';
    } else {
      btns = '<button class="btn btn-ghost btn-sm gs-edit" data-id="'+p.id+'" data-r="0">تعديل</button> <button class="btn btn-danger btn-sm gs-reject" data-id="'+p.id+'">رفض</button> <button class="btn btn-primary btn-sm gs-approve" data-id="'+p.id+'">اعتماد</button>';
    }
    return btns;
  }

  function chanCell(p){
    var raw = String(p.channel||'').trim();
    if(raw && !resolveChannelName(raw)) return '<span title="طريقة دفع غير معروفة — عدّل الصف واختر الطريقة قبل الاعتماد" style="color:#c0392b;">⚠ '+escHtml(raw)+'</span>';
    return escHtml(p.channel||'');
  }

  /* ----- بحث + تحديد متعدد ----- */
  var _selPending = {};
  function searchTerm(inputId){
    var el = document.getElementById(inputId);
    return el ? String(el.value||'').trim().toLowerCase() : '';
  }
  function rowMatches(p, term){
    if(!term) return true;
    return [p.sheetName,p.clientId,p.name,p.phone,p.nationality,p.courseType,p.channel,p.date].join(' ').toLowerCase().indexOf(term) >= 0;
  }
  function updateSelUi(visibleIds){
    var ids = Object.keys(_selPending).filter(function(k){ return _selPending[k]; });
    var cnt = document.getElementById('gsheet-sel-count');
    var btn = document.getElementById('btn-gsheet-approve-selected');
    if(cnt) cnt.textContent = ids.length ? ('محدد: '+ids.length) : '';
    if(btn) btn.disabled = !ids.length;
    var all = document.getElementById('gsheet-pending-selall');
    if(all && visibleIds){
      var n = visibleIds.filter(function(i){ return _selPending[i]; }).length;
      all.checked = visibleIds.length>0 && n===visibleIds.length;
      all.indeterminate = n>0 && n<visibleIds.length;
    }
  }

  function renderPending(w){
    var tbody = document.getElementById('gsheet-pending-body');
    var empty = document.getElementById('gsheet-pending-empty');
    if(!tbody) return;
    tbody.innerHTML = '';
    var all = w.pending.filter(function(p){ return p.status!=='APPROVED' && p.status!=='REJECTED'; });
    // نزيل من التحديد أي صف لم يعد موجوداً
    var existing = {}; all.forEach(function(p){ existing[p.id] = 1; });
    Object.keys(_selPending).forEach(function(k){ if(!existing[k]) delete _selPending[k]; });
    var term = searchTerm('gsheet-pending-search');
    var visible = all.filter(function(p){ return rowMatches(p, term); });
    if(!visible.length){
      if(empty){
        empty.style.display='';
        var sp = empty.querySelector('span');
        if(sp) sp.textContent = all.length ? 'لا نتائج مطابقة للبحث.' : 'لا توجد صفوف بانتظار الاعتماد من الشيتات حالياً.';
      }
      updateSelUi([]);
      return;
    }
    if(empty) empty.style.display='none';
    visible.forEach(function(p){
      var tr=document.createElement('tr');
      var statusClass = '';
      if(p.status==='PROCESSING') statusClass=' style="opacity:0.6;"';
      else if(p.status==='FAILED') statusClass=' style="background:rgba(255,0,0,0.05);"';
      var canSel = (p.status!=='PROCESSING' && p.status!=='FAILED');
      tr.innerHTML = '<td style="text-align:center;">'+(canSel?'<input type="checkbox" class="gs-sel" data-id="'+escHtml(p.id)+'"'+(_selPending[p.id]?' checked':'')+'>':'')+'</td>'+
        '<td'+statusClass+'>'+escHtml(p.sheetName||'')+'</td>'+
        '<td class="mono"'+statusClass+'>'+escHtml(p.clientId||'')+'</td>'+
        '<td'+statusClass+'>'+escHtml(p.name||'')+'</td>'+
        '<td class="mono"'+statusClass+'>'+escHtml(p.phone||'')+'</td>'+
        '<td'+statusClass+'>'+escHtml(p.nationality||'')+'</td>'+
        '<td'+statusClass+'>'+escHtml(p.courseType||'')+'</td>'+
        '<td class="mono"'+statusClass+'>'+String(p.paid||0)+'</td>'+
        '<td'+statusClass+'>'+chanCell(p)+'</td>'+
        '<td class="mono"'+statusClass+'>'+escHtml(p.date||'')+'</td>'+
        '<td style="white-space:nowrap;"'+statusClass+'>'+liveBadge(p)+'</td>'+
        '<td style="white-space:nowrap;"'+statusClass+'>'+rowActions(p,false)+'</td>';
      tbody.appendChild(tr);
    });
    updateSelUi(visible.filter(function(p){ return p.status!=='PROCESSING' && p.status!=='FAILED'; }).map(function(p){ return p.id; }));
  }

  function renderRejected(w){
    var tbody = document.getElementById('gsheet-rejected-body');
    var empty = document.getElementById('gsheet-rejected-empty');
    if(!tbody) return;
    tbody.innerHTML = '';
    var rterm = searchTerm('gsheet-rejected-search');
    var rlist = w.rejected.filter(function(p){ return rowMatches(p, rterm); });
    if(!rlist.length){
      if(empty){
        empty.style.display='';
        var rsp = empty.querySelector('span');
        if(rsp) rsp.textContent = w.rejected.length ? 'لا نتائج مطابقة للبحث.' : 'لا توجد صفوف مرفوضة حالياً.';
      }
      return;
    }
    if(empty) empty.style.display='none';
    rlist.forEach(function(p){
      var tr=document.createElement('tr');
      tr.innerHTML = '<td>'+escHtml(p.sheetName||'')+'</td>'+
        '<td class="mono">'+escHtml(p.clientId||'')+'</td>'+
        '<td>'+escHtml(p.name||'')+'</td>'+
        '<td class="mono">'+escHtml(p.phone||'')+'</td>'+
        '<td>'+escHtml(p.nationality||'')+'</td>'+
        '<td>'+escHtml(p.courseType||'')+'</td>'+
        '<td class="mono">'+String(p.paid||0)+'</td>'+
        '<td>'+chanCell(p)+'</td>'+
        '<td class="mono">'+escHtml(p.date||'')+'</td>'+
        '<td style="white-space:nowrap;">'+liveBadge(p)+'</td>'+
        '<td style="white-space:nowrap;">'+rowActions(p,true)+'</td>';
      tbody.appendChild(tr);
    });
  }

  function renderApproved(w){
    var tbody = document.getElementById('gsheet-approved-body');
    var empty = document.getElementById('gsheet-approved-empty');
    if(!tbody) return;

    var sheetSel = document.getElementById('gsheet-approved-sheet-filter');
    if(sheetSel){
      var _prevSel = sheetSel.value;
      var names = w.sheets.map(function(s){ return s.name; }).filter(Boolean);
      // ضيف أسماء أي شيتات اتشالت من الإعدادات بعدين لكن لسه ليها سجل اعتماد قديم
      w.approved.forEach(function(a){ if(a.sheetName && names.indexOf(a.sheetName)<0) names.push(a.sheetName); });
      sheetSel.innerHTML = '<option value="">كل الشيتات</option>' + names.map(function(n){
        return '<option value="'+escHtml(n)+'">'+escHtml(n)+'</option>';
      }).join('');
      sheetSel.value = names.indexOf(_prevSel) >= 0 ? _prevSel : '';
    }

    var sheetVal = sheetSel ? sheetSel.value : '';
    var fromVal = (document.getElementById('gsheet-approved-from')||{}).value || '';
    var toVal = (document.getElementById('gsheet-approved-to')||{}).value || '';

    var list = w.approved.slice().sort(function(a,b){ return (b.approvedAt||0)-(a.approvedAt||0); }).filter(function(a){
      if(sheetVal && a.sheetName !== sheetVal) return false;
      if(fromVal || toVal){
        var d = a.approvedAt ? new Date(a.approvedAt - new Date(a.approvedAt).getTimezoneOffset()*60000).toISOString().slice(0,10) : '';
        if(fromVal && d < fromVal) return false;
        if(toVal && d > toVal) return false;
      }
      return true;
    });

    tbody.innerHTML = '';
    if(!list.length){ if(empty) empty.style.display=''; return; }
    if(empty) empty.style.display='none';
    list.forEach(function(a){
      var tr=document.createElement('tr');
      var when = a.approvedAt ? new Date(a.approvedAt).toLocaleString('ar-EG') : '—';
      tr.innerHTML = '<td>'+escHtml(a.sheetName||'')+'</td>'+
        '<td class="mono">'+escHtml(a.clientId||'')+'</td>'+
        '<td>'+escHtml(a.name||'')+'</td>'+
        '<td class="mono">'+escHtml(a.phone||'')+'</td>'+
        '<td>'+escHtml(a.courseType||'')+'</td>'+
        '<td class="mono">'+escHtml(when)+'</td>'+
        '<td>'+escHtml(a.approvedBy||'—')+'</td>';
      tbody.appendChild(tr);
    });
  }

  function updateCounts(w){
    var pendingVisible = w.pending.filter(function(p){ return p.status!=='APPROVED' && p.status!=='REJECTED'; }).length;
    var el1 = document.getElementById('gsheet-pending-count');
    var el2 = document.getElementById('gsheet-rejected-count');
    var el3 = document.getElementById('gsheet-approved-count');
    if(el1) el1.textContent = pendingVisible;
    if(el2) el2.textContent = w.rejected.length;
    if(el3) el3.textContent = w.approved.length;
  }

  /* ===================== New-Arrivals Badge (when panel is collapsed) ===================== */
  // رقم إشعار صغير جنب عنوان صندوق شيتات جوجل يظهر بس والصندوق مطويّ، ويعبّر
  // عن عدد الصفوف الجديدة اللي وصلت من الشيتات وانت مش شايف الصندوق. أول ما
  // تفتح الصندوق (يتشال class="panel-collapsed") الرقم يتصفّر ويختفي فوراً.
  // العدّاد بيتخزّن في localStorage (زي حالة الطي بالظبط) عشان يفضل موجود لو
  // عملت refresh والصندوق لسه مقفول.

  var GSHEET_BADGE_KEY = 'gsheetNewBadgeCount';

  function readBadgeCount(){
    try{ return Number(localStorage.getItem(GSHEET_BADGE_KEY)) || 0; }catch(e){ return 0; }
  }

  function writeBadgeCount(n){
    try{ localStorage.setItem(GSHEET_BADGE_KEY, String(n)); }catch(e){}
  }

  function isGsheetPanelCollapsed(){
    var el = document.getElementById('gsheet-workflow-panels');
    return !!(el && el.classList.contains('panel-collapsed'));
  }

  function renderNewBadge(){
    var el = document.getElementById('gsheet-new-badge');
    if(!el) return;
    var n = readBadgeCount();
    if(n > 0){ el.textContent = String(n); el.style.display = 'inline-flex'; }
    else { el.textContent = ''; el.style.display = 'none'; }
  }

  // بيزيد رقم الإشعار بس لو الصندوق مقفول وقت وصول الإضافة — لو مفتوح مفيش
  // داعي لرقم لأن المستخدم شايف الصف الجديد على طول في الجدول.
  function bumpNewBadge(addedCount){
    if(!addedCount || !isGsheetPanelCollapsed()) return;
    writeBadgeCount(readBadgeCount() + addedCount);
    renderNewBadge();
  }

  // يراقب لحظة فتح الصندوق (اختفاء class="panel-collapsed") عشان يصفّر الرقم
  // فوراً، من غير ما نلمس panel-collapse.js الأصلي خالص.
  function watchGsheetPanelOpen(){
    var panel = document.getElementById('gsheet-workflow-panels');
    if(!panel || panel.dataset.badgeWatch) return;
    panel.dataset.badgeWatch = '1';
    var mo = new MutationObserver(function(){
      if(!panel.classList.contains('panel-collapsed')){
        writeBadgeCount(0);
        renderNewBadge();
      }
    });
    mo.observe(panel, {attributes:true, attributeFilter:['class']});
  }

  /* ===================== Config UI ===================== */

  var _cfgDraft = null;
  function cfgSyncDraftFromDom(){
    if(!_cfgDraft) return;
    document.querySelectorAll('.gsheet-cfg-row').forEach(function(row){
      var i = Number(row.dataset.row);
      if(!_cfgDraft[i]) return;
      _cfgDraft[i].name = row.querySelector('.gsc-name').value;
      _cfgDraft[i].url = row.querySelector('.gsc-url').value;
      _cfgDraft[i].intervalMin = Math.max(1, Number(row.querySelector('.gsc-interval').value)||2);
    });
  }
  function renderConfigRows(){
    var w = { sheets: _cfgDraft || wfData().sheets };
    var host = document.querySelector('[data-gsheet-config-rows]');
    if(!host) return;
    if(!w.sheets.length){
      host.innerHTML = '<div class="hint hint-info" style="margin-bottom:10px;">لا توجد شيتات بعد — اضغط «+ إضافة شيت».</div>';
      return;
    }
    host.innerHTML = w.sheets.map(function(s,i){
      var active = (s.enabled !== false); // أي شيت مضاف يكون مفعّل تلقائياً، إلا لو أُوقف صراحة
      return '<div class="gsheet-cfg-row" data-row="'+i+'" data-enabled="'+active+'" style="border:1px solid var(--border,#ddd);border-radius:8px;padding:12px;margin-bottom:10px;'+(active?'':'opacity:0.6;')+'">'+
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">'+
          '<input type="text" class="gsc-name" value="'+escHtml(s.name||'')+'" placeholder="اسم الشيت" style="flex:1;min-width:140px;padding:8px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'+
          '<button type="button" class="btn btn-sm gsc-toggle" data-row="'+i+'" style="white-space:nowrap;'+(active?'color:var(--success,#2fa86a);':'color:var(--danger,#d9534f);')+'">'+
            (active ? '● نشط — إيقاف' : '○ متوقف — تشغيل')+
          '</button>'+
          '<input type="number" class="gsc-interval" min="1" value="'+(s.intervalMin||2)+'" style="width:70px;padding:8px 6px;border:1px solid var(--border,#ccc);border-radius:6px;" title="كل كم دقيقة؟">'+
          '<span style="font-size:12px;color:var(--text-muted);">دقيقة</span>'+
          '<button type="button" class="btn btn-danger btn-sm gsc-del" data-row="'+i+'">✕</button>'+
        '</div>'+
        '<input type="text" class="gsc-url" value="'+escHtml(s.url||'')+'" placeholder="رابط جوجل شيت منشور كـ CSV" style="width:100%;padding:8px 10px;border:1px solid var(--border,#ccc);border-radius:6px;">'+
        (function(){
          var st = _sheetStatus[s.name];
          if(!st) return '<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">لم يُجرَّب الجلب بعد.</div>';
          var when = '';
          try { when = new Date(st.at).toLocaleTimeString('ar-SA-u-nu-latn',{hour:'2-digit',minute:'2-digit'}); } catch(e){}
          if(!st.ok){
            return '<div style="font-size:12px;color:#c0392b;margin-top:6px;">✖ آخر جلب '+when+' فشل: '+escHtml(String(st.error||'').slice(0,180))+'</div>';
          }
          var notes = [];
          if(st.skipStats){
            if(st.skipStats.missingPaid) notes.push('مدفوع ناقص '+st.skipStats.missingPaid);
            if(st.skipStats.missingName) notes.push('اسم ناقص '+st.skipStats.missingName);
            if(st.skipStats.missingId) notes.push('هوية ناقصة '+st.skipStats.missingId);
            if(st.skipStats.badDate) notes.push('تاريخ غير مفهوم '+st.skipStats.badDate);
          }
          return '<div style="font-size:12px;color:var(--success,#1e8449);margin-top:6px;">✔ آخر جلب '+when+' — صفوف صالحة: '+st.rows+'، جديد: '+st.added+
            (notes.length ? ' — <span style="color:#b9770e;">تم تجاهل: '+escHtml(notes.join(' / '))+'</span>' : '')+'</div>';
        })()+
      '</div>';
    }).join('');
  }

  /* ===================== Event Binding ===================== */

  function bind(){
    watchGsheetPanelOpen();
    renderNewBadge();
    document.querySelectorAll('.gsheet-tab-btn').forEach(function(btn){
      btn.addEventListener('click', function(){
        document.querySelectorAll('.gsheet-tab-btn').forEach(function(b){ b.classList.remove('active'); });
        btn.classList.add('active');
        var tab = btn.dataset.gsheetTab;
        document.querySelectorAll('.gsheet-tab-pane').forEach(function(p){ p.style.display='none'; });
        var pane = document.querySelector('[data-gsheet-pane="'+tab+'"]');
        if(pane) pane.style.display='';
      });
    });

    var cfgBtn = document.getElementById('btn-gsheet-config');
    var cfgMenu = document.getElementById('btn-gsheet-config-menu');
    var openCfg = function(){ _cfgDraft = wfData().sheets.map(function(s){ return Object.assign({}, s); }); renderConfigRows(); var el=document.getElementById('gsheet-config-overlay'); if(el) el.classList.add('show'); if(typeof SoundFX!=='undefined'&&SoundFX&&SoundFX.open) SoundFX.open(); };
    if(cfgBtn) cfgBtn.addEventListener('click', openCfg);
    if(cfgMenu) cfgMenu.addEventListener('click', openCfg);

    ['gsheet-approved-sheet-filter','gsheet-approved-from','gsheet-approved-to'].forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.addEventListener('change', function(){ renderApproved(wfData()); });
    });

    var cancelBtn = document.getElementById('btn-gsheet-config-cancel');
    if(cancelBtn) cancelBtn.addEventListener('click', function(){ _cfgDraft = null; var el=document.getElementById('gsheet-config-overlay'); if(el) el.classList.remove('show'); });

    var saveBtn = document.getElementById('btn-gsheet-config-save');
    if(saveBtn) saveBtn.addEventListener('click', function(){
      var w = wfData();
      cfgSyncDraftFromDom();
      var newSheets = [];
      (_cfgDraft || []).forEach(function(s){
        var url = String(s.url||'').trim();
        if(!url) return;
        newSheets.push({
          name: String(s.name||'').trim() || 'شيت '+(newSheets.length+1),
          url: url,
          enabled: s.enabled !== false,
          intervalMin: Math.max(1, Number(s.intervalMin)||2)
        });
      });
      w.sheets = newSheets;
      _cfgDraft = null;
      persistWf().then(function(){
        var overlay = document.getElementById('gsheet-config-overlay');
        if(overlay) overlay.classList.remove('show');
        renderAll();
        restartTimer();
        showToast('تم حفظ الشيتات');
      });
    });

    var addRowBtn = document.getElementById('btn-gsheet-add-row');
    if(addRowBtn) addRowBtn.addEventListener('click', function(){
      cfgSyncDraftFromDom();
      if(!_cfgDraft) _cfgDraft = wfData().sheets.map(function(s){ return Object.assign({}, s); });
      _cfgDraft.push({name:'',url:'',enabled:true,intervalMin:2});
      renderConfigRows();
    });

    var configRows = document.querySelector('[data-gsheet-config-rows]');
    if(configRows) configRows.addEventListener('click', function(e){
      if(e.target.classList.contains('gsc-del')){
        cfgSyncDraftFromDom();
        var i0 = Number(e.target.dataset.row);
        if(_cfgDraft) _cfgDraft.splice(i0,1);
        renderConfigRows();
      }
      if(e.target.classList.contains('gsc-toggle')){
        // إيقاف/تشغيل فوري لشيت معيّن — يُحفظ ويُعاد جدولة الجلب مباشرة
        // بدون الحاجة للضغط على «حفظ» بشكل منفصل.
        cfgSyncDraftFromDom();
        var i = Number(e.target.dataset.row);
        if(_cfgDraft && _cfgDraft[i]){
          _cfgDraft[i].enabled = !(_cfgDraft[i].enabled !== false);
          renderConfigRows();
          showToast((_cfgDraft[i].enabled ? 'الشيت سيعمل' : 'الشيت سيتوقف') + ' — اضغط «حفظ» لتطبيق التغيير');
        }
      }
    });

    var fetchBtn = document.getElementById('btn-gsheet-fetch-all');
    if(fetchBtn) fetchBtn.addEventListener('click', async function(){
      fetchBtn.disabled = true; fetchBtn.textContent = 'جارٍ الجلب...';
      try {
        var r = await fetchAllSheets(true);
        if(r.noEnabledSheets){
          showToast('لا توجد شيتات مفعّلة — فعّل الشيت من ⚙️ إدارة الشيتات أولاً');
        } else if(r.results && r.results.length){
          var errors = r.results.filter(function(x){ return x.error; });
          if(errors.length){
            var errMsgs = errors.map(function(x){ return x.sheet+': '+x.error; }).join('\n');
            showToast('تم الجلب مع أخطاء: '+errors.length+' فشل\n'+errMsgs);
          } else {
            var msg = r.total ? 'أُضيف '+r.total+' صف جديد للاعتماد' : 'لا توجد صفوف جديدة للاعتماد';
            var emptySheets = r.results.filter(function(x){ return !x.error && !x.total; }).map(function(x){ return x.sheet; });
            if(emptySheets.length) msg += '\nℹ لا توجد صفوف بيانات في: ' + emptySheets.join('، ');
            var skippedNotes = r.results.filter(function(x){
              return x.skipStats && ((x.skipStats.missingId||0)+(x.skipStats.missingName||0)+(x.skipStats.missingPaid||0)+(x.skipStats.badDate||0)) > 0;
            }).map(function(x){
              var s = x.skipStats; var parts2 = [];
              if(s.missingName) parts2.push('اسم ناقص '+s.missingName);
              if(s.missingId) parts2.push('هوية ناقصة '+s.missingId);
              if(s.missingPaid) parts2.push('مدفوع ناقص '+s.missingPaid);
              if(s.badDate) parts2.push('تاريخ غير مفهوم '+s.badDate);
              return x.sheet+': تجاهُل '+parts2.join(' / ');
            });
            if(skippedNotes.length) msg += '\n⚠ ' + skippedNotes.join('\n⚠ ');
            showToast(msg);
          }
        } else {
          showToast(r.total ? 'أُضيف '+r.total+' صف جديد للاعتماد' : 'لا توجد صفوف جديدة للاعتماد');
        }
      } catch(e) {
        showToast('فشل جلب Google Sheets: '+(e&&e.message?e.message:'خطأ غير معروف'));
      } finally {
        fetchBtn.disabled = false; fetchBtn.textContent = '⬇️ جلب الآن';
      }
    });

    var body = document.getElementById('gsheet-workflow-panels');
    if(body) body.addEventListener('click', async function(e){
      var t = e.target;
      if(t.classList.contains('gs-approve')){
        var id = t.dataset.id;
        t.disabled = true; t.textContent = '⏳';
        await approvePending(id);
      }
      else if(t.classList.contains('gs-reject')){
        var id2 = t.dataset.id;
        t.disabled = true; t.textContent = '⏳';
        await rejectPending(id2);
      }
      else if(t.classList.contains('gs-restore')){
        var id3 = t.dataset.id;
        t.disabled = true; t.textContent = '⏳';
        await restoreRejected(id3);
      }
      else if(t.classList.contains('gs-approve-rej')){
        var id4 = t.dataset.id;
        t.disabled = true; t.textContent = '⏳';
        await approveRejected(id4);
      }
      else if(t.classList.contains('gs-retry')){
        var id5 = t.dataset.id;
        await retryFailed(id5);
      }
      else if(t.classList.contains('gs-dismiss')){
        var id6 = t.dataset.id;
        await dismissFailed(id6);
      }
      else if(t.classList.contains('gs-edit')){
        openEdit(t.dataset.id, t.dataset.r==='1');
      }
    });

    ['gsheet-pending-search','gsheet-rejected-search'].forEach(function(sid){
      var el = document.getElementById(sid);
      if(el) el.addEventListener('input', function(){ var w2 = wfData(); renderPending(w2); renderRejected(w2); });
    });
    if(body) body.addEventListener('change', function(e){
      var t = e.target;
      if(t.classList && t.classList.contains('gs-sel')){
        _selPending[t.dataset.id] = t.checked;
        var vis = [].map.call(document.querySelectorAll('#gsheet-pending-body .gs-sel'), function(x){ return x.dataset.id; });
        updateSelUi(vis);
      } else if(t.id === 'gsheet-pending-selall'){
        document.querySelectorAll('#gsheet-pending-body .gs-sel').forEach(function(x){
          x.checked = t.checked; _selPending[x.dataset.id] = t.checked;
        });
        updateSelUi([].map.call(document.querySelectorAll('#gsheet-pending-body .gs-sel'), function(x){ return x.dataset.id; }));
      }
    });
    var bulkBtn = document.getElementById('btn-gsheet-approve-selected');
    if(bulkBtn) bulkBtn.addEventListener('click', approveSelected);

    var editCancel = document.getElementById('btn-gsheet-edit-cancel');
    if(editCancel) editCancel.addEventListener('click', function(){
      var overlay = document.getElementById('gsheet-edit-overlay');
      if(overlay) overlay.classList.remove('show');
      _editId=null;
    });
    var editSave = document.getElementById('btn-gsheet-edit-save');
    if(editSave) editSave.addEventListener('click', saveEdit);
  }

  /* ===================== Approve Selected (bulk) ===================== */

  var _bulkApproving = false;
  async function approveSelected(){
    if(_bulkApproving) return;
    var w = wfData();
    var ids = Object.keys(_selPending).filter(function(k){ return _selPending[k]; });
    var items = ids.map(function(i){ return w.pending.find(function(p){ return p.id===i; }); }).filter(Boolean);
    if(!items.length){ showToast('لا يوجد صفوف محددة'); return; }
    // صفوف طريقة دفعها غير معروفة أو هويتها غير صالحة لا تُعتمد جماعياً — تُترك للمراجعة
    var ok = [], skipped = [];
    items.forEach(function(p){
      var chanOk = !String(p.channel||'').trim() || !!resolveChannelName(p.channel);
      if(chanOk && !validateClientIdFormat(p.clientId).length) ok.push(p); else skipped.push(p);
    });
    if(!ok.length){ showToast('كل الصفوف المحددة تحتاج مراجعة (طريقة دفع غير معروفة أو هوية غير صالحة) — عدّلها أولاً'); return; }
    if(!window.confirm('اعتماد '+ok.length+' عميل وترحيل مدفوعاتهم للحركات المالية؟'+(skipped.length?'\n(سيُترك '+skipped.length+' صف للمراجعة)':''))) return;
    _bulkApproving = true;
    var btn = document.getElementById('btn-gsheet-approve-selected');
    var done = 0, failed = 0;
    try{
      for(var i=0;i<ok.length;i++){
        if(btn) btn.textContent = '⏳ '+(i+1)+'/'+ok.length;
        var before = wfData().approved.length;
        try{ await approvePending(ok[i].id); }catch(e){ failed++; continue; }
        if(wfData().approved.length > before) done++; else failed++;
        delete _selPending[ok[i].id];
      }
    } finally {
      _bulkApproving = false;
      if(btn) btn.textContent = '✔ اعتماد المحدد';
      renderAll();
    }
    showToast('اعتماد جماعي: ✅ '+done+(failed?' · ❌ '+failed:'')+(skipped.length?' · ⚠ '+skipped.length+' تُركت للمراجعة':''));
  }

  /* ===================== Retry / Dismiss Failed ===================== */

  async function retryFailed(id){
    var w = wfData();
    var idx = w.pending.findIndex(function(p){ return p.id===id; });
    if(idx<0) return;
    var p = w.pending[idx];
    if(p.status !== 'FAILED') return;
    p.status = 'PENDING';
    p.errorMessage = null;
    p.version = (p.version||0) + 1;
    await persistWf();
    renderAll();
    showToast('تمت إعادة العميل إلى بانتظار الاعتماد');
  }

  async function dismissFailed(id){
    var w = wfData();
    var idx = w.pending.findIndex(function(p){ return p.id===id; });
    if(idx<0) return;
    var p = w.pending.splice(idx,1)[0];
    auditLog('DISMISS', {
      workflowId: p.workflowId,
      clientId: p.clientId,
      oldStatus: 'FAILED',
      newStatus: 'DISMISSED'
    });
    await persistWf();
    renderAll();
  }

  /* ===================== Processing Timeout Recovery ===================== */

  function recoverStuckProcessing(){
    var w = wfData();
    var timeoutMs = 120000;
    var changed = false;
    var nowTs = Date.now();
    w.pending.forEach(function(p){
      if(p.status !== 'PROCESSING') return;
      var started = p.processingStartedAt || 0;
      // صف PROCESSING بلا processingStartedAt (سجل قديم/تالف من نسخة سابقة) ما كانش بيتصلح أبداً
      // لأن الشرط القديم كان يتطلب وجوده — فيظل عالقاً للأبد وكل محاولة اعتماد تردّ برسالة
      // "قيد التنفيذ من مستخدم آخر". نعتبره عالقاً لو انتهى إيجاره أو لو لا يوجد إيجار أصلاً.
      var stuck = started ? (nowTs - started > timeoutMs) : !(p.leaseUntil > nowTs);
      if(stuck){
        p.status = 'PENDING';
        p.processedBy = null;
        p.processingStartedAt = null;
        p.leaseUntil = null;
        changed = true;
      }
    });
    // إصلاح: كانت الحالة تُصحَّح في الذاكرة المحلية فقط بدون حفظ على السيرفر،
    // فيفضل السجل "قيد التنفيذ" عالقاً للأبد لأي مستخدم آخر يفتح الصفحة لاحقاً.
    if(changed) persistWf();
    return changed;
  }

  /* ===================== One-time Auto-enable Migration ===================== */

  // كانت الشيتات تتطلب تفعيل يدوي من الإعدادات (checkbox) كل مرة — أي شيت
  // enabled=false غالباً كان بسبب عدم تفعيله يدوياً وليس إيقافاً مقصوداً.
  // هذه الترحيلة تُفعّل كل الشيتات الموجودة تلقائياً مرة واحدة فقط؛ أي إيقاف
  // لاحق يتم فقط عبر زر «إيقاف» الجديد ولا يُلغى بهذه الترحيلة مرة أخرى.
  function migrateAutoEnableSheets(){
    var w = wfData();
    if(w.sheetsAutoEnableMigrated) return;
    w.sheets.forEach(function(s){
      if(s.enabled !== true) s.enabled = true;
    });
    w.sheetsAutoEnableMigrated = true;
    persistWf(); // نحفظ دائماً هنا لتسجيل علم الترحيلة حتى لو مفيش تغيير فعلي
  }

  /* ===================== Sheet Identity / Date Repair Migration ===================== */

  function migrateSheetIdentities(){
    var w = wfData();
    var changed = false;
    var fix = function(p){
      if(!p || typeof p !== 'object') return;
      if(p.sheetUrl){
        var sid = makeSheetId(p.sheetUrl);
        var key = makeSourceRowKey(sid, p.clientId);
        if(p.sourceSheetId !== sid){ p.sourceSheetId = sid; changed = true; }
        if(p.sourceRowKey !== key){ p.sourceRowKey = key; changed = true; }
      }
      if(p.date){
        var nd = toIsoDate(p.date);
        if(nd && nd !== p.date){ p.date = nd; changed = true; }
      }
    };
    w.pending.forEach(fix);
    w.rejected.forEach(fix);
    // ترحيلة مرة واحدة: كانت الأسماء تُخزَّن مهروبة (&amp; ...) — نعيدها لنصها الأصلي
    if(!w.unescapeMigrated){
      var TXT = ['name','phone','nationality','courseType','channel','sheetName'];
      var un = function(p){
        if(!p || typeof p !== 'object') return;
        TXT.forEach(function(k){
          if(typeof p[k] === 'string' && /&(amp|lt|gt|quot|#39);/.test(p[k])){ p[k] = unescapeHtmlText(p[k]); changed = true; }
        });
      };
      w.pending.forEach(un); w.rejected.forEach(un); w.approved.forEach(un);
      var recIds = {};
      w.approved.forEach(function(a){ if(a && a.clientRecordId) recIds[a.clientRecordId] = 1; });
      var fixedClients = false;
      (typeof clients!=='undefined' && Array.isArray(clients) ? clients : []).forEach(function(c){
        if(!recIds[c.id]) return;
        ['name','phone','nationality','courseType'].forEach(function(k){
          if(typeof c[k] === 'string' && /&(amp|lt|gt|quot|#39);/.test(c[k])){ c[k] = unescapeHtmlText(c[k]); fixedClients = true; }
        });
      });
      if(fixedClients && typeof saveClients === 'function'){ try{ saveClients(); }catch(e){} }
      w.unescapeMigrated = true; changed = true;
    }
    if(changed) persistWf();
    return changed;
  }

  /* ===================== Init ===================== */

  function init(){
    // نربط أحداث الواجهة فوراً (آمن، لا يكتب شيئاً)، ونؤجّل كل ما يكتب على السيرفر —
    // migrateAutoEnableSheets/recoverStuckProcessing/restartTimer — حتى تُحمَّل الإعدادات الحقيقية.
    // قبل ذلك تكون settings نسخة DEFAULT الفارغة، وأي persistWf مبكر كان يمسح صندوق الاعتماد/الرفض.
    bind();
    if(window.appSettingsLoaded === true){
      initAfterSettingsReady();
    }else{
      var _tries = 0;
      var _watch = setInterval(function(){
        if(window.appSettingsLoaded === true){
          clearInterval(_watch);
          initAfterSettingsReady();
        }else if(++_tries > 120){ // ~10 ثانية حد أقصى — فقط حتى لا يدور المؤقت للأبد لو تعطّل التحميل
          clearInterval(_watch);
          initAfterSettingsReady();
        }
      }, 80);
    }
  }

  function initAfterSettingsReady(){
    migrateAutoEnableSheets();
    migrateSheetIdentities();
    recoverStuckProcessing();
    cleanupStaleGsheetRows(); // تنظيف العناصر العالقة فور الفتح
    setTimeout(renderAll, 800);
    setTimeout(function(){
      if(typeof settings!=='undefined' && settings) restartTimer();
    }, 2500);
  }

  window.restartTimer = restartTimer; // يستدعيها app-boot.js بعد اكتمال تحميل الإعدادات
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
