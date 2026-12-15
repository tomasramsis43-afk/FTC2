/* ============================================================================
   i18n-dom.js — ترجمة الواجهة كاملة للإنجليزية (وأسماء البيانات الافتراضية للعربية)
   ----------------------------------------------------------------------------
   المشكلة: وضع اللغة الإنجليزية كان يترجم ~200 عنصراً فقط عليها data-i18n، وبقيت معظم
   الواجهة (آلاف النصوص المولَّدة من الجافاسكربت: الجداول، الرسائل، الحوارات، البطاقات) عربية.
   الحل: بدل تعديل آلاف المواضع في الكود، نترجم النص المعروض نفسه: كل عقدة نص وكل سمة
   (placeholder / title / aria-label / data-tip) تُطابَق مع قاموس (js/i18n-en.js) بعد
   استبدال الأرقام بـ {n} (فـ«5 عميل» و«120 عميل» مفتاح واحد)، ثم تُعاد الأرقام لمكانها.
   MutationObserver يترجم أي محتوى جديد فور رسمه. البيانات نفسها لا تُلمس أبداً: لا قيم
   الحقول، ولا أي شيء داخل textarea أو عنصر قابل للتحرير.

   في الوضع العربي: يترجم فقط أسماء الدورات والجنسيات الافتراضية المخزّنة بالإنجليزية
   (Barber → حلاقة ...) في العرض فقط — القيم المخزّنة لا تتغيّر.
   ============================================================================ */
