/* ============================================================
   نبض — Customer Workspace (ملف العميل) — Phase 4a
   ------------------------------------------------------------
   درج جانبي يعرض ملف العميل الكامل (هوية/مالية/دورة/حركات مرتبطة)
   فوق جدول العملاء القائم دون أي تغيير في مسارات الحفظ أو الحذف:
   - كل الأرقام تُحسب بدوال موجودة (total/paidTotal/remaining)
   - كل الإجراءات تفتح النماذج الحالية نفسها (openModal / تفويض
     data-invoice القائم / openVaultModal) — لا منطق جديد للكتابة
   الفتح: زر "فتح الملف" من قائمة الصف، أو نقر مزدوج على الصف.
   ============================================================ */

function cwStatusBadges(c){
  const badges = [];
  if(typeof pendingClientIdSet === 'function' && pendingClientIdSet().has(c.id)){
    badges.push('<span class="cw-badge warn">بانتظار اعتماد</span>');
  }
  if(c.suspended) badges.push('<span class="cw-badge muted">موقوف</span>');
  if(c.cancelled) badges.push('<span class="cw-badge danger">ملغي</span>');
  return badges.join('');
}

/* آخر الحركات المالية المرتبطة بالعميل (قراءة فقط):
   حركات تلقائية مربوطة بالمعرف + اليدوية المسجلة باسمه */
function cwRelatedMovements(c){
  return vaultTx
    .filter(t => t.autoClientId === c.id || String(t.clientName || '') === String(c.name || ''))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 6);
}

/* سجل نشاط هذا العميل تحديداً (قراءة فقط): نفلتر auditLog العام بمطابقة نصية
   لاسمه أو رقم هويته داخل وصف كل عملية — نفس أسلوب الربط النصي المستخدم أصلاً
   فى أماكن أخرى بالمشروع (مثال: module-companies.js) لعدم وجود clientId مُهيكل
   داخل بنية auditLog الحالية. صفر بيانات وهمية — كل سطر هنا عملية حقيقية مسجّلة. */
function cwClientActivity(c){
  if(typeof auditLog === 'undefined' || !Array.isArray(auditLog)) return [];
  const needles = [c.name, c.clientId].filter(Boolean).map(String);
  if(!needles.length) return [];
  return auditLog
    .filter(a => needles.some(n => String(a.description||'').includes(n)))
    .sort((a,b)=> b.ts - a.ts)
    .slice(0, 25);
}

function cwActivityHtml(c){
  const rows = cwClientActivity(c);
  if(!rows.length){
    return '<div class="hint">لا يوجد نشاط مسجَّل لهذا العميل بعد.</div>';
  }
  return '<div class="cw-activity">' + rows.map(a => `
    <div class="cw-activity-row ${escapeHtml(a.action||'')}">
      <span class="cw-act-dot"></span>
      <div>
        <div>${a.user ? '<b>'+escapeHtml(a.user)+'</b> ' : ''}${escapeHtml(a.description||a.section||'')}</div>
        <div class="cw-act-meta">${formatDateDisplay ? (new Date(a.ts)).toLocaleString('ar-SA') : ''}${a.section ? ' · '+escapeHtml(a.section) : ''}</div>
      </div>
    </div>`).join('') + '</div>';
}

/* ---- ملف العميل أصبح صفحة واحدة متصلة تعرض كل البيانات معاً (بدل تبويبات منفصلة
   كانت تخفي الأقسام عن بعضها) — الترتيب: الوضع المالي، الحركات المرتبطة، بيانات العميل،
   الدورة والحقائب، ثم سجل النشاط، كل قسم بعنوانه الخاص فى تمرير رأسي واحد. ---- */

/* صلاحية التدريب / الحقيبة:
   - إن وُجد تاريخ صلاحية صريح (جلب من أركان / مسجّل يدوياً) يُعرض كما هو.
   - وإلا تُحسب من تاريخ بداية الدورة الفعلي بنفس قاعدة «صلاحية التثقيف الصحي»
     في البرنامج: 3 سنوات ناقص يوم (بداية 2026-01-10 → نهاية 2029-01-09).
   القيمة المحسوبة عرض فقط — لا تُكتب في سجل العميل. */
