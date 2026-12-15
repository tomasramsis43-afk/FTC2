/* ============================================================================
   ui-enhance.js — تحسينات عامة لتجربة الاستخدام تُطبَّق على كل الشاشات
   ----------------------------------------------------------------------------
   1) حقول التاريخ في أشرطة الفلاتر كانت بلا أي عنوان ظاهر (يظهر فقط «mm/dd/yyyy»)،
      فلا يُعرف أيّها «من» وأيّها «إلى». نضيف عنواناً صغيراً ظاهراً قبل كل حقل تاريخ
      ليس له عنوان، مأخوذاً من تلميحه (title) الموجود أصلاً.
   ============================================================================ */
(function(){
  'use strict';

  function hasLabel(el){
    if(el.id && document.querySelector('label[for="' + CSS.escape(el.id) + '"]')) return true;
    if(el.closest('label')) return true;
    const field = el.closest('.field');
    if(field && field.querySelector('label')) return true;
    return false;
  }

  function labelTextFor(el){
    const t = (el.getAttribute('title') || '').trim().replace(/\.\.\.$|…$/, '');
    if(!t) return '';
    // زوج «من / إلى»: العنوان الكامل للأول («تاريخ التسجيل من») و«إلى» فقط للثاني حتى يبقى الشريط مختصراً
    if(/(^|\s)إلى(\s|$)/.test(t) && el.id && /(-to|To|_to)$/.test(el.id)) return 'إلى';
    return t;
  }

  function labelDateInputs(root){
    (root || document).querySelectorAll('input[type="date"], input[type="month"], input[type="datetime-local"]').forEach(el=>{
      if(el.dataset.uxLabeled) return;
      el.dataset.uxLabeled = '1';
      if(hasLabel(el)) return;
      const text = labelTextFor(el);
      if(!text) return;
      if(!el.id) return;
      const lab = document.createElement('label');
      lab.className = 'ux-date-label';
      lab.htmlFor = el.id;
      lab.textContent = text;
      el.setAttribute('aria-label', el.getAttribute('title') || text);
      // العنوان والحقل داخل غلاف واحد حتى لا يلتفّ العنوان لسطر والحقل لسطر آخر
      const wrap = document.createElement('span');
      wrap.className = 'ux-date-wrap';
      el.parentNode.insertBefore(wrap, el);
      wrap.appendChild(lab);
      wrap.appendChild(el);
    });
  }

  function init(){ labelDateInputs(document); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.uxLabelDateInputs = labelDateInputs;
})();

/* 2) الأرقام الصفرية في بطاقات الإحصاء تُعرض بلون محايد موحّد (الصنف is-zero) بدل ألوان
      متضاربة (أحمر/بنفسجي/أسود) لنفس القيمة «0». */
(function(){
  'use strict';
  const SEL = '.card .v, .stat > b, .dash2-kpi-value, .pro-hero-value, .de-kpi-v, .kpi-value';
  const ZERO = /^(?:[+−-]?\s*0(?:[.,]0+)?\s*(?:﷼|ريال|SAR|%)?)(?:\s*\/\s*0(?:[.,]0+)?)*$/;
  function mark(el){
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
    el.classList.toggle('is-zero', ZERO.test(t));
  }
  function scan(root){
    if(root.nodeType !== 1) root = root.parentElement;
    if(!root) return;
    if(root.matches && root.matches(SEL)) mark(root);
    const host = root.closest && root.closest(SEL);
    if(host) mark(host);
    root.querySelectorAll && root.querySelectorAll(SEL).forEach(mark);
  }
  let pending = new Set(), timer = null;
  function flush(){ timer = null; const list = pending; pending = new Set(); list.forEach(scan); }
  function start(){
    scan(document.body);
    new MutationObserver(muts=>{
      for(const m of muts) pending.add(m.target);
      if(!timer) timer = setTimeout(flush, 60);
    }).observe(document.body, { childList:true, subtree:true, characterData:true });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* 3) عناصر .mono (خط الأرقام) التي تحمل نصاً عربياً: خط الأرقام أحادي العرض يجعل المسافات بين
      الكلمات العربية واسعة جداً. نحوّلها لخط الواجهة مع أرقام جدولية (نفس عرض الأرقام). */
(function(){
  'use strict';
  const AR = /[؀-ۿ]{2,}/;
  function mark(el){ el.classList.toggle('mono-ar', AR.test(el.textContent || '')); }
  function scan(root){
    if(root.nodeType !== 1) root = root.parentElement;
    if(!root) return;
    if(root.classList && root.classList.contains('mono')) mark(root);
    const host = root.closest && root.closest('.mono');
    if(host) mark(host);
    root.querySelectorAll && root.querySelectorAll('.mono').forEach(mark);
  }
  let pending = new Set(), timer = null;
  function start(){
    scan(document.body);
    new MutationObserver(muts=>{
      for(const m of muts) pending.add(m.target);
      if(!timer) timer = setTimeout(()=>{ timer = null; const l = pending; pending = new Set(); l.forEach(scan); }, 60);
    }).observe(document.body, { childList:true, subtree:true, characterData:true });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

/* 4) تبويبات الإعدادات: كانت ~30 لوحة تحت بعضها بترتيب عشوائي (صفحة بطول 7700px تقريباً).
      نجمعها في تبويبات حسب الموضوع. التجميع بعنوان اللوحة (لا بترتيبها) فيبقى صحيحاً لو أُضيفت
      لوحات أو تغيّر ترتيبها؛ وأي لوحة لا تطابق أي مجموعة تذهب لتبويب «أخرى». */
(function(){
  'use strict';
  const GROUPS = [
    { key:'general',  ar:'عام',                     en:'General',          match:['مظهر الواجهة','بيانات المركز','التنبيهات الذكية'] },
    { key:'pricing',  ar:'الأسعار والقوائم',         en:'Prices & lists',   match:['قيمة الحقيبة','مخزون الحقائب بالحركات','سعر الدورة','عروض الخصم','أنواع الدورات','الجنسيات','طرق الدفع','تصنيفات المصروفات'] },
    { key:'users',    ar:'المستخدمون والأمان',       en:'Users & security', match:['المستخدمون','صلاحيات الأدوار','قيود دور الاستقبال','سجل الدخول','المصادقة الثنائية','قفل الشاشة'] },
    { key:'arkkan',   ar:'أركان',                    en:'Arkkan',           match:['أركان'] },
    { key:'reports',  ar:'التقارير والإشعارات',      en:'Reports & alerts', match:['ملخّص التعديلات','واتساب'] },
    { key:'data',     ar:'النسخ الاحتياطي والبيانات', en:'Backup & data',    match:['النسخ الاحتياطي','Google Drive','تنظيف السجلات','تصدير / استيراد','إعادة ضبط المصنع'] },
  ];
  const OTHER = { key:'other', ar:'أخرى', en:'Other' };
  const STORE = 'uxSettingsTab';
  let built = false;

  function titleOf(panel){
    const h = panel.querySelector('h3, h2');
    return h ? h.textContent.replace(/\s+/g, ' ').trim() : '';
  }
  function groupOf(panel){
    const t = titleOf(panel);
    for(const g of GROUPS) if(g.match.some(m => t.includes(m))) return g.key;
    return OTHER.key;
  }
  function lang(){ return document.documentElement.lang === 'en' ? 'en' : 'ar'; }

  function select(key){
    const view = document.getElementById('view-settings');
    if(!view) return;
    view.querySelectorAll(':scope > .panel').forEach(p => p.classList.toggle('ux-tab-hidden', p.dataset.uxGroup !== key));
    view.querySelectorAll('.ux-settings-tabs button').forEach(b => {
      const on = b.dataset.key === key;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    try{ localStorage.setItem(STORE, key); }catch(e){}
  }

  function relabel(){
    document.querySelectorAll('.ux-settings-tabs button').forEach(b=>{
      const g = GROUPS.find(x => x.key === b.dataset.key) || OTHER;
      b.textContent = g[lang()];
    });
  }

  function build(){
    const view = document.getElementById('view-settings');
    if(!view || built) return;
    const panels = Array.from(view.querySelectorAll(':scope > .panel'));
    if(!panels.length) return;
    built = true;
    const used = new Set();
    panels.forEach(p => { p.dataset.uxGroup = groupOf(p); used.add(p.dataset.uxGroup); });
    const bar = document.createElement('div');
    bar.className = 'ux-settings-tabs';
    bar.setAttribute('role', 'tablist');
    [...GROUPS, OTHER].filter(g => used.has(g.key)).forEach(g=>{
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.key = g.key;
      b.addEventListener('click', ()=> select(g.key));
      bar.appendChild(b);
    });
    const head = view.querySelector(':scope > .page-head');
    if(head) head.after(bar); else view.prepend(bar);
    relabel();
    let saved = null;
    try{ saved = localStorage.getItem(STORE); }catch(e){}
    select(used.has(saved) ? saved : GROUPS[0].key);
  }

  // أي كود يمرّر الشاشة إلى عنصر داخل لوحة مخفية بالتبويبات يُظهر تبويبها أولاً
  const origScroll = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function(){
    try{
      const p = this.closest && this.closest('#view-settings > .panel.ux-tab-hidden');
      if(p) select(p.dataset.uxGroup);
    }catch(e){}
    return origScroll.apply(this, arguments);
  };

  function start(){
    build();
    if(!built){ const t = setInterval(()=>{ build(); if(built) clearInterval(t); }, 500); setTimeout(()=>clearInterval(t), 30000); }
    new MutationObserver(relabel).observe(document.documentElement, { attributes:true, attributeFilter:['lang'] });
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
  window.uxSelectSettingsTab = select;
})();

/* 5) الصفحات الطويلة (المحاسبة ~6000px، التقارير، الحركات المالية...): شريط «انتقال سريع»
      أعلى الصفحة يضم عناوين أقسامها؛ النقر ينقل للقسم مباشرة بدل التمرير الطويل. */
(function(){
  'use strict';
  const VIEWS = ['accounting', 'reports', 'vault', 'bags', 'companies', 'courses', 'ledger'];
  const MIN_SECTIONS = 4;
  function build(viewId){
    const view = document.getElementById('view-' + viewId);
    if(!view || view.querySelector(':scope > .ux-jump')) return;
    const panels = Array.from(view.querySelectorAll(':scope > .panel:not(.page-head)')).filter(p => p.offsetParent !== null && p.querySelector('h3'));
    if(panels.length < MIN_SECTIONS) return;
    const bar = document.createElement('nav');
    bar.className = 'ux-jump';
    bar.setAttribute('aria-label', 'انتقال سريع لأقسام الصفحة');
    panels.forEach((p, i)=>{
      const h = p.querySelector('h3');
      const label = h.textContent.replace(/[▾▼]/g, '').replace(/\s+/g, ' ').trim();
      if(!label) return;
      if(!p.id) p.id = 'ux-sec-' + viewId + '-' + i;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label.length > 38 ? label.slice(0, 36) + '…' : label;
      b.title = label;
      b.addEventListener('click', ()=>{
        if(p.classList.contains('collapsed')){ const t = p.querySelector('.panel-collapse-toggle, [data-collapse-toggle]'); if(t) t.click(); }
        const y = p.getBoundingClientRect().top + window.scrollY - 120;
        window.scrollTo({ top: y, behavior: 'smooth' });
      });
      bar.appendChild(b);
    });
    const head = view.querySelector(':scope > .page-head');
    if(head) head.after(bar); else view.prepend(bar);
  }
  function onView(){
    const active = document.querySelector('.view.active');
    if(!active) return;
    const id = active.id.replace(/^view-/, '');
    if(VIEWS.includes(id)) setTimeout(()=> build(id), 300);
  }
  function start(){
    document.addEventListener('click', e=>{ if(e.target.closest && e.target.closest('[data-view]')) setTimeout(onView, 50); });
    onView();
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
