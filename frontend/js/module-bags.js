/* ---------------- Bags / Inventory ---------------- */
/* سجل "قيد الاعتماد" (سجّله موظف الاستقبال بانتظار اعتماد الأدمن) لا يدخل إجماليات
   المخزون/الرصيد/المصروف حتى يُعتمد — نفس مبدأ الخزنة والدورات. هذه الحالة تُخزَّن في
   recordMeta.bagStock (لا داخل سجل bagStock نفسه)، وتُستعاد أيضاً من اللقطة المحلية عند
   إعادة فتح البرنامج (cacheOnly). */
function isBagStockRecordPending(b){
  const m = (typeof recordMeta==='object' && recordMeta && recordMeta.bagStock) ? recordMeta.bagStock[b && b.id] : null;
  return !!(m && m.status === 'pending');
}
/* إعادة احتساب دفتر تمويل مخزون الحقائب بالكامل من البداية، بحيث تبقى النتائج صحيحة
   حتى لو تم حذف عملية قديمة من المنتصف. السجلات القديمة (بدون type) تُعامل كإضافة
   كمية ثابتة يدوياً كما كانت سابقاً، دون التأثير على الرصيد. سجلات "قيد الاعتماد" لا
   تُحتسب إطلاقاً في دفتر التمويل (لا في الرصيد ولا في عدد الحقائب) حتى يعتمدها الأدمن. */
function recalcBagFundLedger(){
  const price = num(settings.bagPrice) || DEFAULT_SETTINGS.bagPrice;
  let bags = 0, balance = 0;
  const sorted = bagStock.slice().sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  sorted.forEach(entry=>{
    if(isBagStockRecordPending(entry)) return;
    if(!entry.type){
      bags += num(entry.qty);
      entry.balanceBefore = balance;
      entry.balanceAfter = balance;
      return;
    }
    entry.balanceBefore = balance;
    if(entry.manualQty){
      // عدد الحقائب أُدخل يدوياً من المستخدم كرقم فعلي حقيقي (مثلاً من فاتورة شراء) — يُعتمد كما هو ولا يُعاد
      // اشتقاقه من المبلغ وسعر الحقيبة الحالي، حتى لا يتأثر "المخزون الحالي" بأي تغيير لاحق في السعر بالإعدادات.
      // "سعر الوحدة" هنا يُحسب من المبلغ الفعلي المدخل (إن وُجد) لتبقى "إجمالي المصروف على الحقائب" دقيقة أيضاً،
      // ولا نلمس الرصيد التراكمي (balance) لأن هذه العملية غير مرتبطة بآلية "تجميع مبالغ جزئية حتى تكتمل حقيبة".
      const qtySigned = entry.type==='withdraw' ? -Math.abs(entry.manualQty) : Math.abs(entry.manualQty);
      entry.qty = qtySigned;
      entry.unitPrice = entry.amount ? Math.round((num(entry.amount)/Math.abs(entry.manualQty))*10000)/10000 : price;
      bags += qtySigned;
      entry.balanceAfter = balance;
      return;
    }
    if(entry.type==='withdraw'){
      const totalValue = bags*price + balance - num(entry.amount);
      const newBags = Math.floor(totalValue/price);
      entry.qty = newBags - bags;
      entry.unitPrice = price;
      bags = newBags;
      balance = totalValue - newBags*price;
    }else if(entry.type==='issue'){
      // تسليم حقيبة لعميل من المخزون: ينقص عدد الحقائب المتاحة فقط بمقدار حقيبة واحدة، دون أي أثر على الرصيد المالي
      // أو على "إجمالي المصروف على الحقائب" (قيمتها محتسبة أصلاً ضمن مشتريات المخزون السابقة عبر عمليات الإيداع،
      // وتسليمها لعميل ليس عملية شراء أو صرف مالي جديد)
      entry.qty = -1;
      entry.unitPrice = 0;
      bags -= 1;
      entry.balanceAfter = balance;
      return;
    }else{
      const combined = balance + num(entry.amount);
      const addedBags = Math.floor(combined/price);
      entry.qty = addedBags;
      entry.unitPrice = price;
      bags += addedBags;
      balance = combined - addedBags*price;
    }
    entry.balanceAfter = balance;
  });
  settings.bagFundBalance = Math.round(balance*100)/100;
  return bags;
}
function bagStockTotals(){
  // نحسب صافي حركات التمويل الفعلية فقط (إيداع/سحب) من سجل مخزون الحقائب — أي سجلات "تسليم" (issue)
  // قديمة متبقية من نسخ سابقة يتم تجاهلها هنا، لأن الخصم الفعلي أصبح مرتبطاً ربطاً مباشراً وكاملاً
  // بعدد العملاء الذين حالتهم "bagSource==='stock'" في شيت العملاء نفسه — وهو بالضبط نفس المصدر الذي
  // يُبنى منه "سجل عمليات شراء الحقائب المكتملة للعملاء". بهذا يبقى "المخزون الحالي" مطابقاً دائماً لذلك
  // السجل تلقائياً، بغض النظر عن الشاشة أو الاستيراد الذي سجّل عملية الشراء (شيت العملاء، شيت الدورات
  // عبر خانة الشراء السريعة، الاستيراد الجماعي لبيانات العملاء، استيراد متدربين حوالة شركة... أو أي شاشة مستقبلية)،
  // دون الحاجة لأي مزامنة يدوية أو سجل وسيط.
  const fundingQty = bagStock.reduce((s,x)=> (x.type==='issue' || isBagStockRecordPending(x)) ? s : s+num(x.qty), 0);
  const spentBulk = bagStock.reduce((s,x)=> (x.type==='issue' || isBagStockRecordPending(x)) ? s : s+num(x.qty)*num(x.unitPrice), 0);
  const issuedToClients = clients.filter(c=>c.bagSource==='stock' && !c.suspended).length;
  const purchasedQty = fundingQty - issuedToClients;
  return {purchasedQty, spentBulk, fundingQty, issuedToClients};
}
function bagStockFiltered(){
  const dfrom = $('#bst-date-from')?.value || '';
  const dto = $('#bst-date-to')?.value || '';
  const q = ($('#bst-search')?.value || '').trim().toLowerCase();
  // نستبعد عمليات "تسليم لعميل من المخزون" (type==='issue') من سجل التمويل نفسه وتصديره ومجموع الفترة:
  // هذا السجل مخصص لحركات التمويل الفعلية (إيداع/سحب) فقط. الخصم الفعلي من "المخزون الحالي" يبقى يعمل
  // كالمعتاد لأنه يُحسب من bagStockTotals() على كامل السجل بدون هذا الفلتر.
  return bagStock.filter(b=>{
    if(b.type==='issue') return false;
    if(dfrom && (!b.date || b.date<dfrom)) return false;
    if(dto && (!b.date || b.date>dto)) return false;
    if(q){
      const typeLabel = (b.type==='withdraw' ? 'سحب' : (b.type==='deposit' ? 'إيداع' : 'إضافة يدوية'));
      const amount = b.amount!==undefined ? String(b.amount) : String(num(b.qty)*num(b.unitPrice));
      const hay = [b.notes, b.method, typeLabel, amount, String(b.qty), String(b.balanceAfter!==undefined?b.balanceAfter:'')]
        .map(v=>String(v||'').toLowerCase());
      if(!hay.some(v=>v.includes(q))) return false;
    }
    return true;
  });
}
let pendingBagsPageState = {page:1, sig:''};
let bagStockPageState = {page:1, sig:''};
function renderBagFinanceLinkToggle(){
  const btn = $('#btn-toggle-bagfinancelink');
  const status = $('#bagfinancelink-status');
  if(!btn || !status) return;
  const enabled = settings.bagFinanceLinkEnabled!==false;
  status.textContent = enabled ? '✅ الربط مُفعَّل حالياً' : '⛔ الربط مُلغى حالياً';
  status.style.color = enabled ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)';
  btn.textContent = enabled ? 'إلغاء الربط' : 'تفعيل الربط';
  btn.className = enabled ? 'btn btn-danger btn-sm' : 'btn btn-primary btn-sm';
}
$('#btn-toggle-bagfinancelink')?.addEventListener('click', async ()=>{
  await withBtnLoading($('#btn-toggle-bagfinancelink'), async ()=>{
  const enabled = settings.bagFinanceLinkEnabled!==false;
  settings.bagFinanceLinkEnabled = !enabled;
  await saveSettings();
  await logAudit('edit','الإعدادات', settings.bagFinanceLinkEnabled
    ? 'تم تفعيل ربط عمليات مخزون الحقائب بالحركات المالية تلقائياً'
    : 'تم إلغاء ربط عمليات مخزون الحقائب بالحركات المالية تلقائياً (العمليات الجديدة لن تُنشئ حركات مالية، والحركات القديمة تبقى كما هي)');
  renderBagFinanceLinkToggle();
  showToast(settings.bagFinanceLinkEnabled ? 'تم تفعيل الربط' : 'تم إلغاء الربط');

  });});

/* ── الصناديق الأربعة: كل عملية تمويل/سحب للحقائب تُرحَّل لصندوقها المستقل ── */
const BAG_BOXES = [
  { dest:'vault',    name:'الخزنة (كاش)',  color:'gold' },
  { dest:'bank',     name:'البنك',         color:'teal' },
  { dest:'network',  name:'شبكة المركز',   color:'navy' },
  { dest:'network2', name:'شبكة المستوصف', color:'purple' },
];
function bagBoxLabel(box){ const b = BAG_BOXES.find(x=>x.dest===box); return b ? b.name : 'بدون صندوق'; }
// الصندوق الافتراضي لطريقة الدفع: وجهة طريقة الدفع في الإعدادات (والأسماء القديمة للكاش → الخزنة)
function bagBoxForMethod(method){
  const m = String(method||'').trim();
  if(['سحب نقدي','كاش مباشر','إيداع كاش في الحساب البنكي'].includes(m)) return 'vault';
  const ch = (settings.channels||[]).find(c=>c.name===m);
  const dest = ch ? ch.dest : '';
  return BAG_BOXES.some(b=>b.dest===dest) ? dest : '';
}
// صندوق عملية قديمة لم يُحفظ لها صندوق: من الحركة المالية المرتبطة بها إن وُجدت
function bagBoxOf(entry){
  if(!entry) return '';
  if(Object.prototype.hasOwnProperty.call(entry, 'box')) return entry.box || '';
  const linked = vaultTx.find(t=>t.bagStockRef===entry.id && !t.deletedAt);
  return linked ? (linked.destination||'vault') : '';
}
function buildBagBoxTx(entry, box){
  const isW = entry.type==='withdraw';
  const label = bagBoxLabel(box);
  const extra = entry.notes ? ' — '+entry.notes : '';
  return {
    id: uid(), seq: allocVaultSeq(box), createdAt: Date.now(),
    type: isW ? 'in' : 'out', date: entry.date, amount: entry.amount, method: entry.method,
    notes: isW ? `سحب من حساب تمويل مخزون الحقائب إلى ${label}${extra}` : `تمويل مخزون الحقائب من ${label} (${entry.method||'—'})${extra}`,
    clientId: '', clientName: '', manual: isW ? 'سحب من مخزون الحقائب' : '',
    category: isW ? 'تمويل مخزون الحقائب (سحب)' : 'تمويل مخزون الحقائب (إيداع)',
    destination: box, networkInvoice: '',
    bagStockRef: entry.id
  };
}
function syncBagBoxFromMethod(force){
  const boxEl = $('#bs-box');
  if(!boxEl || (!force && boxEl.dataset.touched==='1')) return;
  boxEl.value = bagBoxForMethod($('#bs-method')?.value);
}
$('#bs-method')?.addEventListener('change', ()=>{ const b=$('#bs-box'); if(b) b.dataset.touched=''; syncBagBoxFromMethod(true); });
$('#bs-box')?.addEventListener('change', ()=>{ const b=$('#bs-box'); if(b) b.dataset.touched='1'; });