(function(){
  'use strict';

  const ATTRS = ['placeholder', 'title', 'aria-label', 'data-tip'];
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'KBD', 'PRE', 'NOSCRIPT']);
  const NUM_RE = /[0-9٠-٩][0-9٠-٩,.]*/g;
  const AR_RE = /[؀-ۿ]/;

  // أسماء القيم الافتراضية المخزّنة بالإنجليزية → عرضها بالعربية في الوضع العربي
  const AR_DATA = {
    'Food safety': 'سلامة الغذاء', 'Barber': 'حلاقة', 'barber': 'حلاقة', 'Beauty salon': 'صالون تجميل', 'Laundry': 'مغسلة',
    'Saudi': 'سعودي', 'Yemeni': 'يمني', 'Egyption': 'مصري', 'Egyptian': 'مصري', 'Sudanese': 'سوداني', 'Türkiye': 'تركي',
    'Syria': 'سوري', 'Tunisia': 'تونسي', 'Afghanistan': 'أفغاني', 'Ethiopia': 'إثيوبي', 'Morocco': 'مغربي',
    'Palestine': 'فلسطيني', 'Jordan': 'أردني', 'Bangladesh': 'بنغلاديشي', 'Hindi': 'هندي', 'Pakistani': 'باكستاني',
    'Nepali': 'نيبالي', 'Indonesia': 'إندونيسي', 'Filipino': 'فلبيني', 'SriLanka': 'سريلانكي', 'Tanzanian': 'تنزاني',
    'Ghanaian': 'غاني', 'Ugandan': 'أوغندي', 'Lebanon': 'لبناني',
  };

  function mode(){ return document.documentElement.lang === 'en' ? 'en' : 'ar'; }
  function dict(){ return mode() === 'en' ? (window.UX_I18N_EN || {}) : AR_DATA; }

  // يفصل الرموز في بداية/نهاية النص (إيموجي، نقطتان، شرطة، أقواس...) عن الجزء القابل للترجمة
  const EDGE_START = /^[\s‏‎\p{Extended_Pictographic}️☀-➿•·▾▼▲■✓✔✕✖✗×⚠⏳⏸⏰⏱☁️📄🔒•\-–—:*#()[\]«»"']+/u;
  const EDGE_END = /[\s‏‎\p{Extended_Pictographic}️:：.،؛…*!؟?\-–—()[\]«»"'▾▼·•]+$/u;

  function lookupCore(core, D){
    if(!core) return null;
    if(Object.prototype.hasOwnProperty.call(D, core)) return D[core];
    return null;
  }

  // ترجمة نص واحد (بلا مسافات أطراف). يرجع null لو لا يوجد ترجمة.
  function translateText(raw, D){
    const text = raw.replace(/\s+/g, ' ').trim();
    if(!text) return null;
    if(D === AR_DATA){
      const hit = lookupCore(text, D);
      if(hit) return hit;
      const m = text.match(/^(.*?)(\s*[—\-:·]\s*.*)$/);
      if(m && AR_DATA[m[1]]) return AR_DATA[m[1]] + m[2];
      return null;
    }
    if(!AR_RE.test(text)) return null;
    const nums = [];
    const key = text.replace(NUM_RE, n => { nums.push(n); return '{n}'; });
    const fill = s => { let i = 0; return s.replace(/\{n\}/g, () => (i < nums.length ? nums[i++] : '')); };
    let hit = lookupCore(key, D);
    if(hit != null) return fill(hit);
    // بدون الرموز في الأطراف
    const s = key.match(EDGE_START), e = key.match(EDGE_END);
    const pre = s ? s[0] : '', post = e && (e.index > pre.length) ? e[0] : '';
    const core = key.slice(pre.length, key.length - post.length);
    if(core && core !== key){
      hit = lookupCore(core, D);
      if(hit != null) return fill(pre + hit + post);
    }
    // نص مركّب من أجزاء مفصولة (« — » أو « · » أو « | » أو « / »): نترجم كل جزء على حدة
    for(const sep of [' — ', ' · ', ' | ', ' • ', ' / ', '، ', ': ']){
      if(key.includes(sep)){
        const parts = key.split(sep);
        const out = parts.map(p => {
          if(!AR_RE.test(p)) return p;
          const ps = p.match(EDGE_START), pe = p.match(EDGE_END);
          const pp = ps ? ps[0] : '', pq = pe && (pe.index > pp.length) ? pe[0] : '';
          const pc = p.slice(pp.length, p.length - pq.length);
          const h = lookupCore(p, D) ?? lookupCore(pc, D);
          return h == null ? null : (lookupCore(p, D) != null ? h : pp + h + pq);
        });
        if(out.every(x => x != null)) return fill(out.join(sep));
      }
    }
    return null;
  }

  function skipEl(el){
    if(!el) return true;
    if(SKIP_TAGS.has(el.tagName)) return true;
    if(el.isContentEditable) return true;
    if(el.closest && el.closest('.no-i18n, [data-no-i18n]')) return true;
    return false;
  }

  function doText(node, D){
    const el = node.parentElement;
    if(skipEl(el)) return;
    const raw = node.nodeValue;
    if(!raw || !raw.trim()) return;
    const tr = translateText(raw, D);
    if(tr == null) return;
    const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
    const next = lead + tr + trail;
    if(next !== raw) node.nodeValue = next;
  }

  function doAttrs(el, D){
    // textarea: لا نلمس محتواه (بيانات المستخدم) لكن placeholder/title يُترجَمان
    if(el && el.tagName === 'TEXTAREA'){ if(el.closest && el.closest('.no-i18n, [data-no-i18n]')) return; }
    else if(skipEl(el)) return;
    for(const a of ATTRS){
      const v = el.getAttribute(a);
      if(!v) continue;
      let tr;
      if(v.includes('\n')){
        // نص متعدد الأسطر (placeholder فيه أمثلة): كل سطر على حدة للحفاظ على فواصل الأسطر
        const lines = v.split('\n').map(l => translateText(l, D) ?? l);
        tr = lines.join('\n');
      } else tr = translateText(v, D);
      if(tr != null && tr !== v) el.setAttribute(a, tr);
    }
  }

  function walk(root, D){
    if(!root) return;
    if(root.nodeType === 3){ doText(root, D); return; }
    if(root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if(root.nodeType === 1){ if(skipEl(root)) return; doAttrs(root, D); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n){
        if(n.nodeType === 1 && n.tagName === 'TEXTAREA'){ doAttrs(n, D); return NodeFilter.FILTER_REJECT; }
        if(n.nodeType === 1) return SKIP_TAGS.has(n.tagName) || n.isContentEditable || n.hasAttribute('data-no-i18n') || (n.classList && n.classList.contains('no-i18n')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while((n = w.nextNode())){
      if(n.nodeType === 3) doText(n, D); else doAttrs(n, D);
    }
  }

  let observer = null, pending = [], scheduled = false, busy = false;
  function flush(){
    scheduled = false;
    const list = pending; pending = [];
    const D = dict();
    busy = true;
    try{ for(const n of list){ if(n.isConnected) walk(n, D); } }
    finally{ busy = false; observer && observer.takeRecords(); }
  }
  function onMut(muts){
    if(busy) return;
    for(const m of muts){
      if(m.type === 'childList') m.addedNodes.forEach(n => pending.push(n));
      else if(m.type === 'characterData') pending.push(m.target);
      else if(m.type === 'attributes') pending.push(m.target);
    }
    if(!scheduled && pending.length){ scheduled = true; Promise.resolve().then(flush); }
  }

  function translateAll(){
    const D = dict();
    busy = true;
    try{
      walk(document.body, D);
      const t = translateText(document.title, D);
      if(t) document.title = t;
    } finally { busy = false; observer && observer.takeRecords(); }
  }

  function start(){
    observer = new MutationObserver(onMut);
    observer.observe(document.body, { childList:true, subtree:true, characterData:true, attributes:true, attributeFilter: ATTRS });
    translateAll();
    // تغيّر اللغة (applyLanguage يضبط html[lang])
    let last = mode();
    new MutationObserver(()=>{
      const now = mode();
      if(now === last) return;
      last = now;
      if(now === 'en') translateAll();
      else {
        // الرجوع للعربية: النصوص الأصلية أُعيدت كتابتها بالإنجليزية في أماكن كثيرة، وإعادة
        // التحميل هي الطريقة الوحيدة المضمونة لاستعادة كل نص كما كان (اللغة محفوظة مسبقاً).
        setTimeout(()=> location.reload(), 150);
      }
    }).observe(document.documentElement, { attributes:true, attributeFilter:['lang'] });
  }

  // رسائل المتصفح الأصلية (alert/confirm/prompt) تُترجم أيضاً
  ['alert', 'confirm', 'prompt'].forEach(fn=>{
    const orig = window[fn];
    if(typeof orig !== 'function') return;
    window[fn] = function(msg, ...rest){
      if(mode() === 'en' && typeof msg === 'string'){
        const tr = msg.split('\n').map(line => translateText(line, dict()) ?? line).join('\n');
        msg = tr;
      }
      return orig.call(window, msg, ...rest);
    };
  });

  window.uxTranslate = (s) => translateText(String(s), dict()) ?? s;
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