function cwValidityText(c){
  if(!c) return '';
  const explicit = String(c.validityEndDate || '').trim();
  if(explicit) return explicit;
  const start = String(
    c.startDate ||
    (typeof actualCourseDateOf === 'function' ? actualCourseDateOf(c) : '') ||
    ''
  ).trim();
  if(!start) return '';
  const iso = start.replace(/\//g, '-').slice(0, 10);
  if(typeof FTCHealthEducation !== 'undefined' && FTCHealthEducation &&
     typeof FTCHealthEducation.calculateExpiry === 'function'){
    try { const v = FTCHealthEducation.calculateExpiry(iso); if(v) return v; } catch(e){}
  }
  const d = new Date(iso + 'T00:00:00');
  if(isNaN(d.getTime())) return '';
  d.setFullYear(d.getFullYear() + 3);
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

/* بطاقات بيانات الكرت (بيانات العميل + الدورة والحقائب) — دالة منفصلة حتى
   نحدّثها فوراً بعد "جلب من أركان" من غير إعادة فتح الكلت */
function cwInfoHtml(c){
  const row = (k, v) => v ? `<div class="cw-item"><small>${k}</small><b>${v}</b></div>` : '';
  return `
    <div class="cw-section">
      <h4>بيانات العميل</h4>
      <div class="cw-grid">
        ${row('رقم الهوية', escapeHtml(c.clientId || ''))}
        ${row('الجوال', phoneCellHtml ? phoneCellHtml(c.phone) : escapeHtml(c.phone || ''))}
        ${row('الجنسية', escapeHtml(c.nationality || ''))}
        ${row('تاريخ التسجيل', formatDateDisplay(c.date) || '')}
        ${row('الرقم المرجعي', escapeHtml(c.referNum || ''))}
        ${row('الشركة', escapeHtml(c.companyName || ''))}
        ${row('قناة الدفع', typeof paymentChannelsLabel === 'function' ? escapeHtml(paymentChannelsLabel(c)) : '')}
        ${row('البريد', escapeHtml(c.email || ''))}
      </div>
    </div>
    <div class="cw-section">
      <h4>الدورة والحقائب</h4>
      <div class="cw-grid">
        ${row('الدورة', escapeHtml(c.courseType || ''))}
        ${row('رقم الدورة', escapeHtml(c.courseNumber || ''))}
        ${row('رقم الفاتورة', c.invoice
          ? `<span class="invoice-cell">${typeof receiptsIndicatorHtml === 'function' ? receiptsIndicatorHtml(c.invoice, c) : ''}<button type="button" class="invoice-toggle" data-invoice-toggle="${escapeHtml(String(c.id))}" data-invoice="${escapeHtml(c.invoice)}" title="عرض إيصال أركان — معاينة وطباعة (يُحمّل تلقائياً إن لم يكن محفوظاً)">${escapeHtml(c.invoice)}</button></span>`
          : '')}
        ${row('قيمة الفاتورة', (c.coursePrice != null && c.coursePrice !== '') ? fmt(num(c.coursePrice)) : '')}
        ${row('تاريخ الدورة', formatDateDisplay(c.startDate) || '')}
        ${c.endDate ? row('تاريخ انتهاء الدورة', formatDateDisplay(c.endDate) || '') : ''}
        ${row('صلاحية التدريب / الحقيبة', formatDateDisplay(cwValidityText(c)) || '')}
        ${row('رقم إيصال الحقيبة', escapeHtml(c.bagInvoice || ''))}
        ${row('تاريخ الحقيبة', formatDateDisplay(c.bagPurchaseDate) || '')}
        ${row('الحقيبة', typeof bagSourceLabel === 'function' ? bagSourceLabel(c) : escapeHtml(c.bagSource || ''))}
        ${(c.bagPrice != null && c.bagPrice !== '') ? row('سعر الحقيبة', fmt(num(c.bagPrice))) : ''}
        ${(c.discount != null && Number(c.discount) !== 0) ? row('الخصم', fmt(num(c.discount))) : ''}
        ${(c.offerApplied && num(c.offerDiscountAmount) > 0) ? row('عروض الخصم', (typeof appliedOffersOf === 'function' ? appliedOffersOf(c) : []).map(o=>`${escapeHtml(o.name || 'عرض')}: ${fmt(num(o.amount))}`).join(' + ') || `${escapeHtml(c.offerNameSnapshot || 'عرض الخصم')} — ${fmt(num(c.offerDiscountAmount))}`) : ''}
        ${c.arkkanSubmission ? row('رفع لأركان', arkkanSubmissionLabel(c.arkkanSubmission)) : ''}
      </div>
    </div>
    <div class="cw-section" id="cw-exam-section">
      <h4>نتيجة الاختبار</h4>
      <div class="cw-exam-content">${typeof arkkanExamCardContent === 'function' ? arkkanExamCardContent(c) : ''}</div>
    </div>`;
}

function arkkanSubmissionLabel(s){
  if(!s) return '';
  const icons = { submitted: '✅', duplicate: '⚠️', unknown: '❓' };
  const st = `${icons[s.status] || ''} ${s.status === 'submitted' ? 'تم الرفع' : s.status === 'duplicate' ? 'مسجّل مسبقاً' : s.status || ''}`;
  const at = s.at ? new Date(s.at).toLocaleString() : '';
  const tip = s.msg ? String(s.msg).slice(0, 120) : '';
  return `<span title="${escapeHtml(tip)}">${st}${at ? ' — ' + escapeHtml(at) : ''}</span>`;
}

let _cwClientId = null; // العميل المفتوح حالياً في الكرت (لزرار جلب أركان)

function openClientWorkspace(id){
  const c = clients.find(x => x.id === id);
  if(!c) return;
  _cwClientId = id;
  const ov = $('#client-workspace-overlay');
  if(!ov) return;

  $('#cw-name').textContent = c.name || 'بدون اسم';
  $('#cw-badges').innerHTML = cwStatusBadges(c);

  /* ---- الملخص المالي (تبويب نظرة عامة) ---- */
  const tt = total(c), pd = paidTotal(c), rem = Math.max(tt - pd, 0);
  const pct = tt > 0 ? Math.min(100, Math.round((pd / tt) * 100)) : (pd > 0 ? 100 : 0);
  const finHtml = `
    <div class="cw-section">
      <h4>الوضع المالي</h4>
      <div class="cw-fin-row">
        <div><small>الإجمالي</small><b>${fmt(tt)}</b></div>
        <div class="ok"><small>المدفوع</small><b>${fmt(pd)}</b></div>
        <div class="${rem > 0 ? 'due' : 'ok'}"><small>المتبقي</small><b>${fmt(rem)}</b></div>
      </div>
      <div class="cw-bar"><i style="width:${pct}%"></i></div>
      <div class="cw-bar-cap">سُدد ${pct}% من إجمالي المستحق${c.creditDays ? ` · آجل ${escapeHtml(String(c.creditDays))} يوم` : ''}${c.clientTaxNumber ? ` · الرقم الضريبي: ${escapeHtml(c.clientTaxNumber)}` : ''}</div>
    </div>`;

  /* ---- الحركات المرتبطة (قراءة فقط) — تبويب نظرة عامة ---- */
  const moves = cwRelatedMovements(c);
  const movesHtml = `
    <div class="cw-section">
      <h4>آخر الحركات المالية المرتبطة</h4>
      ${moves.length ? `<div class="cw-moves">${moves.map(t => `
        <div class="cw-move">
          <span class="stamp ${t.type === 'in' ? 'paid' : 'owe'}">${t.type === 'in' ? 'قبض' : 'صرف'}</span>
          <b>${fmt(num(t.amount))}</b>
          <span class="cw-move-meta">${formatDateDisplay(t.date) || ''} ${t.notes ? '· ' + escapeHtml(String(t.notes)).slice(0, 40) : ''}</span>
        </div>`).join('')}</div>`
      : '<div class="hint">لا توجد حركات مالية مرتبطة بهذا العميل بعد</div>'}
    </div>`;

  /* ---- بطاقات البيانات (تبويب البيانات) ---- */
  const infoHtml = cwInfoHtml(c);

  /* ---- سجل النشاط ---- */
  const activityHtml = `<div class="cw-section"><h4>سجل النشاط</h4>${cwActivityHtml(c)}</div>`;

  $('#cw-body').innerHTML = finHtml + movesHtml + infoHtml + activityHtml;

  /* ---- الإجراءات: نفس فتحات النماذج القائمة بالضبط ---- */
  const foot = $('#cw-foot');
  const acts = [];
  if(typeof canReceptionEditClient !== 'function' || canReceptionEditClient(c)){
    acts.push(`<button type="button" class="btn btn-gold btn-sm" id="cw-edit">تعديل البيانات</button>`);
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan" title="جلب البيانات الناقصة من منصة أركان وحفظها في بيانات العميل تلقائياً — ويجلب الرقم المرجعي أولاً إن كان ناقصاً">⏬ جلب من أركان</button>`);
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan-refnum" title="جلب الرقم المرجعي لهذا العميل من منصة إدارة النظام وحفظه في الحقل">🔖 الرقم المرجعي</button>`);
acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan-attach" title="إلحاق المتدرب بدورة في «مهام مركز التثقيف» — اكتب رقم الدورة (مثال: FHD1040)">📚 إلحاق بدورة</button>`);
acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan-reattach" title="re-attach">🔄 إعادة لحاق</button>`);
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan-receipts" title="تحميل إيصال الدورة + إيصال الحقيبة كملف PDF على الجهاز">📥 الإيصالات</button>`);
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-exam-sync" title="جلب نتيجة الاختبار الأخيرة من أركان وتحديث شارة النتيجة في شيت العملاء">🔄 مزامنة النتيجة</button>`);
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-arkkan-submit" title="رفع طلب متدرب لهذا العميل إلى بوابة الحقيبة التثقيفية — النوع ذكر، والبلدية أمانة منطقة الرياض -- بلدية الخرج">⬆️ رفع لأركان</button>`);
  }
  acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-invoice">الفاتورة</button>`);
  if(canAccessView('vault') && typeof openVaultModal === 'function'){
    acts.push(`<button type="button" class="btn btn-ghost btn-sm" id="cw-vault">حركة مالية</button>`);
  }
  foot.innerHTML = acts.join('');

  $('#cw-edit')?.addEventListener('click', () => { closeClientWorkspace(); openModal(c.id); });
  $('#cw-invoice')?.addEventListener('click', () => {
    // نعيد استخدام معالج الفاتورة القائم كما هو (تفويض document على data-invoice)
    closeClientWorkspace();
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-invoice', c.id);
    b.style.display = 'none';
    document.body.appendChild(b);
    b.click();
    b.remove();
  });
  $('#cw-vault')?.addEventListener('click', () => { closeClientWorkspace(); openVaultModal(null); });

  ov.classList.add('show');
  // كل فتح يبدأ من أعلى الدرج — لا نُبقي تمرير العميل السابق
  // (بعد إظهار الـ overlay حتى يُطبَّق التمرير على عنصر له layout فعلي)
  const drawerBody = ov.querySelector('.drawer-body');
  if (drawerBody) drawerBody.scrollTop = 0;
}

function closeClientWorkspace(){
  $('#client-workspace-overlay')?.classList.remove('show');
}

/* --- الربط: زر قائمة الصف + نقر مزدوج + إغلاق --- */
document.addEventListener('click', e => {
  const wid = e.target.dataset ? e.target.dataset.workspace : null;
  if(wid){ openClientWorkspace(wid); return; }
  if(e.target.id === 'btn-cw-close'){ closeClientWorkspace(); return; }
  if(e.target.id === 'cw-arkkan' && _cwClientId){ arkkanFetchCardButton(_cwClientId, e.target); return; }
  if(e.target.id === 'cw-arkkan-refnum' && _cwClientId){ arkkanRefNumCardButton(_cwClientId, e.target); return; }
if(e.target.id === 'cw-arkkan-attach' && _cwClientId){ arkkanAttachCourseOpen(_cwClientId); return; }
if(e.target.id === 'cw-arkkan-reattach' && _cwClientId){ arkkanReattachCourseCardButton(_cwClientId); return; }
  if(e.target.id === 'cw-arkkan-receipts' && _cwClientId){ arkkanReceiptsCardButton(_cwClientId, e.target); return; }
  if(e.target.id === 'cw-exam-sync' && _cwClientId){ arkkanExamSyncCard(_cwClientId, e.target); return; }
  if(e.target.id === 'cw-arkkan-submit' && _cwClientId){ arkkanSubmitCardButton(_cwClientId, e.target); return; }
  if(e.target.id === 'client-workspace-overlay') closeClientWorkspace();
});
document.addEventListener('keydown', e => {
  if(e.key === 'Escape' && $('#client-workspace-overlay')?.classList.contains('show')) closeClientWorkspace();
});
// نطاق فتح الكرت بالنقر المزدوج مقصور على اسم العميل فقط (span.client-name-trigger) —
// وليس أي مكان آخر في الصف (كان أي دبل كليك في أي خلية بالصف كله يفتح الكرت، ما كان
// يتعارض أحياناً مع تحديد نص داخل خلايا أخرى مثل الهاتف/رقم الهوية بالنقر المزدوج).
$('#table-body')?.addEventListener('dblclick', e => {
  const nameEl = e.target.closest('.client-name-trigger');
  if(!nameEl) return;
  const id = nameEl.dataset.workspaceName;
  if(id) openClientWorkspace(id);
});