function renderBagBoxCards(){
  const el = $('#bag-box-cards');
  if(!el) return;
  const live = vaultTx.filter(t=>t.bagStockRef && !t.deletedAt);
  el.innerHTML = BAG_BOXES.map(b=>{
    const rows = live.filter(t=>(t.destination||'vault')===b.dest);
    const out = rows.filter(t=>t.type==='out').reduce((s,t)=>s+num(t.amount),0);
    const back = rows.filter(t=>t.type==='in').reduce((s,t)=>s+num(t.amount),0);
    return `<div class="card acc-box-card acc-box-${b.dest}">
      <div class="k">${escapeHtml(b.name)}</div>
      <div class="v ${b.color}">${fmt(out - back)}</div>
      <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px; line-height:1.7;">
        خرج للتمويل: <b class="mono">${fmt(out)}</b><br>رجع من السحب: <b class="mono">${fmt(back)}</b> · ${rows.length} عملية
      </div>
    </div>`;
  }).join('');
}

function renderBags(){
  $('#set-bagprice').value = settings.bagPrice;
  renderBagFinanceLinkToggle();
  if($('#bs-fixed-price')) $('#bs-fixed-price').textContent = fmt(num(settings.bagPrice));
  if($('#bs-current-balance')) $('#bs-current-balance').textContent = fmt(num(settings.bagFundBalance));
  if($('#bs-date') && !$('#bs-date').value) $('#bs-date').value = todayISO();
  // طرق الدفع الموحدة (نفس طرق الدفع المُعرَّفة في الإعدادات — يطابق شيت "الحركات المالية")
  if($('#bs-method')){
    const bsMethodVal = $('#bs-method').value;
    populateSelect($('#bs-method'), settings.channels.map(c=>c.name), false);
    if(settings.channels.some(c=>c.name===bsMethodVal)) $('#bs-method').value = bsMethodVal;
    else { const vaultCh = settings.channels.find(c=>c.dest==='vault'); $('#bs-method').value = vaultCh ? vaultCh.name : settings.channels[0]?.name || ''; }
    if(!editingBagStockId) syncBagBoxFromMethod(false);
  }
  renderBagBoxCards();

  const pendingBuy = clients.filter(c=>c.bagSource==='buy' && c.bagStatus!=='purchased' && !c.suspended);
  const purchasedBuy = clients.filter(c=>c.bagSource==='buy' && c.bagStatus==='purchased' && !c.suspended);
  const ownBag = clients.filter(c=>c.bagSource==='own' && !c.suspended);
  const {purchasedQty, spentBulk} = bagStockTotals();
  const availableStock = purchasedQty;
  const spentDirect = purchasedBuy.reduce((s,c)=>s+num(c.bagPrice),0);
  const totalSpent = spentBulk + spentDirect;
  const totalCollected = clients.reduce((s,c)=>s+bagAmount(c),0);

  $('#bag-cards').innerHTML = `
    <div class="card">
      <div class="k" style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
        <span>المخزون الحالي</span>
        <button type="button" class="btn btn-ghost btn-sm" data-refresh-bagstock style="padding:1px 8px; font-size:11px; line-height:1.6;" title="إعادة حساب كل أرقام الحقائب من جديد من مصدرها الفعلي">↻ تحديث</button>
      </div>
      <div class="v ${availableStock<0?'red':''}">${availableStock}</div>
    </div>
    <div class="card"><div class="k">حقائب مطلوب شراؤها</div><div class="v red">${pendingBuy.length}</div></div>
    <div class="card"><div class="k">عملاء وفّروا بحقيبتهم الخاصة</div><div class="v teal">${ownBag.length}</div></div>
    <div class="card"><div class="k">إجمالي المصروف على الحقائب</div><div class="v gold">${fmt(totalSpent)}</div></div>
    <div class="card"><div class="k">حصيلة الحقائب من العملاء</div><div class="v">${fmt(totalCollected)}</div></div>
    <div class="card"><div class="k">الفرق (محصّل - مصروف)</div><div class="v ${ (totalCollected-totalSpent) < 0 ? 'red':''}">${fmt(totalCollected-totalSpent)}</div></div>
  `;

  const pendingBagsSearchTerm = ($('#pending-bags-search')?.value || '').trim();
  const pendingBuyFiltered = (pendingBagsSearchTerm
    ? pendingBuy.filter(c=>String(c.clientId||'').includes(pendingBagsSearchTerm))
    : pendingBuy
  ).slice().sort((a,b)=> (b.date||'').localeCompare(a.date||''));

  if($('#pending-bags-total')){
    const pendingBuyTotalValue = pendingBuyFiltered.reduce((s,c)=>s+num(c.bagPrice),0);
    $('#pending-bags-total').innerHTML = `العدد: <span style="color:var(--red);">${pendingBuyFiltered.length}</span> — القيمة الإجمالية: <span style="color:var(--red);">${fmt(pendingBuyTotalValue)}</span>`;
  }

  const pendingBagsPageRows = applyGenericPagination('pendingbags', pendingBuyFiltered, pendingBagsPageState, [
    pendingBagsSearchTerm
  ]);
  $('#pending-bags-table').innerHTML = pendingBuyFiltered.length ? `
    <div class="table-scroll cards-mobile">
    <table>
      <thead><tr><th>العميل</th><th>رقم الهوية</th><th>رقم الهاتف</th><th>الرقم المرجعي</th><th>الدورة</th><th>تاريخ التسجيل</th><th>قيمة الحقيبة</th><th></th></tr></thead>
      <tbody>${pendingBagsPageRows.map(c=>`
        <tr>
          <td data-label="العميل">${escapeHtml(c.name)}</td>
          <td class="mono" data-label="رقم الهوية">${escapeHtml(c.clientId||'—')}</td>
          <td class="mono" data-label="رقم الهاتف">${escapeHtml(c.phone||'—')}</td>
          <td class="mono" data-label="الرقم المرجعي">${escapeHtml(c.referNum||'—')}</td>
          <td data-label="الدورة">${escapeHtml(c.courseType||'')}</td>
          <td class="mono" data-label="تاريخ التسجيل">${formatDateDisplay(c.date)||'—'}</td>
          <td class="mono" data-label="قيمة الحقيبة">${fmt(num(c.bagPrice))}</td>
          <td class="card-full" data-label="" style="white-space:nowrap;">
            <button class="btn btn-ghost btn-sm" data-fromstock="${c.id}">تسليم من المخزون</button>
          </td>
        </tr>`).join('')}</tbody>
    </table>
    </div>` : `<div class="empty-state" style="padding:20px;">لا توجد حقائب معلّقة — كل الحقائب المطلوبة تم شراؤها 👍</div>`;

  // الترتيب بحسب تاريخ العملية الفعلي (date) تنازلياً — الأحدث أولاً — وليس بحسب ترتيب الإدخال في المصفوفة
  // (كان .reverse() يعتمد فقط على ترتيب الإضافة، فتظهر عملية بتاريخ قديم أُضيفت مؤخراً في أول السجل خطأً).
  // عند تساوي التاريخ، الأحدث إدخالاً (createdAt) يظهر أولاً للحفاظ على ترتيب ثابت ومتوقع.
  const bagStockRows = bagStockFiltered().slice().sort((a,b)=>{
    const d = (b.date||'').localeCompare(a.date||'');
    if(d !== 0) return d;
    const c = (b.createdAt||0)-(a.createdAt||0);
    if(c !== 0) return c;
    return String(a.id||'').localeCompare(String(b.id||''));
  });
  if($('#bagstock-period-deposit-total')){
    const periodNetQty = bagStockFiltered().reduce((s,b)=> isBagStockRecordPending(b) ? s : s+num(b.qty), 0);
    $('#bagstock-period-deposit-total').textContent = periodNetQty;
  }
  const bagStockPageRows = applyGenericPagination('bagstock', bagStockRows, bagStockPageState, [
    $('#bst-search')?.value, $('#bst-date-from')?.value, $('#bst-date-to')?.value
  ]);
  $('#bag-stock-body').innerHTML = bagStockRows.length ? bagStockPageRows.map(b=>{
    const typeLabel = (b.type==='withdraw' ? 'سحب' : (b.type==='deposit' ? 'إيداع' : (b.type==='issue' ? 'تسليم لعميل من المخزون' : 'إضافة يدوية (سجل قديم)'))) + (b.manualQty ? ' (عدد فعلي)' : '');
    const typeColor = b.type==='withdraw' ? 'red' : (b.type==='deposit' ? 'teal' : (b.type==='issue' ? 'red' : ''));
    const bMeta = (typeof recordMeta==='object' && recordMeta && recordMeta.bagStock) ? recordMeta.bagStock[b.id] : null;
    const isBPending = !!(bMeta && bMeta.status==='pending');
    const qtyDisplay = num(b.qty)>0 ? `+${b.qty}` : `${b.qty}`;
    const amountDisplay = b.amount!==undefined ? fmt(num(b.amount)) : fmt(num(b.qty)*num(b.unitPrice));
    return `
    <tr>
      <td class="mono" data-label="التاريخ">${b.date||'—'}</td>
      <td class="${typeColor}" data-label="النوع">${typeLabel}${isBPending ? ' <span class="stamp owe" title="سجّلها الاستقبال — بانتظار اعتماد الأدمن، لا تدخل إجماليات المخزون/الحقائب للأدوار الأخرى حتى الاعتماد">⏳ قيد الاعتماد</span>' : ''}</td>
      <td class="mono" data-label="المبلغ">${amountDisplay}</td>
      <td class="mono ${num(b.qty)<0?'red':''}" data-label="الكمية">${qtyDisplay}</td>
      <td class="mono" data-label="الرصيد بعدها">${b.balanceAfter!==undefined ? fmt(num(b.balanceAfter)) : '—'}</td>
      <td data-label="طريقة الدفع">${escapeHtml(b.method||'')}</td>
      <td data-label="ملاحظات">${truncateNotesHtml(b.notes||'')}</td>
      <td class="card-full" data-label="" style="white-space:nowrap;">
        ${(isBPending && currentUserRole==='admin') ? `<button class="btn btn-gold btn-sm" data-approvestock="${b.id}" title="اعتماد هذه العملية لتدخل في إجماليات المخزون والحقائب">✅ اعتماد</button><button class="btn btn-danger btn-sm" data-rejectstock="${b.id}" title="رفض وحذف هذا التسجيل المعلّق نهائياً">✖ رفض</button>` : ''}
        ${b.type && b.type!=='issue' ? `<button class="btn btn-ghost btn-sm" data-editstock="${b.id}">${tr('edit')}</button>` : ''}
        <button class="btn btn-danger btn-sm" data-delstock="${b.id}">${tr('delete')}</button>
      </td>
    </tr>`;
  }).join('') : `<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:20px;">لا توجد عمليات تمويل مسجّلة</td></tr>`;

  const methodTotals = {};
  bagStock.forEach(b=>{ if(isBagStockRecordPending(b)) return; const k=b.method||'غير محدد'; methodTotals[k]=(methodTotals[k]||0)+num(b.qty)*num(b.unitPrice); });
  purchasedBuy.forEach(c=>{ const k=c.bagPaymentMethod||'غير محدد'; methodTotals[k]=(methodTotals[k]||0)+num(c.bagPrice); });
  drawBars('#chart-bag-method', Object.entries(methodTotals).sort((a,b)=>b[1]-a[1]).map(([k,v])=>[k, Math.round(v*100)/100]));

  renderClientBagPurchases();
  renderOwnBagClients();
}

/* سجل العملاء الذين وفّروا حقيبتهم الخاصة (bagSource === 'own') */
function ownBagClientsFiltered(){
  const q = ($('#ownbag-search')?.value || '').trim().toLowerCase();
  const year = $('#ownbag-year-filter')?.value || '';
  let rows = clients.filter(c=>c.bagSource==='own' && !c.suspended);
  if(q){
    rows = rows.filter(c=> [c.name,c.clientId,c.phone].some(v=> String(v||'').toLowerCase().includes(q)));
  }
  if(year) rows = rows.filter(c=> c.date && c.date.slice(0,4)===year);
  rows.sort((a,b)=> (b.date||'').localeCompare(a.date||''));
  return rows;
}
function populateOwnBagYearFilter(){
  const sel = $('#ownbag-year-filter');
  if(!sel) return;
  const years = new Set();
  clients.forEach(c=>{
    if(c.bagSource==='own' && !c.suspended && c.date && c.date.length>=4) years.add(c.date.slice(0,4));
  });
  const sortedYears = [...years].sort((a,b)=>b.localeCompare(a));
  const current = sel.value;
  sel.innerHTML = '<option value="">كل السنوات</option>' + sortedYears.map(y=>`<option value="${y}">${y}</option>`).join('');
  if(sortedYears.includes(current)) sel.value = current;
}
let ownbagPageState = {page:1, sig:''};
function renderOwnBagClients(){
  const body = $('#own-bag-clients-body');
  if(!body) return;
  populateOwnBagYearFilter();
  const rows = ownBagClientsFiltered();
  if($('#ownbag-total')) $('#ownbag-total').innerHTML = `العدد: <span style="color:var(--teal);">${rows.length}</span>`;
  const pageRows = applyGenericPagination('ownbag', rows, ownbagPageState, [$('#ownbag-search')?.value, $('#ownbag-year-filter')?.value]);
  body.innerHTML = rows.length ? pageRows.map(c=>`
    <tr>
      <td data-label="الاسم">${escapeHtml(c.name||'—')}</td>
      <td class="mono" data-label="رقم الهوية">${escapeHtml(c.clientId||'—')}</td>
      <td data-label="الجنسية">${escapeHtml(c.nationality||'—')}</td>
      <td class="mono" data-label="رقم الهاتف">${escapeHtml(c.phone||'—')}</td>
      <td data-label="الدورة">${escapeHtml(c.courseType||'—')}</td>
      <td class="mono" data-label="رقم الفاتورة">${c.invoice
        ? `<span class="invoice-cell">
            ${typeof receiptsIndicatorHtml === 'function' ? receiptsIndicatorHtml(c.invoice, c) : ''}
            <button type="button" class="invoice-toggle" data-invoice-toggle="${c.id}" data-invoice="${escapeHtml(c.invoice)}" title="عرض إيصال أركان — معاينة وطباعة (يُحمّل تلقائياً إن لم يكن محفوظاً)">${escapeHtml(c.invoice)}</button>
          </span>`
        : '—'}</td>
      <td class="mono" data-label="تاريخ التسجيل">${formatDateDisplay(c.date)||'—'}</td>
      <td class="mono" data-label="فاتورة الحقيبة الخاصة">${c.bagInvoice
        ? `<span class="invoice-cell">
            ${typeof receiptsIndicatorHtml === 'function' ? receiptsIndicatorHtml(c.bagInvoice, { clientId: c.clientId, invoice: c.bagInvoice, courseNumber: '' }) : ''}
            <button type="button" class="invoice-toggle" data-invoice-toggle="${c.id}" data-invoice="${escapeHtml(c.bagInvoice)}" data-invoice-kind="bag" title="عرض إيصال الحقيبة — معاينة وطباعة (يُحمّل تلقائياً إن لم يكن محفوظاً)">${escapeHtml(c.bagInvoice)}</button>
          </span>`
        : '—'}</td>
      <td class="mono" data-label="تاريخ الحقيبة الخاصة">${formatDateDisplay(c.bagOwnDate || c.bagPurchaseDate)||'—'}</td>
    </tr>`).join('') : `<tr><td colspan="9" style="text-align:center; color:var(--text-muted); padding:20px;">لا يوجد عملاء وفّروا حقيبتهم الخاصة</td></tr>`;
}
onSearchInput('#ownbag-search', renderOwnBagClients);
$('#ownbag-year-filter')?.addEventListener('change', renderOwnBagClients);
bindGenericPagination('ownbag', ownbagPageState, renderOwnBagClients);
$('#btn-export-ownbag')?.addEventListener('click', ()=>{
  const headers = ['الاسم','رقم الهوية','الجنسية','رقم الهاتف','الدورة','رقم الفاتورة','تاريخ التسجيل','فاتورة الحقيبة الخاصة','تاريخ الحقيبة الخاصة'];
  const rows = ownBagClientsFiltered().map(c=>[c.name,c.clientId,c.nationality,c.phone,c.courseType,c.invoice,c.date,c.bagInvoice||'',c.bagOwnDate || c.bagPurchaseDate||'']);
  const csv = '\uFEFF'+[headers, ...rows].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'عملاء_حقائبهم_الخاصة.csv';
  a.click();
});

/* سجل موحّد لكل عميل حصل على حقيبته فعلياً — سواء بالشراء المباشر (شيت العملاء) أو بالتسليم من المخزون
   المموَّل (شيت مخزون الحقائب) — يجمعهما في مكان واحد بغض النظر عن أي شيت جاءت منه العملية. */
function clientBagPurchasesFiltered(){
  const q = ($('#cbp-search')?.value || '').trim().toLowerCase();
  const dfrom = $('#cbp-date-from')?.value || '';
  const dto = $('#cbp-date-to')?.value || '';
  const year = $('#cbp-year-filter')?.value || '';
  let rows = clients.filter(c=> ((c.bagSource==='buy' && c.bagStatus==='purchased') || c.bagSource==='stock') && !c.suspended);
  if(q){
    rows = rows.filter(c=> [c.name,c.clientId,c.phone,c.bagInvoice].some(v=> String(v||'').toLowerCase().includes(q)));
  }
  rows = rows.map(c=>({
    c,
    purchaseDate: c.bagPurchaseDate || (c.bagSource==='stock' ? c.date : '')
  }));
  if(dfrom) rows = rows.filter(r=> r.purchaseDate && r.purchaseDate>=dfrom);
  if(dto) rows = rows.filter(r=> r.purchaseDate && r.purchaseDate<=dto);
  if(year) rows = rows.filter(r=> r.purchaseDate && r.purchaseDate.slice(0,4)===year);
  rows.sort((a,b)=> (b.purchaseDate||'').localeCompare(a.purchaseDate||''));
  return rows;
}
function populateCbpYearFilter(){
  const sel = $('#cbp-year-filter');
  if(!sel) return;
  const years = new Set();
  clients.forEach(c=>{
    if(!(((c.bagSource==='buy' && c.bagStatus==='purchased') || c.bagSource==='stock') && !c.suspended)) return;
    const d = c.bagPurchaseDate || (c.bagSource==='stock' ? c.date : '');
    if(d && d.length>=4) years.add(d.slice(0,4));
  });
  const sortedYears = [...years].sort((a,b)=>b.localeCompare(a));
  const current = sel.value;
  sel.innerHTML = '<option value="">كل السنوات</option>' + sortedYears.map(y=>`<option value="${y}">${y}</option>`).join('');
  if(sortedYears.includes(current)) sel.value = current;
}
let cbpPageState = {page:1, sig:''};
function renderClientBagPurchases(){
  const body = $('#client-bag-purchases-body');
  if(!body) return;
  populateCbpYearFilter();
  const rows = clientBagPurchasesFiltered();
  if($('#cbp-total')){
    const cbpTotalValue = rows.reduce((s,{c})=>s+num(c.bagPrice),0);
    $('#cbp-total').innerHTML = `العدد: <span style="color:var(--gold-dark);">${rows.length}</span> — القيمة الإجمالية: <span style="color:var(--gold-dark);">${fmt(cbpTotalValue)}</span>`;
  }
  const pageRows = applyGenericPagination('cbp', rows, cbpPageState, [
    $('#cbp-search')?.value, $('#cbp-date-from')?.value, $('#cbp-date-to')?.value, $('#cbp-year-filter')?.value
  ]);
  body.innerHTML = rows.length ? pageRows.map(({c,purchaseDate})=>`
    <tr>
      <td>${escapeHtml(c.name||'—')}</td>
      <td class="mono">${escapeHtml(c.clientId||'—')}</td>
      <td>${escapeHtml(c.nationality||'—')}</td>
      <td class="mono">${escapeHtml(c.phone||'—')}</td>
      <td class="mono"><span class="invoice-cell">
        ${c.bagInvoice && typeof receiptsIndicatorHtml === 'function' ? receiptsIndicatorHtml(c.bagInvoice, { clientId: c.clientId, invoice: c.bagInvoice, courseNumber: '' }) : ''}
        <input type="text" class="cbp-invoice-input" data-invoice-id="${c.id}" value="${escapeHtml(c.bagInvoice||'')}" placeholder="رقم الفاتورة" style="width:120px;">
        ${c.bagInvoice ? `<button type="button" class="invoice-toggle" data-invoice-toggle="${c.id}" data-invoice="${escapeHtml(c.bagInvoice)}" data-invoice-kind="bag" title="عرض إيصال الحقيبة — معاينة وطباعة (يُحمّل تلقائياً إن لم يكن محفوظاً)">📄</button>` : ''}
      </span></td>
      <td class="mono">${escapeHtml(purchaseDate||'—')}</td>
      <td><span class="stamp ${c.bagSource==='stock' ? 'teal':'paid'}">${c.bagSource==='stock' ? 'من المخزون' : 'شراء مباشر'}</span></td>
    </tr>`).join('') : `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:20px;">لا توجد عمليات شراء حقائب مكتملة بعد</td></tr>`;
}
onSearchInput('#cbp-search', renderClientBagPurchases);
bindGenericPagination('cbp', cbpPageState, renderClientBagPurchases);
onSearchInput('#pending-bags-search', renderBags);
bindGenericPagination('pendingbags', pendingBagsPageState, renderBags);
bindGenericPagination('bagstock', bagStockPageState, renderBags);
$('#btn-export-pending-bags')?.addEventListener('click', ()=>{
  const pendingBagsSearchTerm = ($('#pending-bags-search')?.value || '').trim();
  const rows = clients.filter(c=>c.bagSource==='buy' && c.bagStatus!=='purchased' && !c.suspended)
    .filter(c=> !pendingBagsSearchTerm || String(c.clientId||'').includes(pendingBagsSearchTerm))
    .slice().sort((a,b)=> (b.date||'').localeCompare(a.date||''));
  const headers = ['العميل','رقم الهوية','رقم الهاتف','الرقم المرجعي','الدورة','تاريخ التسجيل','قيمة الحقيبة'];
  const csvRows = rows.map(c=>[c.name,c.clientId,c.phone,c.referNum,c.courseType,c.date,num(c.bagPrice)]);
  const csv = '\uFEFF'+[headers, ...csvRows].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'حقائب_يجب_شراؤها.csv';
  a.click();
});
$('#cbp-date-from')?.addEventListener('input', renderClientBagPurchases);
$('#cbp-date-to')?.addEventListener('input', renderClientBagPurchases);
$('#cbp-year-filter')?.addEventListener('change', renderClientBagPurchases);
// حفظ رقم فاتورة الحقيبة مباشرة من داخل جدول "سجل عمليات شراء الحقائب المكتملة" — بدون الحاجة لملف Excel
$('#client-bag-purchases-body')?.addEventListener('keydown', e=>{
  if(e.key==='Enter' && e.target.classList.contains('cbp-invoice-input')) e.target.blur();
});
$('#client-bag-purchases-body')?.addEventListener('change', async e=>{
  const inp = e.target.closest('.cbp-invoice-input');
  if(!inp) return;
  const idx = clients.findIndex(c=>c.id===inp.dataset.invoiceId);
  if(idx<0) return;
  const newVal = inp.value.trim();
  if((clients[idx].bagInvoice||'') === newVal) return;
  snapshotState(`تعديل رقم فاتورة الحقيبة: ${clients[idx].name}`);
  const oldInvoice = clients[idx].bagInvoice;
  clients[idx].bagInvoice = newVal;
  const invoiceSaved = await saveClients();
  if(invoiceSaved !== true && invoiceSaved !== 'queued'){
    clients[idx].bagInvoice = oldInvoice;
    showToast('تعذّر حفظ رقم الفاتورة (رفض أو تعارض) — لم يُحفظ التعديل');
    return;
  }
  await logAudit('edit','سجل شراء الحقائب', `تم تحديث رقم فاتورة الحقيبة للعميل ${clients[idx].name} إلى "${newVal||'—'}"`);
  showToast(invoiceSaved==='queued' ? 'حُفظ رقم الفاتورة على هذا الجهاز فقط — سيرفع للسيرفر عند اتصال الشبكة' : 'تم حفظ رقم الفاتورة');
  // رقم فاتورة حقيبة جديد/مُعدَّل → إيصالها يلتحق تلقائياً بطابور الإيصالات (واحداً وراء الآخر).
  // إعادة الرسم مؤجلة قليلاً حتى لا يضيع نقر زر الإيصال لو ضغطه المستخدم بعد تعديل الرقم مباشرة.
  setTimeout(() => { if (typeof renderClientBagPurchases === 'function') renderClientBagPurchases(); }, 350);
  if (newVal && typeof receiptsAutoScanSchedule === 'function') receiptsAutoScanSchedule('bag-invoice-saved', 700);
});
$('#bst-date-from')?.addEventListener('input', renderBags);
$('#bst-date-to')?.addEventListener('input', renderBags);
onSearchInput('#bst-search', renderBags);
$('#btn-export-bagstock')?.addEventListener('click', ()=>{
  const headers = ['التاريخ','النوع','المبلغ','عدد الحقائب (+/-)','الرصيد بعد العملية','طريقة الدفع','ملاحظات'];
  const rows = bagStockFiltered().map(b=>{
    const typeLabel = (b.type==='withdraw' ? 'سحب' : (b.type==='deposit' ? 'إيداع' : (b.type==='issue' ? 'تسليم لعميل من المخزون' : 'إضافة يدوية (سجل قديم)'))) + (b.manualQty ? ' (عدد فعلي)' : '');
    const amountDisplay = b.amount!==undefined ? num(b.amount) : num(b.qty)*num(b.unitPrice);
    return [b.date,typeLabel,amountDisplay,b.qty,b.balanceAfter!==undefined?num(b.balanceAfter):'',b.method||'',b.notes||''];
  });
  const csv = '\uFEFF'+[headers, ...rows].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'تمويل_مخزون_الحقائب.csv';
  a.click();
});
$('#btn-export-cbp')?.addEventListener('click', ()=>{
  const headers = ['الاسم','رقم الهوية','الجنسية','رقم الهاتف','رقم فاتورة الحقيبة','تاريخ الشراء','المصدر'];
  const rows = clientBagPurchasesFiltered().map(({c,purchaseDate})=>[c.name,c.clientId,c.nationality,c.phone,c.bagInvoice,purchaseDate,c.bagSource==='stock'?'من المخزون':'شراء مباشر']);
  const csv = '\uFEFF'+[headers, ...rows].map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'حقائب_العملاء.csv';
  a.click();
});

function openBagStockEdit(id){
  const entry = bagStock.find(b=>b.id===id);
  if(!entry || !entry.type) return;
  editingBagStockId = id;
  $('#bs-type').value = entry.type;
  $('#bs-date').value = entry.date || todayISO();
  $('#bs-amount').value = entry.amount ?? '';
  $('#bs-qty').value = entry.manualQty ?? '';
  populateSelect($('#bs-method'), settings.channels.map(c=>c.name), false);
  {
    const bsEditVal = entry.method || '';
    if(settings.channels.some(c=>c.name===bsEditVal)) $('#bs-method').value = bsEditVal;
    else { const vaultCh = settings.channels.find(c=>c.dest==='vault'); $('#bs-method').value = vaultCh ? vaultCh.name : settings.channels[0]?.name || ''; }
  }
  if($('#bs-box')){ $('#bs-box').value = bagBoxOf(entry); $('#bs-box').dataset.touched = '1'; }
  $('#bs-notes').value = entry.notes || '';
  $('#btn-add-stock').textContent = 'حفظ التعديل';
  $('#btn-cancel-edit-stock').style.display = '';
  $('#bs-type').closest('.panel').scrollIntoView({behavior:'smooth', block:'start'});
}
function cancelBagStockEdit(){
  editingBagStockId = null;
  $('#bs-amount').value=''; $('#bs-qty').value=''; $('#bs-notes').value='';
  if($('#bs-box')){ $('#bs-box').dataset.touched = ''; syncBagBoxFromMethod(true); }
  $('#btn-add-stock').textContent = 'تسجيل العملية';
  $('#btn-cancel-edit-stock').style.display = 'none';
}
$('#btn-cancel-edit-stock')?.addEventListener('click', cancelBagStockEdit);

$('#btn-add-stock')?.addEventListener('click', async ()=>{
  await withBtnLoading($('#btn-add-stock'), async ()=>{
  const type = $('#bs-type').value; // deposit | withdraw
  const amount = num($('#bs-amount').value);
  if(amount<=0){ showToast('أدخل مبلغاً صحيحاً'); return; }
  const price = num(settings.bagPrice) || DEFAULT_SETTINGS.bagPrice;
  const method = $('#bs-method').value;
  const box = $('#bs-box') ? String($('#bs-box').value||'') : bagBoxForMethod(method);
  const date = $('#bs-date').value || todayISO();
  const notes = $('#bs-notes').value.trim();
  const isEditing = !!editingBagStockId;
  // عدد الحقائب الفعلي (اختياري): إن أُدخل، يُعتمد كما هو كرقم حقيقي ولا يُعاد اشتقاقه من المبلغ/السعر لاحقاً
  const qtyRaw = $('#bs-qty').value.trim();
  const manualQty = qtyRaw ? Math.abs(Math.round(num(qtyRaw))) : undefined;
  if(qtyRaw && (!manualQty || manualQty<=0)){ showToast('عدد الحقائب الفعلي يجب أن يكون رقماً صحيحاً أكبر من صفر'); return; }

  if(type==='withdraw'){
    const currentBags = bagStockTotals().purchasedQty;
    let currentTotalValue = currentBags*price + num(settings.bagFundBalance);
    if(isEditing){
      // عند التعديل، أضف مرة أخرى قيمة العملية القديمة قبل المقارنة (لأنها ستُحذف ثم تُعاد بالقيم الجديدة)
      const oldEntry = bagStock.find(b=>b.id===editingBagStockId);
      if(oldEntry) currentTotalValue += num(oldEntry.qty)*price;
    }
    if(amount > currentTotalValue){
      if(!await customConfirm(`المبلغ المسحوب (${fmt(amount)}) أكبر من إجمالي الرصيد المتاح حالياً لتمويل الحقائب (${fmt(currentTotalValue)}). سيؤدي هذا إلى عجز في مخزون الحقائب. هل تريد المتابعة؟`)) return;
    }
  }

  let addedEntry;
  const bagIdx = isEditing ? bagStock.findIndex(b=>b.id===editingBagStockId) : -1;
  let prevBagStockEntry = null;
  let oldLinkedTx = null;
  if(isEditing){
    if(bagIdx===-1){ showToast('تعذّر إيجاد العملية المطلوب تعديلها'); cancelBagStockEdit(); return; }
    prevBagStockEntry = bagStock[bagIdx];
    // نفحص قفل الحركة المالية القديمة المرتبطة قبل أي تعديل (وليس بعد الحفظ) حتى لا نُحفظ ثم نتراجع
    oldLinkedTx = vaultTx.find(t=>t.bagStockRef===bagStock[bagIdx].id);
    if(oldLinkedTx && isDateLocked(oldLinkedTx.date)){
      showToast('تعذّر التعديل: الحركة القديمة المرتبطة تقع ضمن فترة محاسبية مُقفلة');
      return;
    }
  }
  if(isEditing){
    snapshotState(`تعديل عملية في سجل تمويل مخزون الحقائب: ${fmt(amount)} ﷼`);
    bagStock[bagIdx] = { ...bagStock[bagIdx], type, date, amount, method, notes, manualQty, box };
    addedEntry = bagStock[bagIdx];
  }else{
    snapshotState(type==='withdraw' ? `سحب مبلغ من حساب الحقائب: ${fmt(amount)}` : `إيداع مبلغ في حساب الحقائب: ${fmt(amount)}`);
    bagStock.push({
      id: uid(), createdBy: currentUser,
      createdAt: Date.now(),
      type,
      date,
      amount,
      method,
      notes,
      manualQty,
      box
    });
    addedEntry = bagStock[bagStock.length-1];
  }
  recalcBagFundLedger();
  // الحفظ الفعلي أولاً ثم أي ترحيل/آثار جانبية: كان التوست يعرض النجاح دائماً ويرحّل حركة الخزنة
  // المرتبطة حتى لو رُفض حفظ سجل التمويل نفسه — فتتكوّن حركة خزنة يتيمة بمبلغ حقيقي بلا عملية مقابل.
  const bagStockSaved = await saveBagStock();
  if(bagStockSaved !== true && bagStockSaved !== 'queued'){
    if(isEditing){
      bagStock[bagIdx] = prevBagStockEntry;
    }else{
      bagStock = bagStock.filter(b=>b.id!==addedEntry.id);
    }
    recalcBagFundLedger();
    showToast('تعذّر حفظ العملية على السيرفر (رفض أو تعارض) — أُعيدت الحالة السابقة، لم تُسجَّل العملية');
    return;
  }
  const bagStockQueued = (bagStockSaved === 'queued');
  await saveSettings();
  // استبدال حركة الخزنة القديمة المرتبطة عند التعديل: يُنفَّذ فقط بعد نجاح حفظ العملية نفسها،
  // ويُسترجَع في الذاكرة لو رفض حذفها (فلا تتكوّن حركة ملغاة باعتبارها أُستبدلت وهي ما زالت على السيرفر)
  if(isEditing && oldLinkedTx){
    const removedOld = softDeleteVaultTx(oldLinkedTx.id, 'استُبدلت تلقائياً بعد تعديل عملية تمويل مخزون الحقائب المرتبطة بها');
    const oldVaultSaved = await saveVaultTx();
    const oldDeletedSaved = await saveDeletedVaultTx();
    const oldLinkResult = combinedSaveResult(oldVaultSaved, oldDeletedSaved);
    if(oldLinkResult === 'rejected'){
      deletedVaultTx = deletedVaultTx.filter(t=>t.id!==oldLinkedTx.id);
      if(removedOld){ const {deletedAt, deletedBy, deletedReason, ...orig} = removedOld; vaultTx.push(orig); }
      bumpVaultVersion();
      showToast('حُفظ تعديل العملية، لكن تعذّر استبدال الحركة المالية القديمة المرتبطة بها (رفض أو تعارض) — راجعها في شيت الحركات المالية');
    }else{
      await logAudit('delete','الحركات المالية', `تم إلغاء (حذف منطقي) حركة خزنة قديمة رقم تسلسلي #${removedOld.seq||'—'} مرتبطة بعملية تمويل حقائب قبل تعديلها: ${fmt(num(removedOld.amount))} ﷼`);
    }
  }

  let vaultLinkedResult = true;
  if(type==='withdraw'){
    await logAudit('edit','مخزون الحقائب', `${isEditing?'تم تعديل عملية سحب لتصبح':'تم سحب'} ${fmt(amount)} ﷼ من حساب تمويل الحقائب، ما أدى إلى خصم ${Math.abs(addedEntry.qty)} حقيبة من المخزون (الرصيد المتبقي: ${fmt(settings.bagFundBalance)})`);
  }else{
    if(addedEntry.qty>0){
      await logAudit(isEditing?'edit':'add','مخزون الحقائب', `${isEditing?'تم تعديل عملية إيداع، وأصبحت تضيف':'تمت إضافة'} ${addedEntry.qty} حقيبة للمخزون من إيداع ${fmt(amount)} ﷼ (الرصيد المتبقي: ${fmt(settings.bagFundBalance)})`);
    }else{
      await logAudit(isEditing?'edit':'add','مخزون الحقائب', `${isEditing?'تم تعديل عملية إيداع، وأصبح':'تم تسجيل'} إيداع ${fmt(amount)} ﷼ لحساب الحقائب — لم يكتمل بعد لشراء حقيبة كاملة (الرصيد الحالي: ${fmt(settings.bagFundBalance)})`);
    }
  }
  // ترحيل العملية لصندوقها: الإيداع (تمويل) يُخصم من الصندوق المختار، والسحب يُضاف إليه.
  // «بدون» أو إيقاف الربط من الإعدادات = لا تُرحَّل حركة مالية.
  if(box && settings.bagFinanceLinkEnabled!==false){
    const boxTx = buildBagBoxTx(addedEntry, box);
    vaultTx.push(boxTx);
    const boxSaved = await saveVaultTx();
    await saveSettings();
    if(boxSaved === true || boxSaved === 'queued'){
      vaultLinkedResult = boxSaved;
      await logAudit('add','الحركات المالية', `تمت إضافة حركة ${boxTx.type==='in'?'وارد':'صادر'} رقم تسلسلي #${boxTx.seq} في ${bagBoxLabel(box)}: ${boxTx.type==='in'?'إضافة':'خصم'} ${fmt(amount)} ﷼ ${boxTx.type==='in'?'من سحب':'لتمويل'} مخزون الحقائب (${method})`);
    }else{
      vaultTx = vaultTx.filter(t=>t.id!==boxTx.id); bumpVaultVersion();
      vaultLinkedResult = 'rejected';
    }
  }
  const wasEditing = isEditing;
  cancelBagStockEdit();
  renderBags();
  if(vaultLinkedResult === 'rejected'){
    showToast((wasEditing ? 'تم حفظ تعديل العملية' : 'تم تسجيل العملية') + ' في سجل المخزون — لكن تعذّر ترحيل حركة الخزنة المرتبطة (رفض أو تعارض)؛ أُبطل الترحيل المؤقت وأضفها يدوياً من شيت الحركات المالية إن لزم');
  }else if(vaultLinkedResult === 'queued' || bagStockQueued){
    showToast((wasEditing ? 'تم حفظ تعديل العملية' : 'تم تسجيل العملية') + ' على هذا الجهاز فقط — سترفع للسيرفر تلقائياً عند اتصال الشبكة');
  }else{
    showToast(wasEditing ? 'تم حفظ التعديل' : 'تم تسجيل العملية');
  }
  });
});

/* ---------------- إضافة حركات تمويل مخزون الحقائب دفعة واحدة (جدول داخل البرنامج) ----------------
   يحل محل الاستيراد من ملف Excel: نفس منطق الإدخال اليدوي من نموذج "تمويل مخزون الحقائب" أعلاه
   (بما في ذلك ترحيل أي مبلغ كاش فعلي من/إلى "الحركات المالية")، لكن عبر جدول صفوف متعددة داخل البرنامج. */
let bagfundBulkRowSeq = 0;
function bagfundBulkRowHtml(rowId){
  const methodOptions = (settings.channels||[]).map(c=>`<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join('');
  return `<tr data-row="${rowId}">
    <td><input type="date" class="bfb-date" data-col="0" style="min-width:120px;"></td>
    <td><select class="bfb-type" data-col="1" style="min-width:100px;">
      <option value="deposit">إيداع</option>
      <option value="withdraw">سحب</option>
    </select></td>
    <td><input type="number" step="0.01" min="0" class="bfb-amount" data-col="2" style="min-width:100px;"></td>
    <td><select class="bfb-method" data-col="3" style="min-width:140px;"><option value="">— افتراضي —</option>${methodOptions}</select></td>
    <td><input type="number" step="1" min="0" class="bfb-qty" data-col="4" placeholder="تلقائي" style="min-width:100px;"></td>
    <td><input type="text" class="bfb-notes" data-col="5" style="min-width:150px;"></td>
    <td><button type="button" class="btn btn-danger btn-sm bfb-remove-row" title="حذف الصف">✕</button></td>
  </tr>`;
}
function addBagfundBulkRow(){
  bagfundBulkRowSeq++;
  $('#bagfund-bulk-table-body').insertAdjacentHTML('beforeend', bagfundBulkRowHtml(bagfundBulkRowSeq));
}
function openBagfundBulkModal(){
  $('#bagfund-bulk-table-body').innerHTML = '';
  populateSelect($('#bagfund-bulk-default-method'), settings.channels.map(c=>c.name), false);
  const bankCh = (settings.channels||[]).find(c=>c.dest==='bank');
  $('#bagfund-bulk-default-method').value = bankCh ? bankCh.name : (settings.channels[0]?.name||'');
  for(let i=0;i<5;i++) addBagfundBulkRow();
  const firstDate = $('#bagfund-bulk-table-body').querySelector('.bfb-date');
  if(firstDate) firstDate.value = todayISO();
  $('#bagfund-bulk-overlay').classList.add('show'); SoundFX.open();
}
function closeBagfundBulkModal(){ $('#bagfund-bulk-overlay').classList.remove('show'); }
$('#btn-open-bagfund-bulk')?.addEventListener('click', openBagfundBulkModal);
$('#bagfund-bulk-cancel')?.addEventListener('click', closeBagfundBulkModal);
$('#bagfund-bulk-overlay')?.addEventListener('click', e=>{ if(e.target.id==='bagfund-bulk-overlay') closeBagfundBulkModal(); });
$('#btn-bagfund-bulk-row')?.addEventListener('click', addBagfundBulkRow);
$('#bagfund-bulk-table-body')?.addEventListener('click', e=>{
  if(e.target.classList.contains('bfb-remove-row')){
    const rows = $('#bagfund-bulk-table-body').querySelectorAll('tr');
    if(rows.length<=1){ showToast('يجب أن يبقى صف واحد على الأقل'); return; }
    e.target.closest('tr').remove();
  }
});
$('#bagfund-bulk-table-body')?.addEventListener('paste', e=>{
  const target = e.target;
  if(!target || target.dataset.col===undefined) return;
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if(!text || (!text.includes('\n') && !text.includes('\t'))) return;
  e.preventDefault();
  let lines = text.replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n');
  if(lines.length && lines[lines.length-1]==='') lines.pop();
  const tbody = $('#bagfund-bulk-table-body');
  const startRow = [...tbody.children].indexOf(target.closest('tr'));
  const startCol = parseInt(target.dataset.col, 10);
  lines.forEach((line, i)=>{
    const rowIdx = startRow + i;
    while(tbody.children.length <= rowIdx) addBagfundBulkRow();
    const row = tbody.children[rowIdx];
    line.split('\t').forEach((val, j)=>{
      const col = startCol + j;
      if(col>5) return;
      const field = row.querySelector(`[data-col="${col}"]`);
      if(!field) return;
      if(field.tagName==='SELECT'){
        const opt = [...field.options].find(o=>o.value===val.trim() || o.textContent.trim()===val.trim());
        if(opt) field.value = opt.value;
      }else{
        field.value = val.trim();
      }
    });
  });
  showToast(`تم لصق ${lines.length} صف`);
});
$('#btn-bagfund-bulk-save')?.addEventListener('click', async ()=>{
  await withBtnLoading($('#btn-bagfund-bulk-save'), async ()=>{
  const defaultMethod = $('#bagfund-bulk-default-method').value;
  const rows = [...$('#bagfund-bulk-table-body').querySelectorAll('tr')];
  const errors = [];
  const items = [];
  rows.forEach((row, i)=>{
    const dateVal = row.querySelector('.bfb-date').value.trim();
    const typeVal = row.querySelector('.bfb-type').value;
    const amountVal = num(row.querySelector('.bfb-amount').value);
    const methodVal = row.querySelector('.bfb-method').value.trim();
    const qtyVal = row.querySelector('.bfb-qty').value.trim();
    const notesVal = row.querySelector('.bfb-notes').value.trim();
    if(!dateVal && !amountVal && !notesVal) return; // صف فارغ بالكامل يُتجاهل بصمت
    const rowLabel = `الصف ${i+1}`;
    if(amountVal<=0){ errors.push(`${rowLabel}: المبلغ مطلوب ويجب أن يكون أكبر من صفر`); return; }
    if(!dateVal){ errors.push(`${rowLabel}: التاريخ مطلوب`); return; }
    const method = methodVal || defaultMethod;
    if(!method){ errors.push(`${rowLabel}: طريقة الدفع مطلوبة`); return; }
    const manualQty = qtyVal ? Math.abs(Math.round(num(qtyVal))) : undefined;
    items.push({ date: dateVal, type: typeVal, amount: amountVal, method, notes: notesVal, manualQty });
  });
  if(errors.length){ showToast(errors[0] + (errors.length>1 ? ` (و${errors.length-1} خطأ آخر)` : '')); return; }
  if(!items.length){ showToast('لم تُدخل بيانات أي صف'); return; }
  snapshotState(`إضافة حركات تمويل مخزون الحقائب من جدول داخل البرنامج (${items.length} صف)`);
  // حارس النموذج الفردي نفسه: السحب الذي يتجاوز الرصيد المتاح حالياً لتمويل الحقائب يُنبَّه به
  // (بجملة واحدة لكل الصفوف المخالفة بدل تجاهل الفحص في الدفعات — كان السجل الدُفعي يترك المخزون
  // ينخفض بصمت بلا أي تحذير، والعدد اليدوي [manualQty] للسحب ينقصه مباشرةً بلا قيد)
  const price = num(settings.bagPrice) || DEFAULT_SETTINGS.bagPrice;
  let runningFundValue = bagStockTotals().purchasedQty*price + num(settings.bagFundBalance);
  const overdrawn = [];
  items.forEach((it, i)=>{
    if(it.type!=='withdraw'){ runningFundValue += it.amount; return; }
    if(it.amount > runningFundValue){
      overdrawn.push(`الصف ${i+1} (سحب ${fmt(it.amount)} — المتاح ${fmt(runningFundValue)})`);
    }else{
      runningFundValue -= it.amount;
    }
  });
  if(overdrawn.length){
    if(!await customConfirm(`إجمالي السحب في الصفوف التالية يتجاوز الرصيد المتاح لتمويل الحقائب: ${overdrawn.join('، ')}. سيؤدي هذا إلى عجز في مخزون الحقائب. هل تريد المتابعة؟`)) return;
  }
  const pushedBagIds = [];
  const vaultLinkItems = [];
  for(const {date, type, amount, method, notes, manualQty} of items){
    const box = bagBoxForMethod(method);
    const entry = { id: uid(), createdAt: Date.now(), createdBy: currentUser, type, date, amount, method, notes, manualQty, box };
    bagStock.push(entry);
    pushedBagIds.push(entry.id);
    if(box && settings.bagFinanceLinkEnabled!==false) vaultLinkItems.push({entry, box});
  }
  recalcBagFundLedger();
  // حفظ دفعة واحدة في النهاية بدل حفظ سطر-بسطر داخل الحلقة (N طلبات سابقة لكل صف على حدة)،
  // مع فحص النتيجة والتراجع في الذاكرة لو رُفضت الدفعة كاملةً
  const bulkBagSaved = await saveBagStock();
  if(bulkBagSaved !== true && bulkBagSaved !== 'queued'){
    bagStock = bagStock.filter(b=>!pushedBagIds.includes(b.id));
    recalcBagFundLedger();
    showToast('تعذّر حفظ حركات التمويل (رفض أو تعارض) — لم تُسجَّل أي حركة من هذه الدفعة، أعد المحاولة');
    return;
  }
  const pushedVaultIds = [];
  vaultLinkItems.forEach(({entry, box})=>{
    const boxTx = buildBagBoxTx(entry, box);
    vaultTx.push(boxTx); pushedVaultIds.push(boxTx.id);
  });
  const bulkVaultSaved = vaultLinkItems.length ? await saveVaultTx() : true;
  if(bulkVaultSaved !== true && bulkVaultSaved !== 'queued'){
    vaultTx = vaultTx.filter(t=>!pushedVaultIds.includes(t.id)); bumpVaultVersion();
  }
  await saveSettings();
  const bulkCombined = combinedSaveResult(bulkBagSaved, bulkVaultSaved);
  await logAudit('add','مخزون الحقائب', `إضافة حركات تمويل مخزون الحقائب من جدول داخل البرنامج: تمت إضافة ${items.length} حركة جديدة (الرصيد المتبقي: ${fmt(settings.bagFundBalance)})`);
  renderBags(); renderReports();
  closeBagfundBulkModal();
  if(bulkCombined === 'rejected'){
    showToast('حُفظت حركات التمويل، لكن تعذّر ترحيل حركات الخزنة المرتبطة (رفض أو تعارض) — أُبطل الترحيل المؤقت، أضفها يدوياً من شيت الحركات المالية إن لزم');
  }else if(bulkCombined === 'queued'){
    showToast(`تمت إضافة ${items.length} حركة على هذا الجهاز فقط — سترفع للسيرفر تلقائياً عند اتصال الشبكة`);
  }else{
    showToast(`تمت إضافة ${items.length} حركة جديدة`);
  }

  });});

/* ---------------- تسجيل أرقام فواتير الحقائب دفعة واحدة (جدول داخل البرنامج) ----------------
   نفس منطق استيراد Excel بالضبط (تحديث عميل موجود مسبقاً فقط، وتحويل مصدر الحقيبة تلقائياً إلى
   "من المخزون" مع تسجيل سطر تسليم مقابل)، لكن عبر جدول صفوف متعددة داخل البرنامج بدل رفع ملف. */
let baginvBulkRowSeq = 0;
function baginvBulkRowHtml(rowId){
  return `<tr data-row="${rowId}">
    <td><input type="text" class="bib-clientid" data-col="0" style="min-width:140px;"></td>
    <td><input type="text" class="bib-invoice" data-col="1" style="min-width:140px;"></td>
    <td><input type="date" class="bib-date" data-col="2" style="min-width:120px;"></td>
    <td><button type="button" class="btn btn-danger btn-sm bib-remove-row" title="حذف الصف">✕</button></td>
  </tr>`;
}
function addBaginvBulkRow(){
  baginvBulkRowSeq++;
  $('#baginv-bulk-table-body').insertAdjacentHTML('beforeend', baginvBulkRowHtml(baginvBulkRowSeq));
}
function openBaginvBulkModal(){
  $('#baginv-bulk-table-body').innerHTML = '';
  for(let i=0;i<5;i++) addBaginvBulkRow();
  $('#baginv-bulk-overlay').classList.add('show'); SoundFX.open();
}
function closeBaginvBulkModal(){ $('#baginv-bulk-overlay').classList.remove('show'); }
$('#btn-open-baginv-bulk')?.addEventListener('click', openBaginvBulkModal);
$('#baginv-bulk-cancel')?.addEventListener('click', closeBaginvBulkModal);
$('#baginv-bulk-overlay')?.addEventListener('click', e=>{ if(e.target.id==='baginv-bulk-overlay') closeBaginvBulkModal(); });
$('#btn-baginv-bulk-row')?.addEventListener('click', addBaginvBulkRow);
$('#baginv-bulk-table-body')?.addEventListener('click', e=>{
  if(e.target.classList.contains('bib-remove-row')){
    const rows = $('#baginv-bulk-table-body').querySelectorAll('tr');
    if(rows.length<=1){ showToast('يجب أن يبقى صف واحد على الأقل'); return; }
    e.target.closest('tr').remove();
  }
});
$('#baginv-bulk-table-body')?.addEventListener('paste', e=>{
  const target = e.target;
  if(!target || target.dataset.col===undefined) return;
  const text = (e.clipboardData || window.clipboardData).getData('text');
  if(!text || (!text.includes('\n') && !text.includes('\t'))) return;
  e.preventDefault();
  let lines = text.replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n');
  if(lines.length && lines[lines.length-1]==='') lines.pop();
  const tbody = $('#baginv-bulk-table-body');
  const startRow = [...tbody.children].indexOf(target.closest('tr'));
  const startCol = parseInt(target.dataset.col, 10);
  lines.forEach((line, i)=>{
    const rowIdx = startRow + i;
    while(tbody.children.length <= rowIdx) addBaginvBulkRow();
    const row = tbody.children[rowIdx];
    line.split('\t').forEach((val, j)=>{
      const col = startCol + j;
      if(col>2) return;
      const field = row.querySelector(`[data-col="${col}"]`);
      if(!field) return;
      field.value = val.trim();
    });
  });
  showToast(`تم لصق ${lines.length} صف`);
});
$('#btn-baginv-bulk-save')?.addEventListener('click', async ()=>{
  await withBtnLoading($('#btn-baginv-bulk-save'), async ()=>{
  const rows = [...$('#baginv-bulk-table-body').querySelectorAll('tr')];
  const errors = [];
  const items = [];
  rows.forEach((row, i)=>{
    const clientId = row.querySelector('.bib-clientid').value.trim();
    const bagInvoice = row.querySelector('.bib-invoice').value.trim();
    const bagDate = row.querySelector('.bib-date').value.trim();
    if(!clientId && !bagInvoice && !bagDate) return; // صف فارغ بالكامل يُتجاهل بصمت
    const rowLabel = `الصف ${i+1}`;
    if(!clientId){ errors.push(`${rowLabel}: رقم الهوية مطلوب`); return; }
    if(!bagInvoice && !bagDate){ errors.push(`${rowLabel}: أدخل رقم الفاتورة أو تاريخ الشراء على الأقل`); return; }
    items.push({clientId, bagInvoice, bagDate});
  });
  if(errors.length){ showToast(errors[0] + (errors.length>1 ? ` (و${errors.length-1} خطأ آخر)` : '')); return; }
  if(!items.length){ showToast('لم تُدخل بيانات أي صف'); return; }
  snapshotState(`تسجيل أرقام فواتير الحقائب من جدول داخل البرنامج (${items.length} صف)`);
  let updated=0, skipped=0, bagStockChanged=false;
  const pushedIssueIds = [];
  const prevClientStates = new Map(); // clientId -> {bagSource, bagStatus, bagInvoice, bagPurchaseDate}
  for(const {clientId, bagInvoice, bagDate} of items){
    const c = clients.find(x=>x.clientId===clientId);
    if(!c){ skipped++; continue; }
    if(!prevClientStates.has(c.clientId)) prevClientStates.set(c.clientId, {bagSource:c.bagSource, bagStatus:c.bagStatus, bagInvoice:c.bagInvoice, bagPurchaseDate:c.bagPurchaseDate});
    const oldSource = c.bagSource;
    if(bagInvoice) c.bagInvoice = bagInvoice;
    if(bagDate) c.bagPurchaseDate = bagDate;
    // تسجيل فاتورة/تاريخ شراء لعميل يعني أن حقيبته تُسلَّم من المخزون، لذلك يُحدَّث "مصدر الحقيبة"
    // تلقائياً إلى "من المخزون" مهما كان مصدرها السابق (نفس سلوك استيراد Excel بالضبط).
    if(!c.bagPurchaseDate) c.bagPurchaseDate = todayISO();
    c.bagSource = 'stock';
    c.bagStatus = 'purchased';
    if(oldSource!=='stock' || !bagStock.some(b=>b.type==='issue' && b.issuedClientId===c.id)){
      const issueEntry = { id: uid(), createdBy: currentUser, type:'issue', qty:-1, unitPrice:0,
        date: c.bagPurchaseDate, createdAt: Date.now(),
        issuedClientId: c.id, issuedClientName: c.name,
        notes: `تسليم من المخزون للعميل: ${c.name} (تسجيل فواتير/تواريخ الحقائب من جدول داخل البرنامج)`
      };
      bagStock.push(issueEntry);
      pushedIssueIds.push(issueEntry.id);
      bagStockChanged = true;
    }
    updated++;
  }
  if(bagStockChanged) recalcBagFundLedger();
  const invClientsSaved = await saveClients();
  const invBagSaved = bagStockChanged ? await saveBagStock() : true;
  const invCombined = combinedSaveResult(invClientsSaved, invBagSaved);
  if(invCombined !== true && invCombined !== 'queued'){
    // فشل كامل أو جزئي: نُعيد كل تعديلات العملاء المُعدّلة ونحذف سجلات التسليم المؤقتة
    // (كانت تحاول محاكاة سلوك استيراد Excel لكنها لم تكن تتحقق من النتيجة)
    prevClientStates.forEach((prev, cid)=>{ const c=clients.find(x=>x.clientId===cid); if(c){ c.bagSource=prev.bagSource; c.bagStatus=prev.bagStatus; c.bagInvoice=prev.bagInvoice; c.bagPurchaseDate=prev.bagPurchaseDate; }});
    bagStock = bagStock.filter(b=>!pushedIssueIds.includes(b.id));
    if(bagStockChanged) recalcBagFundLedger();
    renderTable(); renderBags();
    closeBaginvBulkModal();
    showToast('تعذّر حفظ البيانات (رفض أو تعارض) — أُعيدت كل التعديلات، لم تُسجَّل أي عملية');
    return;
  }
  await saveSettings();
  await logAudit('edit','مخزون الحقائب', `تسجيل أرقام فواتير/تواريخ شراء الحقائب من جدول داخل البرنامج: تحديث ${updated} عميل${skipped?`، وتخطي ${skipped} صف (رقم هوية غير موجود)`:''}`);
  renderTable(); renderBags();
  // أرقام فواتير حقائب جديدة/مُحدَّثة → إيصالاتها تلتحق تلقائياً بطابور الإيصالات (واحداً وراء الآخر).
  if (updated && typeof receiptsAutoScanSchedule === 'function') {
    receiptsAutoScanSchedule('bag-invoices-bulk', 800);
  }
  closeBaginvBulkModal();
  if(invCombined === 'queued'){
    showToast(`تم تحديث ${updated} عميل على هذا الجهاز فقط — سترفع للسيرفر تلقائياً عند اتصال الشبكة${skipped?`، ${skipped} تم تخطيه`:''}`);
  }else{
    showToast(`تم تحديث ${updated} عميل${skipped?`، ${skipped} تم تخطيه (رقم هوية غير موجود)`:''}`);
  }

  });});

document.addEventListener('click', async e=>{
  if(e.target.closest('[data-refresh-bagstock]')){
    // إعادة حساب كامل: نُزامن أولاً أي بيانات قديمة غير متسقة، ثم نعيد رسم كل بطاقات/جداول الحقائب
    // من مصدرها الفعلي (شيت العملاء + سجل التمويل)، ونعرض الرقم الفعلي الناتج فوراً للمستخدم.
    await syncBagStockIssues();
    renderBags();
    const {purchasedQty} = bagStockTotals();
    showToast(`تم إعادة حساب كل أرقام الحقائب — المخزون الحالي فعلياً: ${purchasedQty}`);
    return;
  }
  if(e.target.dataset.buy){
    bagPurchaseTargetId = e.target.dataset.buy;
    $('#bp-date').value = todayISO();
    $('#bp-invoice').value = '';
    // طرق الدفع الموحدة (نفس طرق الدفع المُعرَّفة في الإعدادات — يطابق شيت "الحركات المالية")
    populateSelect($('#bp-method'), settings.channels.map(c=>c.name), false);
    { const vaultCh = settings.channels.find(c=>c.dest==='vault'); $('#bp-method').value = vaultCh ? vaultCh.name : settings.channels[0]?.name || ''; }
    $('#bag-overlay').classList.add('show'); SoundFX.open();
  }
  if(e.target.dataset.fromstock){
    const idx = clients.findIndex(c=>c.id===e.target.dataset.fromstock);
    if(idx>-1){
      const availableStock = bagStockTotals().purchasedQty;
      if(availableStock<=0){
        if(!await customConfirm(`المخزون الحالي المتاح هو ${availableStock} — لا توجد حقائب كافية بالمخزون. هل تريد المتابعة وتسليم الحقيبة من المخزون على أي حال؟`)) return;
      }
      snapshotState(`تسليم حقيبة من المخزون للعميل: ${clients[idx].name}`);
      const prevBagSource = clients[idx].bagSource;
      const prevBagStatus = clients[idx].bagStatus;
      const prevBagPurchaseDate = clients[idx].bagPurchaseDate;
      clients[idx].bagSource = 'stock';
      clients[idx].bagStatus = 'purchased';
      clients[idx].bagPurchaseDate = clients[idx].bagPurchaseDate || todayISO();
      // نسجّل عملية التسليم كسطر مستقل في سجل عمليات مخزون الحقائب (وليس فقط كحقل في شيت العملاء)،
      // حتى يبقى "المخزون الحالي" مبنياً بالكامل على سجل العمليات نفسه ويمكن تتبعه وحذفه بدقة عند الإلغاء
      const issueEntry = {
        id: uid(), createdBy: currentUser, type:'issue', qty:-1, unitPrice:0,
        date: clients[idx].bagPurchaseDate,
        createdAt: Date.now(),
        issuedClientId: clients[idx].id, issuedClientName: clients[idx].name,
        notes: `تسليم من المخزون للعميل: ${clients[idx].name}`
      };
      bagStock.push(issueEntry);
      recalcBagFundLedger();
      const fsClientsSaved = await saveClients();
      const fsBagSaved = await saveBagStock();
      const fsCombined = combinedSaveResult(fsClientsSaved, fsBagSaved);
      if(fsCombined !== true && fsCombined !== 'queued'){
        clients[idx].bagSource = prevBagSource;
        clients[idx].bagStatus = prevBagStatus;
        clients[idx].bagPurchaseDate = prevBagPurchaseDate;
        bagStock = bagStock.filter(b=>b.id!==issueEntry.id);
        recalcBagFundLedger();
        showToast('تعذّر تسليم الحقيبة من المخزون (رفض أو تعارض) — أُعيدت الحالة السابقة');
        return;
      }
      await saveSettings();
      await logAudit('edit','مخزون الحقائب', `تم تسليم حقيبة من المخزون المتوفر للعميل: ${clients[idx].name} (بدلاً من شراء حقيبة جديدة)`);
      renderBags(); renderTable(); renderCourses(); renderMissingCourse();
      showToast(fsCombined==='queued' ? 'حُفظ تسليم الحقيبة على هذا الجهاز فقط — سيرفع للسيرفر عند اتصال الشبكة' : 'تم تسليم الحقيبة من المخزون');
    }
  }
  if(e.target.dataset.approvestock){
    const id = e.target.dataset.approvestock;
    if(await customConfirm('اعتماد هذه العملية في مخزون الحقائب؟ ستدخل فوراً في إجماليات المخزون والحقائب كباقي العمليات.')){
      const ok = await approveRecordGeneric('bagStock', id);
      if(ok){
        await logAudit('edit','مخزون الحقائب', 'تم اعتماد عملية الاستقبال في مخزون الحقائب');
        // العملية أصبحت معتمدة — تعيد احتساب دفتر التمويل بالكامل لتشملها الآن (كانت مستبعدة
        // أثناء كونها "قيد الاعتماد")، ثم تحفظ حتى تبقى قيم qty/balanceAfter مخزّنة صحيحة.
        recalcBagFundLedger();
        await saveBagStock();
        await saveSettings();
        refreshEverything();
        showToast('تم اعتماد العملية');
      }else{
        showToast('تعذّر الاعتماد — تحقق من الاتصال وحاول مجدداً');
      }
    }
    return;
  }
  if(e.target.dataset.rejectstock){
    const id = e.target.dataset.rejectstock;
    const rejectedItem = bagStock.find(b=>b.id===id);
    if(await customConfirm('رفض وحذف تسجيل الاستقبال المعلّق في مخزون الحقائب نهائياً؟ لا يمكن التراجع عن هذا الإجراء.')){
      const ok = await deleteOneRecordGeneric('bagStock', id);
      if(ok!==false){
        bagStock = bagStock.filter(b=>b.id!==id);
        await logAudit('delete','مخزون الحقائب', `تم رفض وحذف تسجيل الاستقبال المعلّق في مخزون الحقائب (${rejectedItem?.date||''})`);
        refreshEverything();
        showToast('تم رفض التسجيل وحذفه');
      }else{
        showToast('تعذّر الحذف — تحقق من الاتصال وحاول مجدداً');
      }
    }
    return;
  }
  if(e.target.dataset.editstock){
    openBagStockEdit(e.target.dataset.editstock);
  }
  if(e.target.dataset.delstock){
    const removedPreview = bagStock.find(b=>b.id===e.target.dataset.delstock);
    const confirmMsg = removedPreview && removedPreview.type==='issue'
      ? `حذف عملية تسليم الحقيبة للعميل "${removedPreview.issuedClientName||''}"؟ ستعود حالة حقيبته إلى "مطلوب شراء" وتُضاف الحقيبة تلقائياً للمخزون المتاح.`
      : 'حذف هذه العملية من سجل التمويل؟ سيُعاد احتساب رصيد الحقائب والمخزون تلقائياً.';
    if(await customConfirm(confirmMsg)){
      if(editingBagStockId===e.target.dataset.delstock) cancelBagStockEdit();
      const removed = bagStock.find(b=>b.id===e.target.dataset.delstock);
      const removedDesc = removed ? (removed.type==='issue' ? `تسليم حقيبة للعميل: ${removed.issuedClientName||''}` : (removed.amount!==undefined ? `${removed.type==='withdraw'?'سحب':'إيداع'} ${fmt(num(removed.amount))} ﷼` : `${removed.qty||''} حقيبة`)) : '';
      snapshotState(`حذف عملية من سجل تمويل مخزون الحقائب: ${removedDesc}`);
      bagStock = bagStock.filter(b=>b.id!==e.target.dataset.delstock);
      recalcBagFundLedger();
      const dsBagSaved = await saveBagStock();
      if(dsBagSaved !== true && dsBagSaved !== 'queued'){
        if(removed) bagStock.push(removed);
        recalcBagFundLedger();
        showToast('تعذّر حذف العملية (رفض أو تعارض) — أُعيدت العملية إلى سجل التمويل، لم يُحذف شيء');
        return;
      }
      const dsBagQueued = (dsBagSaved === 'queued');
      await saveSettings();
      // إن كانت عملية "تسليم من المخزون"، تعود حالة حقيبة العميل المرتبط إلى "مطلوب شراء" تلقائياً حتى تبقى بيانات
      // شيت العملاء متسقة مع سجل عمليات المخزون بعد حذف عملية التسليم منه مباشرة
      let delLinkedResult = true;
      if(removed && removed.type==='issue' && removed.issuedClientId){
        const linkedClient = clients.find(c=>c.id===removed.issuedClientId);
        if(linkedClient && linkedClient.bagSource==='stock'){
          linkedClient.bagSource = 'buy';
          linkedClient.bagPrice = num(settings.bagPrice) || DEFAULT_SETTINGS.bagPrice;
          linkedClient.bagInvoice = '';
          linkedClient.bagStatus = 'pending';
          delete linkedClient.bagPurchaseDate;
          delete linkedClient.bagPaymentMethod;
          syncClientLedgerEntry(linkedClient);
          const delClientSaved = await saveClients();
          const delVaultSaved = await saveVaultTx();
          delLinkedResult = combinedSaveResult(delClientSaved, delVaultSaved);
        }
      }
      // إذا كانت هذه العملية قد رُحِّلت سابقاً كخصم من الخزنة (كاش) — لأنها كانت إيداعاً كاشاً في البنك —
      // نحذف حركة الخصم المرتبطة بها من "الحركات المالية" أيضاً حتى لا يبقى رصيد الخزنة منقوصاً بلا سبب.
      const linkedTx = removed ? vaultTx.find(t=>t.bagStockRef===removed.id) : null;
      if(linkedTx){
        vaultTx = vaultTx.filter(t=>t.id!==linkedTx.id);
        const linkTxSaved = await saveVaultTx();
        if(linkTxSaved !== true && linkTxSaved !== 'queued'){
          vaultTx.push(linkedTx); bumpVaultVersion();
          delLinkedResult = combinedSaveResult(delLinkedResult, 'rejected');
        }else{
          await logAudit('delete','الحركات المالية', `تم حذف حركة صادر مرتبطة بعملية تمويل محذوفة من مخزون الحقائب: خصم ${fmt(num(linkedTx.amount))} ﷼ من الخزنة (كاش)`);
          delLinkedResult = combinedSaveResult(delLinkedResult, linkTxSaved);
        }
      }
      await logAudit('delete','مخزون الحقائب', `تم حذف عملية من سجل التمويل بتاريخ ${removed?.date}: ${removedDesc} (تمت إعادة احتساب الرصيد والمخزون)`);
      renderBags(); renderTable(); renderCourses(); renderMissingCourse();
      if(delLinkedResult === 'rejected'){
        showToast('حُذفت العملية من السجل، لكن تعذّر مزامنة بعض الأطراف المرتبطة (رفض أو تعارض) — راجع بيانات العميل/حركات الخزنة وحدّث الصفحة');
      }else if(dsBagQueued || delLinkedResult === 'queued'){
        showToast('حُذفت العملية على هذا الجهاز فقط — سترفع للسيرفر تلقائياً عند اتصال الشبكة');
      }else{
        showToast('تم حذف العملية');
      }
    }
  }
});
$('#bp-cancel')?.addEventListener('click', ()=>{ $('#bag-overlay').classList.remove('show'); bagPurchaseTargetId=null; });
$('#bag-overlay')?.addEventListener('click', e=>{ if(e.target.id==='bag-overlay'){ $('#bag-overlay').classList.remove('show'); bagPurchaseTargetId=null; } });
let _bagPurchaseFormBusy = false;
$('#bag-purchase-form')?.addEventListener('submit', async e=>{
  e.preventDefault();
  if(_bagPurchaseFormBusy) return;
  _bagPurchaseFormBusy = true;
  const _bpSubmitBtn = e.target.querySelector('[type="submit"]');
  if(_bpSubmitBtn) _bpSubmitBtn.classList.add('is-loading');
  try{
  const idx = clients.findIndex(c=>c.id===bagPurchaseTargetId);
  let bpSaved = true;
  if(idx>-1){
    snapshotState(`تسجيل شراء حقيبة للعميل: ${clients[idx].name}`);
    const prevBpStatus = clients[idx].bagStatus;
    const prevBpPurchaseDate = clients[idx].bagPurchaseDate;
    const prevBpPaymentMethod = clients[idx].bagPaymentMethod;
    const prevBpInvoice = clients[idx].bagInvoice;
    clients[idx].bagStatus = 'purchased';
    clients[idx].bagPurchaseDate = $('#bp-date').value;
    clients[idx].bagPaymentMethod = $('#bp-method').value;
    if($('#bp-invoice').value.trim()) clients[idx].bagInvoice = $('#bp-invoice').value.trim();
    bpSaved = await saveClients();
    if(bpSaved !== true && bpSaved !== 'queued'){
      clients[idx].bagStatus = prevBpStatus;
      clients[idx].bagPurchaseDate = prevBpPurchaseDate;
      clients[idx].bagPaymentMethod = prevBpPaymentMethod;
      clients[idx].bagInvoice = prevBpInvoice;
      showToast('تعذّر تسجيل شراء الحقيبة (رفض أو تعارض) — أُعيدت الحالة السابقة، أعد المحاولة');
      return;
    }
    await logAudit('edit','مخزون الحقائب', `تم تسجيل شراء حقيبة للعميل: ${clients[idx].name}`);
    // ملحوظة: أُلغي تنبيه الإيميل هنا عمداً — راجع الملحوظة في module-purchases.js لنطاق تنبيهات الإيميل الحالي.
  }
  $('#bag-overlay').classList.remove('show');
  bagPurchaseTargetId = null;
  renderBags(); renderTable(); renderCourses(); renderMissingCourse();
  if(bpSaved==='queued'){
    showToast('حُفظ شراء الحقيبة على هذا الجهاز فقط — سيرفع للسيرفر عند اتصال الشبكة');
  }else{
    showToast('تم تسجيل شراء الحقيبة');
  }
  }finally{
    _bagPurchaseFormBusy = false;
    if(_bpSubmitBtn) _bpSubmitBtn.classList.remove('is-loading');
  }
});

/* خانة الشراء السريعة بجانب "مطلوب شراء" في شيت العملاء وشيت الدورات (بكل تبويباته):
   عند التأشير عليها يتم تسليم الحقيبة من مخزون الحقائب المتوفر مباشرة (شراء مباشر بفاتورة خاصة أُلغي نهائياً). */
document.addEventListener('change', async e=>{
  if(!e.target.dataset.bagbuy) return;
  const id = e.target.dataset.bagbuy;
  const idx = clients.findIndex(c=>c.id===id);
  e.target.checked = false; // الحالة الفعلية تُقرأ من bagStatus/bagSource بعد إعادة الرسم، وليس من الخانة نفسها
  if(idx===-1) return;
  const availableStock = bagStockTotals().purchasedQty;
  if(availableStock<=0){
    if(!await customConfirm(`المخزون الحالي المتاح هو ${availableStock} — لا توجد حقائب كافية بالمخزون. هل تريد المتابعة وتسليم الحقيبة من المخزون على أي حال؟`)) return;
  }else if(!await customConfirm(`تسليم حقيبة من المخزون المتوفر للعميل "${clients[idx].name}"؟`)){
    return;
  }
  snapshotState(`تسليم حقيبة من المخزون للعميل: ${clients[idx].name}`);
  const prevBuyBagSource = clients[idx].bagSource;
  const prevBuyBagStatus = clients[idx].bagStatus;
  const prevBuyBagPurchaseDate = clients[idx].bagPurchaseDate;
  clients[idx].bagSource = 'stock';
  clients[idx].bagStatus = 'purchased';
  clients[idx].bagPurchaseDate = clients[idx].bagPurchaseDate || todayISO();
  const quickIssue = {
    id: uid(), createdBy: currentUser, type:'issue', qty:-1, unitPrice:0,
    date: clients[idx].bagPurchaseDate,
    createdAt: Date.now(),
    issuedClientId: clients[idx].id, issuedClientName: clients[idx].name,
    notes: `تسليم من المخزون للعميل: ${clients[idx].name} (من خانة الشراء السريعة)`
  };
  bagStock.push(quickIssue);
  recalcBagFundLedger();
  const quickClientsSaved = await saveClients();
  const quickBagSaved = await saveBagStock();
  const quickCombined = combinedSaveResult(quickClientsSaved, quickBagSaved);
  if(quickCombined !== true && quickCombined !== 'queued'){
    clients[idx].bagSource = prevBuyBagSource;
    clients[idx].bagStatus = prevBuyBagStatus;
    clients[idx].bagPurchaseDate = prevBuyBagPurchaseDate;
    bagStock = bagStock.filter(b=>b.id!==quickIssue.id);
    recalcBagFundLedger();
    showToast('تعذّر تسليم الحقيبة من المخزون (رفض أو تعارض) — أُعيدت الحالة السابقة');
    return;
  }
  await saveSettings();
  await logAudit('edit','مخزون الحقائب', `تم تسليم حقيبة من المخزون المتوفر للعميل: ${clients[idx].name} (من خانة الشراء السريعة)`);
  // ملحوظة: أُلغي تنبيه الإيميل هنا عمداً — راجع الملحوظة في module-purchases.js لنطاق تنبيهات الإيميل الحالي.
  renderBags(); renderTable(); renderCourses(); renderMissingCourse();
  showToast(quickCombined==='queued' ? 'حُفظ تسليم الحقيبة على هذا الجهاز فقط — سيرفع للسيرفر عند اتصال الشبكة' : 'تم تسليم الحقيبة من المخزون');
});

/* ---------------- استيراد حركات وارد وصادر من Excel إلى الحركات المالية ---------------- */
function destLabelToValue(l){
  const v = String(l||'').trim();
  if(v==='البنك') return 'bank';
  if(v==='الشبكة' || v==='شبكة المركز') return 'network';
  if(v==='شبكة المستوصف') return 'network2';
  if(v==='الخزنة (كاش)' || v==='الخزنة' || v==='كاش' || v==='') return 'vault';
  return ''; // اسم صندوق غير معروف — يُرفض الصف بدل تحويله للخزنة بصمت
}
/* بصمة حركة للاستيراد: نفس التاريخ والنوع والمبلغ والصندوق والطرف/التصنيف والملاحظة ⇐ صف مكرر */
function vaultImportSig(t){
  return [t.date, t.type, Math.round(num(t.amount)*100), t.destination||'vault',
    String(t.clientId||t.manual||t.category||'').trim(), String(t.notes||'').trim()].join('|');
}
function txTypeLabelToValue(l){
  const v = String(l||'').trim();
  if(v==='وارد' || v==='وارد (إيراد)' || v.toLowerCase()==='in') return 'in';
  if(v==='صادر' || v==='صادر (مصروف)' || v.toLowerCase()==='out') return 'out';
  return '';
}
$('#btn-template-vault-expenses')?.addEventListener('click', ()=>{
  downloadXlsx('نموذج_استيراد_حركات_مالية.xlsx', 'نموذج', [
    {'التاريخ':'2026-01-15', 'نوع الحركة':'وارد', 'المبلغ':1000, 'الحساب/الوجهة':'الخزنة (كاش)', 'طريقة الدفع':'كاش مباشر', 'رقم الهوية':'', 'البيان/الجهة':'دعم شركاء', 'التصنيف':'', 'اسم مستلم المبلغ':'', 'رقم فاتورة الشبكة':'', 'ملاحظات':''},
    {'التاريخ':'2026-01-16', 'نوع الحركة':'صادر', 'المبلغ':500, 'الحساب/الوجهة':'الخزنة (كاش)', 'طريقة الدفع':'كاش مباشر', 'رقم الهوية':'', 'البيان/الجهة':'', 'التصنيف':'إيجار', 'اسم مستلم المبلغ':'', 'رقم فاتورة الشبكة':'', 'ملاحظات':''}
  ]);
});
$('#btn-import-vault-expenses')?.addEventListener('click', ()=> $('#import-vaultexp-input').click());
$('#import-vaultexp-input')?.addEventListener('change', async e=>{
  const file = e.target.files[0];
  if(!file) return;
  try{
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, {type:'array', cellDates:true});
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json(sheet, {defval:''});
    snapshotState('استيراد حركات وارد وصادر من Excel');
    let addedIn=0, addedOut=0, skipped=0, badDest=0, dupSkipped=0;
    const changedRows = [];
    const existingSigs = new Set(vaultTx.map(vaultImportSig));
    const fxImportedTx = []; // الحركات المؤلفة من الملف لاسترجاعها لو رفض الحفظ
    for(const row of json){
      const amount = num(row['المبلغ']);
      const date = normalizeExcelDate(row['التاريخ']) || todayISO();
      const type = txTypeLabelToValue(row['نوع الحركة']);
      if(amount<=0 || !type){ skipped++; continue; }
      if(isDateLocked(date)){ skipped++; continue; } // تاريخ يقع ضمن فترة محاسبية مُقفلة — يُتخطى الصف
      const destination = destLabelToValue(row['الحساب/الوجهة']);
      if(!destination){ skipped++; badDest++; continue; }
      const methodRaw2 = String(row['طريقة الدفع']||'').trim();
      const destCh = (settings.channels||[]).find(c=>c.dest===destination);
      const method = methodRaw2 ? canonicalizeChannelName(methodRaw2) : (destCh ? destCh.name : '');
      const notes = String(row['ملاحظات']||'').trim();
      const networkInvoice = (destination==='network'||destination==='network2') ? String(row['رقم فاتورة الشبكة']||'').trim() : '';
      // استيراد نفس الملف مرتين (أو صف موجود أصلاً) كان يضاعف الحركات — نتخطى المكرر قبل حجز رقم تسلسلي
      {
        const rowClientId = String(row['رقم الهوية']||'').trim();
        const rowClient = (type==='in' && rowClientId) ? clients.find(c=>c.clientId===rowClientId) : null;
        const party = type==='in' ? (rowClient ? rowClientId : String(row['البيان/الجهة']||'').trim()) : String(row['التصنيف']||'').trim();
        const preSig = vaultImportSig({ date, type, amount, destination, clientId: party, notes });
        if(existingSigs.has(preSig)){ skipped++; dupSkipped++; continue; }
      }

      let newTx;
      if(type==='in'){
        const clientId = String(row['رقم الهوية']||'').trim();
        const client = clientId ? clients.find(c=>c.clientId===clientId) : null;
        newTx = {
          id: uid(), seq: allocVaultSeq(destination), createdAt: Date.now(), type:'in', isReturn:false,
          date, amount, method, notes,
          clientId: client ? clientId : '',
          clientName: client ? client.name : '',
          manual: !client ? String(row['البيان/الجهة']||'').trim() : '',
          category:'', recipientName:'',
          destination, networkInvoice
        };
        addedIn++;
        changedRows.push({'التاريخ':date, 'نوع الحركة':'وارد', 'المبلغ':amount, 'الحساب/الوجهة':destLabel(destination), 'طريقة الدفع':method, 'رقم الهوية':newTx.clientId, 'البيان/الجهة':newTx.manual, 'ملاحظات':notes});
      }else{
        const category = String(row['التصنيف']||'').trim();
        newTx = {
          id: uid(), seq: allocVaultSeq(destination), createdAt: Date.now(), type:'out', isReturn:false,
          date, amount, method, notes,
          clientId:'', clientName:'', manual:'',
          category,
          recipientName: String(row['اسم مستلم المبلغ']||'').trim(),
          destination, networkInvoice
        };
        if(category && !settings.expenseCategories.includes(category)) settings.expenseCategories.push(category);
        addedOut++;
        changedRows.push({'التاريخ':date, 'نوع الحركة':'صادر', 'المبلغ':amount, 'الحساب/الوجهة':destLabel(destination), 'طريقة الدفع':method, 'التصنيف':category, 'اسم مستلم المبلغ':newTx.recipientName, 'رقم فاتورة الشبكة':networkInvoice, 'ملاحظات':notes});
      }
      existingSigs.add(vaultImportSig(newTx));
      vaultTx.push(newTx);
      fxImportedTx.push(newTx);
    }
    await saveSettings();
    const importedVaultSaved = await saveVaultTx();
    await logAudit('add','الحركات المالية', `استيراد حركات وارد وصادر من Excel: تمت إضافة ${addedIn} حركة وارد و${addedOut} حركة صادر${skipped?`، وتخطي ${skipped} صف بدون مبلغ أو نوع حركة صحيح`:''}`);
    renderVault(); renderReports();
    if(importedVaultSaved !== true && importedVaultSaved !== 'queued'){
      vaultTx = vaultTx.filter(x=>!fxImportedTx.some(tx=>tx.id===x.id));
      bumpVaultVersion();
      showToast(`تعذّر حفظ الحركات المستوردة (رفض أو تعارض) — لم تُستورد أي حركة، أعد المحاولة بعد التأكد من البيانات`);
    }else if(importedVaultSaved === 'queued'){
      showToast(`حُفظ الاستيراد محلياً (${addedIn} وارد، ${addedOut} صادر) — سيرفع للسيرفر تلقائياً عند اتصال الشبكة${skipped?`، ${skipped} تم تخطيه`:''}`);
    }else{
      showToast(`تم الاستيراد: ${addedIn} حركة وارد، ${addedOut} حركة صادر${skipped?`، ${skipped} تم تخطيه`:''}${dupSkipped?` (منها ${dupSkipped} مكرر موجود مسبقاً)`:''}${badDest?` (و${badDest} اسم صندوق غير معروف — المسموح: الخزنة (كاش) / البنك / شبكة المركز / شبكة المستوصف)`:''}`);
    }
  }catch(err){
    showToast('تعذّرت قراءة الملف — تأكد من وجود أعمدة "المبلغ" و"نوع الحركة" على الأقل وأنه بصيغة Excel صحيحة');
  }finally{
    e.target.value = '';
  }
});

