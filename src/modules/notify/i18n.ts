// Strings for the notification centre, the outbox emails / WhatsApp texts, and the staff alerts.
// Event sentences are built from parts: plain strings, and { c } for codes / numbers / amounts that must stay LTR (<bdi>).

export type Part = string | { c: string };
export type Parts = Part[];

/** Values the sentences use. Every one may be missing; the sentences degrade to a shorter wording. */
export type EventVars = {
  order?: Part; invoice?: Part; tracking?: Part; ticket?: Part; amount?: Part;
  stage?: string; status?: string; note?: string; subject?: string; customer?: string;
  /** Raw outcome code: inspection pass | fail | partial, supplier payment paid | failed. */
  result?: string;
  count?: number; // customer.assigned: customers handed over; credit.decided: days of the credit sale
  expected?: Part; received?: Part; difference?: Part;
  receipt?: Part; cartons?: Part; supplier?: string; // warehouse.received
  claim?: Part; claimStatus?: string; // claim.status / claim.new (claimStatus = raw code)
  entry?: Part; // expense.approved / expense.rejected: the accountant's entry number
  container?: Part; // container.late
  product?: string; // store.quote_request: the product's name (count = the quantity asked for)
  lines?: string[]; // admin.daily_summary: one line per figure (modules/admin/digest.ts)
};

type Sentence = { title: string; text: (v: EventVars) => Parts };

const opt = (cond: unknown, ...p: Parts): Parts => (cond ? p : []);

const arClaimStatus: Record<string, string> = { submitted: 'بانتظار المراجعة', under_review: 'قيد المراجعة', approved: 'معتمدة', rejected: 'مرفوضة', paid: 'تم صرف التعويض' };
const enClaimStatus: Record<string, string> = { submitted: 'waiting for review', under_review: 'under review', approved: 'approved', rejected: 'rejected', paid: 'compensation paid' };
const claimPaid = (v: EventVars) => v.claimStatus === 'approved' || v.claimStatus === 'paid';
// purchase.stage carries the stage code in `result` (modules/purchasing)
const arPurchaseStage: Record<string, string> = { at_factory: 'لدى المصنع', preparing: 'قيد التجهيز', ready: 'جاهز', sent_to_warehouse: 'مرسل للمستودع', received: 'مستلم' };
const enPurchaseStage: Record<string, string> = { at_factory: 'at the factory', preparing: 'being prepared', ready: 'ready', sent_to_warehouse: 'sent to the warehouse', received: 'received' };
const zhClaimStatus: Record<string, string> = { submitted: '待审核', under_review: '审核中', approved: '已批准', rejected: '已拒绝', paid: '已支付赔偿' };
const zhPurchaseStage: Record<string, string> = { at_factory: '在工厂', preparing: '备货中', ready: '已备妥', sent_to_warehouse: '已发往仓库', received: '已收货' };

const arEvents: Record<string, Sentence> = {
  'warehouse.mismatch': { title: 'البضاعة المستلمة غير مطابقة للطلب', text: (v) => ['وصلت بضاعتك إلى المستودع', ...opt(v.receipt, ' برقم الإيصال ', v.receipt!), '، وتبيّن أنها غير مطابقة للطلب', ...opt(v.order, ' ', v.order!), '.', ...opt(v.note, ' سبب عدم المطابقة: ', v.note!)] },
  'warehouse.cbm_difference': { title: 'اختلاف حجم البضاعة المستلمة', text: (v) => [
    'راجعنا حجم البضاعة المستلمة للطلب ', v.order ?? '—', '. الحجم المتوقع ', v.expected ?? '—', ' م³، والمستلم ',
    v.received ?? '—', ' م³. ', v.result === 'excess' ? 'الزيادة ' : 'النقص ', v.difference ?? '—', ' م³.',
  ] },
  'order.submitted': { title: 'استلمنا طلبك', text: (v) => [...(v.order ? ['استلمنا طلبك ', v.order] : ['استلمنا طلبك']), '، وسيرسل لك فريقنا عرض السعر في أقرب وقت.'] },
  'order.needs_action': { title: 'طلبك يحتاج إجراء منك', text: (v) => [...(v.order ? ['طلبك ', v.order] : ['طلبك']), ' يحتاج إجراء منك', ...(v.note ? [': ', v.note] : ['، افتح الطلب لمعرفة المطلوب.'])] },
  'order.status': { title: 'تحديث على حالة الطلب', text: (v) => v.status ? ['تغيّرت حالة طلبك ', ...opt(v.order, v.order!, ' '), 'إلى «', v.status, '».'] : ['تم تحديث حالة طلبك', ...opt(v.order, ' ', v.order!), '.'] },
  'quote.sent': { title: 'عرض السعر جاهز', text: (v) => ['عرض السعر ', ...opt(v.order, 'لطلبك ', v.order!, ' '), 'جاهز', ...opt(v.amount, ' بقيمة ', v.amount!), '. راجعه واعتمده من البوابة.'] },
  'quote.accepted': { title: 'تم اعتماد عرض السعر', text: (v) => ['اعتمدت عرض السعر', ...opt(v.order, ' لطلبك ', v.order!), '، وبدأ فريقنا بتجهيز الشحنة.'] },
  'quote.rejected': { title: 'سجّلنا رفض عرض السعر', text: (v) => ['سجّلنا رفضك لعرض السعر', ...opt(v.order, ' على طلبك ', v.order!), '. يسعدنا نراجع التفاصيل معك متى ما احتجت.'] },
  'invoice.issued': { title: 'صدرت فاتورة جديدة', text: (v) => ['صدرت ', ...(v.invoice ? ['الفاتورة ', v.invoice] : ['فاتورة جديدة']), ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.order, ' لطلبك ', v.order!), '. تقدر تدفعها من البوابة.'] },
  'payment.received': { title: 'استلمنا دفعتك', text: (v) => ['استلمنا دفعتك', ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.invoice, ' للفاتورة ', v.invoice!), '. شكراً لك.'] },
  'payment.rejected': { title: 'تعذّر تأكيد الدفعة', text: (v) => ['تعذّر علينا تأكيد دفعتك', ...opt(v.invoice, ' للفاتورة ', v.invoice!), ...(v.note ? [': ', v.note] : ['. راجع الإيصال وارفعه مرة ثانية.'])] },
  'shipment.stage': { title: 'تم تحديث حالة شحنتك', text: (v) => ['تم تحديث حالة شحنتك', ...opt(v.tracking ?? v.order, ' ', (v.tracking ?? v.order)!), v.stage ? ` إلى: ${v.stage}.` : '.'] },
  'ticket.reply': { title: 'رد جديد على تذكرتك', text: (v) => ['ردّ فريق فليكس على تذكرتك', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), '.'] },
  'warehouse.received': { title: 'وصلت بضاعتك إلى مستودعنا في الصين', text: (v) => ['استلمنا ', ...(v.cartons ? [v.cartons, ' كرتون'] : ['بضاعتك']), ...opt(v.supplier, ` من ${v.supplier}`), ' في مستودعنا بالصين', ...opt(v.receipt, ' (', v.receipt!, ')'), '. تقدر تشوف الصور وتطلب الشحن من البوابة.'] },
  // `result` = the stage the photos were taken at: before_packing | after_packing (modules/warehouse)
  'warehouse.packed': { title: 'صور جديدة لبضاعتك', text: (v) => ['أضفنا صور بضاعتك', v.result === 'after_packing' ? ' بعد التغليف' : v.result === 'before_packing' ? ' قبل التغليف' : '', ...opt(v.receipt, ' (', v.receipt!, ')'), '. تقدر تشوفها من البوابة.'] },
  'warehouse.waybill': { title: 'بوليصة وصور بضاعتك جاهزة', text: (v) => ['وصلت بضاعتك مستودعنا في الصين', ...opt(v.cartons, ' (', v.cartons!, ' كرتون)'), '. البوليصة', ...opt(v.receipt, ' ', v.receipt!), ' وصور البضاعة جاهزة في البوابة.'] },
  'inspection.report': { title: 'تقرير الفحص جاهز', text: (v) => ['صدر تقرير فحص البضاعة', ...opt(v.order, ' لطلبك ', v.order!), v.result === 'pass' ? '، والنتيجة: مطابقة.' : v.result === 'fail' ? '، والنتيجة: غير مطابقة.' : v.result === 'partial' ? '، والنتيجة: مطابقة جزئياً.' : '.', ' افتح الطلب لمشاهدة التفاصيل والصور.'] },
  'supplier_payment.recorded': { title: 'تحديث على الدفع للمورد', text: (v) => v.result === 'failed'
    ? ['تعذّر تحويل الدفعة للمورد', ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.order, ' في طلبك ', v.order!), '. فريقنا يتابع الموضوع وبيتواصل معك.']
    : ['حوّلنا للمورد', ...opt(v.amount, ' مبلغ ', v.amount!), ...opt(v.order, ' عن طلبك ', v.order!), '. تجد الإيصال في صفحة الطلب.'] },
  'claim.status': { title: 'تحديث على مطالبتك', text: (v) => ['مطالبتك', ...opt(v.claim, ' ', v.claim!), ...(v.claimStatus ? [' الآن: ', arClaimStatus[v.claimStatus] ?? v.claimStatus] : [' تم تحديثها']), ...opt(v.amount && claimPaid(v), ' بمبلغ ', v.amount!), '.', ...opt(v.note, ' ', v.note!)] },
  'acd.approved': { title: 'تم اعتماد شهادة ACD', text: (v) => ['تم اعتماد شهادة ACD', ...opt(v.order, ' لطلبك ', v.order!), '. تجد الشهادة في صفحة الطلب.'] },
  'purchase.stage': { title: 'تحديث على طلب الشراء', text: (v) => ['طلب الشراء', ...opt(v.order, ' ', v.order!), ...(v.result ? [' الآن: ', arPurchaseStage[v.result] ?? v.result, '.'] : [' انتقل لمرحلة جديدة.'])] },
  _: { title: 'تحديث جديد', text: () => ['لديك تحديث جديد في حسابك على بوابة فليكس.'] },
};

const enEvents: Record<string, Sentence> = {
  'warehouse.mismatch': { title: 'Received goods do not match the order', text: (v) => ['Your goods arrived at the warehouse', ...opt(v.receipt, ' (receipt ', v.receipt!, ')'), ' but do not match the order', ...opt(v.order, ' ', v.order!), '.', ...opt(v.note, ' Reason: ', v.note!)] },
  'warehouse.cbm_difference': { title: 'Warehouse volume discrepancy', text: (v) => [
    'For order ', v.order ?? '—', ', we expected ', v.expected ?? '—', ' m³ and received ', v.received ?? '—',
    ' m³. The ', v.result === 'excess' ? 'excess' : 'shortfall', ' is ', v.difference ?? '—', ' m³.',
  ] },
  'order.submitted': { title: 'Order received', text: (v) => ['We received your order', ...opt(v.order, ' ', v.order!), '. Our team will send you a quote shortly.'] },
  'order.needs_action': { title: 'Your order needs action', text: (v) => ['Your order', ...opt(v.order, ' ', v.order!), ' needs action from you', ...(v.note ? [': ', v.note] : ['. Open the order to see what is needed.'])] },
  'order.status': { title: 'Order status update', text: (v) => v.status ? ['Your order', ...opt(v.order, ' ', v.order!), ' is now “', v.status, '”.'] : ['Your order', ...opt(v.order, ' ', v.order!), ' was updated.'] },
  'quote.sent': { title: 'Your quote is ready', text: (v) => ['The quote', ...opt(v.order, ' for order ', v.order!), ' is ready', ...opt(v.amount, ': ', v.amount!), '. Review and accept it in the portal.'] },
  'quote.accepted': { title: 'Quote accepted', text: (v) => ['You accepted the quote', ...opt(v.order, ' for order ', v.order!), '. Our team is preparing the shipment.'] },
  'quote.rejected': { title: 'Quote declined', text: (v) => ['We recorded that you declined the quote', ...opt(v.order, ' for order ', v.order!), '. We are happy to go over the details with you.'] },
  'invoice.issued': { title: 'New invoice', text: (v) => [...(v.invoice ? ['Invoice ', v.invoice] : ['A new invoice']), ' was issued', ...opt(v.amount, ' for ', v.amount!), ...opt(v.order, ' (order ', v.order!, ')'), '. You can pay it in the portal.'] },
  'payment.received': { title: 'Payment received', text: (v) => ['We received your payment', ...opt(v.amount, ' of ', v.amount!), ...opt(v.invoice, ' for invoice ', v.invoice!), '. Thank you.'] },
  'payment.rejected': { title: 'Payment not confirmed', text: (v) => ['We could not confirm your payment', ...opt(v.invoice, ' for invoice ', v.invoice!), ...(v.note ? [': ', v.note] : ['. Please check the receipt and upload it again.'])] },
  'shipment.stage': { title: 'Your shipment status was updated', text: (v) => ['The status of your shipment', ...opt(v.tracking ?? v.order, ' ', (v.tracking ?? v.order)!), v.stage ? ` is now: ${v.stage}.` : ' was updated.'] },
  'ticket.reply': { title: 'New reply on your ticket', text: (v) => ['FXL replied to your ticket', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), '.'] },
  'warehouse.received': { title: 'Your goods reached our China warehouse', text: (v) => ['We received ', ...(v.cartons ? [v.cartons, ' cartons'] : ['your goods']), ...opt(v.supplier, ` from ${v.supplier}`), ' at our China warehouse', ...opt(v.receipt, ' (', v.receipt!, ')'), '. See the photos and request shipping in the portal.'] },
  'warehouse.waybill': { title: 'Your waybill and photos are ready', text: (v) => ['Your goods reached our China warehouse', ...opt(v.cartons, ' (', v.cartons!, ' cartons)'), '. Waybill', ...opt(v.receipt, ' ', v.receipt!), ' and the photos are in the portal.'] },
  'warehouse.packed': { title: 'New photos of your goods', text: (v) => ['We added photos of your goods', v.result === 'after_packing' ? ' after packing' : v.result === 'before_packing' ? ' before packing' : '', ...opt(v.receipt, ' (', v.receipt!, ')'), '. See them in the portal.'] },
  'inspection.report': { title: 'Inspection report ready', text: (v) => ['The inspection report', ...opt(v.order, ' for order ', v.order!), ' is ready', v.result === 'pass' ? ': passed.' : v.result === 'fail' ? ': failed.' : v.result === 'partial' ? ': partially passed.' : '.', ' Open the order to see the details and photos.'] },
  'supplier_payment.recorded': { title: 'Supplier payment update', text: (v) => v.result === 'failed'
    ? ['The payment to your supplier', ...opt(v.amount, ' of ', v.amount!), ...opt(v.order, ' (order ', v.order!, ')'), ' could not be completed. Our team is on it and will contact you.']
    : ['We paid your supplier', ...opt(v.amount, ' ', v.amount!), ...opt(v.order, ' for order ', v.order!), '. The receipt is on the order page.'] },
  'claim.status': { title: 'Claim update', text: (v) => ['Your claim', ...opt(v.claim, ' ', v.claim!), ...(v.claimStatus ? [' is now ', enClaimStatus[v.claimStatus] ?? v.claimStatus] : [' was updated']), ...opt(v.amount && claimPaid(v), ' for ', v.amount!), '.', ...opt(v.note, ' ', v.note!)] },
  'acd.approved': { title: 'ACD certificate approved', text: (v) => ['The ACD certificate', ...opt(v.order, ' for order ', v.order!), ' was approved. You can find it on the order page.'] },
  'purchase.stage': { title: 'Purchase update', text: (v) => ['Your purchase order', ...opt(v.order, ' ', v.order!), ...(v.result ? [' is now ', enPurchaseStage[v.result] ?? v.result, '.'] : [' moved to a new stage.'])] },
  _: { title: 'New update', text: () => ['You have a new update in your FXL portal account.'] },
};

const zhEvents: Record<string, Sentence> = {
  'warehouse.mismatch': { title: '入库货物与订单不符', text: (v) => ['货物已到仓', ...opt(v.receipt, '，收货单号 ', v.receipt!), '，与订单', ...opt(v.order, ' ', v.order!), '不符。', ...opt(v.note, '原因：', v.note!)] },
  'warehouse.cbm_difference': { title: '入库体积差异', text: (v) => [
    '订单 ', v.order ?? '—', ' 预计体积 ', v.expected ?? '—', ' m³，实收 ', v.received ?? '—',
    ' m³，', v.result === 'excess' ? '超出 ' : '不足 ', v.difference ?? '—', ' m³。',
  ] },
  'order.submitted': { title: '已收到您的订单', text: (v) => ['我们已收到您的订单', ...opt(v.order, ' ', v.order!), '，我们的团队将尽快向您发送报价。'] },
  'order.needs_action': { title: '您的订单需要处理', text: (v) => ['您的订单', ...opt(v.order, ' ', v.order!, ' '), '需要您处理', ...(v.note ? ['：', v.note] : ['。请打开订单查看所需内容。'])] },
  'order.status': { title: '订单状态更新', text: (v) => v.status ? ['您的订单', ...opt(v.order, ' ', v.order!, ' '), '当前状态为“', v.status, '”。'] : ['您的订单', ...opt(v.order, ' ', v.order!, ' '), '已更新。'] },
  'quote.sent': { title: '您的报价已准备好', text: (v) => [...opt(v.order, '订单 ', v.order!, ' 的'), '报价已准备好', ...opt(v.amount, '：', v.amount!), '。请在门户中查看并确认。'] },
  'quote.accepted': { title: '已确认报价', text: (v) => ['您已确认', ...opt(v.order, '订单 ', v.order!, ' 的'), '报价。我们的团队正在准备发货。'] },
  'quote.rejected': { title: '已拒绝报价', text: (v) => ['我们已记录您拒绝了', ...opt(v.order, '订单 ', v.order!, ' 的'), '报价。如需了解详情，我们很乐意与您沟通。'] },
  'invoice.issued': { title: '新发票', text: (v) => [...(v.invoice ? ['发票 ', v.invoice, ' '] : ['一张新发票']), '已开具', ...opt(v.amount, '，金额 ', v.amount!), ...opt(v.order, '（订单 ', v.order!, '）'), '。您可以在门户中付款。'] },
  'payment.received': { title: '已收到付款', text: (v) => ['我们已收到您', ...opt(v.invoice, '针对发票 ', v.invoice!, ' 的'), '付款', ...opt(v.amount, '，金额 ', v.amount!), '。谢谢！'] },
  'payment.rejected': { title: '付款未确认', text: (v) => ['我们无法确认您', ...opt(v.invoice, '针对发票 ', v.invoice!, ' 的'), '付款', ...(v.note ? ['：', v.note] : ['。请检查付款凭证并重新上传。'])] },
  'shipment.stage': { title: '您的货运状态已更新', text: (v) => ['您的货物', ...opt(v.tracking ?? v.order, ' ', (v.tracking ?? v.order)!, ' '), v.stage ? `当前状态为：${v.stage}。` : '状态已更新。'] },
  'ticket.reply': { title: '您的工单有新回复', text: (v) => ['FXL 已回复您的工单', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, `“${v.subject}”`), '。'] },
  'warehouse.received': { title: '您的货物已到达我们的中国仓库', text: (v) => ['我们的中国仓库已收到', ...opt(v.supplier, `来自 ${v.supplier} 的`), ...(v.cartons ? [' ', v.cartons, ' 箱货物'] : ['您的货物']), ...opt(v.receipt, '（', v.receipt!, '）'), '。请在门户中查看照片并申请发货。'] },
  'warehouse.waybill': { title: '您的运单和照片已准备好', text: (v) => ['您的货物', ...opt(v.cartons, '（', v.cartons!, ' 箱）'), '已到达我们的中国仓库。运单', ...opt(v.receipt, ' ', v.receipt!, ' '), '和照片已上传至门户。'] },
  'warehouse.packed': { title: '您的货物有新照片', text: (v) => ['我们已添加您货物', v.result === 'after_packing' ? '包装后' : v.result === 'before_packing' ? '包装前' : '', '的照片', ...opt(v.receipt, '（', v.receipt!, '）'), '。请在门户中查看。'] },
  'inspection.report': { title: '验货报告已出', text: (v) => [...opt(v.order, '订单 ', v.order!, ' 的'), '验货报告已出', v.result === 'pass' ? '：合格。' : v.result === 'fail' ? '：不合格。' : v.result === 'partial' ? '：部分合格。' : '。', '请打开订单查看详情和照片。'] },
  'supplier_payment.recorded': { title: '供应商付款更新', text: (v) => v.result === 'failed'
    ? ['向您的供应商', ...opt(v.order, '（订单 ', v.order!, '）'), '的付款', ...opt(v.amount, ' ', v.amount!), '未能完成。我们的团队正在处理，并会与您联系。']
    : ['我们已向您的供应商付款', ...opt(v.amount, ' ', v.amount!), ...opt(v.order, '（订单 ', v.order!, '）'), '。转账凭证可在订单页面查看。'] },
  'claim.status': { title: '索赔更新', text: (v) => ['您的索赔', ...opt(v.claim, ' ', v.claim!, ' '), ...(v.claimStatus ? ['当前状态：', zhClaimStatus[v.claimStatus] ?? v.claimStatus] : ['已更新']), ...opt(v.amount && claimPaid(v), '，金额 ', v.amount!), '。', ...opt(v.note, v.note!)] },
  'acd.approved': { title: 'ACD 证书已批准', text: (v) => [...opt(v.order, '订单 ', v.order!, ' 的'), 'ACD 证书已获批准。您可以在订单页面找到它。'] },
  'purchase.stage': { title: '采购更新', text: (v) => ['您的采购订单', ...opt(v.order, ' ', v.order!, ' '), ...(v.result ? ['当前状态：', zhPurchaseStage[v.result] ?? v.result, '。'] : ['已进入新阶段。'])] },
  _: { title: '新动态', text: () => ['您的 FXL 门户账户有新的动态。'] },
};

// Staff alerts (email to STAFF_NOTIFY_EMAIL, optional WhatsApp)
const arStaff: Record<string, Sentence> = {
  'order.submitted': { title: 'طلب جديد بانتظار التسعير', text: (v) => ['وصل طلب جديد', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` من ${v.customer}`), '، بانتظار التسعير.'] },
  'ticket.message': { title: 'رسالة دعم جديدة', text: (v) => ['رسالة جديدة', ...opt(v.ticket, ' على التذكرة ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), ...opt(v.customer, ` من ${v.customer}`), '.'] },
  'ticket.new': { title: 'تذكرة دعم جديدة', text: (v) => ['فتح العميل', ...opt(v.customer, ` ${v.customer}`), ' تذكرة جديدة', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), '.'] },
  'payment.receipt': { title: 'إيصال تحويل بانتظار المراجعة', text: (v) => ['رفع العميل', ...opt(v.customer, ` ${v.customer}`), ' إيصال تحويل', ...opt(v.invoice, ' للفاتورة ', v.invoice!), ...opt(v.amount, ' بمبلغ ', v.amount!), '.'] },
  'invoice.drafts': { title: 'مسودات فواتير شحن بانتظار المراجعة', text: () => ['أُنشئت مسودات فواتير شحن لحاوية تقترب من الوصول. راجعها واعتمدها.'] },
  'invoice.request': { title: 'فاتورة بانتظار موافقتك', text: (v) => [...(v.invoice ? ['الفاتورة ', v.invoice] : ['فاتورة جديدة']), ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.order, ' للطلب ', v.order!), ' بانتظار موافقة المحاسب أو الإدارة.'] },
  'invoice.approved': { title: 'فاتورة معتمدة وجاهزة للإرسال', text: (v) => [...(v.invoice ? ['الفاتورة ', v.invoice] : ['الفاتورة']), ...opt(v.order, ' للطلب ', v.order!), ' معتمدة. أرسلها للعميل من صفحتها.'] },
  'quote.accepted': { title: 'العميل اعتمد عرض السعر', text: (v) => ['اعتمد العميل عرض السعر', ...opt(v.order, ' للطلب ', v.order!), '.'] },
  'quote.rejected': { title: 'العميل رفض عرض السعر', text: (v) => ['رفض العميل عرض السعر', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.note, `: ${v.note}`), '.'] },
  'claim.new': { title: 'مطالبة تلف أو فقدان جديدة', text: (v) => ['فتح العميل', ...opt(v.customer, ` ${v.customer}`), ' مطالبة جديدة', ...opt(v.claim, ' ', v.claim!), ...opt(v.tracking, ' على الشحنة ', v.tracking!), ...opt(v.amount, ' بمبلغ ', v.amount!), '.'] },
  'expense.approved': { title: 'اعتمدت الإدارة المصروف', text: (v) => ['اعتمدت الإدارة المصروف', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' بمبلغ ', v.amount!), '.', ...opt(v.note, ` ملاحظة: ${v.note}`)] },
  'expense.rejected': { title: 'رفضت الإدارة المصروف', text: (v) => ['رفضت الإدارة المصروف', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' بمبلغ ', v.amount!), ...(v.note ? [`. السبب: ${v.note}`] : ['.']), ' تقدر تعدّله وترسله من جديد.'] },
  'admin.daily_summary': { title: 'الملخص اليومي', text: (v) => (v.lines ?? []).flatMap((l, i) => (i ? ['\n', l] : [l])) },
  'customer.assigned': { title: 'عملاء جدد مسندون إليك', text: (v) => [!v.count || v.count === 1 ? 'تم إسناد عميل إليك' : v.count === 2 ? 'تم إسناد عميلين إليك' : v.count <= 10 ? `تم إسناد ${v.count} عملاء إليك` : `تم إسناد ${v.count} عميلاً إليك`, '.'] },
  'agent.gaps': { title: 'أسئلة لم يعرف المساعد الذكي جوابها', text: (v) => [`سأل العملاء هذا الأسبوع ${v.count === 1 ? 'سؤالاً واحداً' : v.count === 2 ? 'سؤالين' : v.count && v.count <= 10 ? `${v.count} أسئلة` : `${v.count ?? 0} سؤالاً`} لم يجد المساعد جوابها في «معلومات الشركة». أضف الجواب في مقال يقرؤه مساعد العملاء:`, ...(v.lines ?? []).flatMap((l) => ['\n', `• ${l}`])] },
  'agent.handoff': { title: 'عميل يطلب التحدث مع موظف', text: (v) => [...opt(v.customer, `${v.customer} `), 'طلب من المساعد الذكي التحويل إلى موظف', ...opt(v.subject, `: «${v.subject}»`), v.result === 'owner' ? '. أُسندت إليك لأنه من عملائك.' : '. أول من يرد يُسند إليه.'] },
  'ticket.assigned': { title: 'محادثة مسندة إليك', text: (v) => ['أُسندت إليك التذكرة', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.customer, ` للعميل ${v.customer}`), '.'] },
  'credit.decided': { title: 'قرار الإدارة في البيع الآجل', text: (v) => [v.result === 'approved' ? 'اعتمدت الإدارة البيع الآجل' : 'رفضت الإدارة البيع الآجل', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.result === 'approved' && v.count, ` لمدة ${v.count} يوم`), '.', ...opt(v.note, ` ملاحظة: ${v.note}`)] },
  'store.quote_request': { title: 'طلب عرض سعر على منتج', text: (v) => ['طلب العميل', ...opt(v.customer, ` ${v.customer}`), ' عرض سعر على ', v.product ? `«${v.product}»` : 'منتج من المتجر', ...opt(v.count, '، الكمية: ', { c: String(v.count) }), '.', ...opt(v.note, ` ملاحظة العميل: ${v.note}`)] },
  'ticket.reopened': { title: 'تذكرة أُعيد فتحها', text: (v) => ['أعاد العميل', ...opt(v.customer, ` ${v.customer}`), ' فتح التذكرة', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), '.'] },
  'customer.new': { title: 'عميل جديد', text: (v) => [v.customer ? `سجّل ${v.customer} حساباً جديداً` : 'سجّل عميل حساباً جديداً', '.'] },
  'order.customer_reply': { title: 'العميل رد على طلب المعلومات', text: (v) => ['أرسل العميل', ...opt(v.customer, ` ${v.customer}`), ' المطلوب', ...opt(v.order, ' للطلب ', v.order!), '. الطلب جاهز للمراجعة.'] },
  'order.cancelled': { title: 'العميل ألغى طلباً', text: (v) => ['ألغى العميل', ...opt(v.customer, ` ${v.customer}`), ' الطلب', ...opt(v.order, ' ', v.order!), '.'] },
  'packing.updated': { title: 'قائمة تعبئة جديدة', text: (v) => ['حدّث العميل', ...opt(v.customer, ` ${v.customer}`), ' قائمة التعبئة', ...opt(v.order, ' للطلب ', v.order!), '.'] },
  'documents.uploaded': { title: 'مستندات جديدة من العميل', text: (v) => ['رفع العميل', ...opt(v.customer, ` ${v.customer}`), ' مستندات', ...opt(v.order, ' للطلب ', v.order!), '.'] },
  'order.handoff': { title: 'طلب محوّل للعمليات', text: (v) => ['حُوّل الطلب', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), ' للعمليات.', ...opt(v.note, ` ملاحظة: ${v.note}`)] },
  'quote.approval': { title: 'عرض سعر بانتظار موافقتك', text: (v) => ['عرض سعر بخصم أو بسعر أقل', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.amount, ' بمبلغ ', v.amount!), ' بانتظار موافقة الإدارة.'] },
  'quote.decided': { title: 'قرار الإدارة في عرض السعر', text: (v) => [v.result === 'approved' ? 'وافقت الإدارة على عرض السعر وأُرسل للعميل' : 'رفضت الإدارة عرض السعر', ...opt(v.order, '، الطلب ', v.order!), '.', ...opt(v.note, ` ملاحظة: ${v.note}`)] },
  'credit.requested': { title: 'طلب بيع آجل بانتظار موافقتك', text: (v) => ['طلب بيع آجل', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.count, ` لمدة ${v.count} يوم`), '.', ...opt(v.note, ` السبب: ${v.note}`)] },
  'expense.submitted': { title: 'مصروف بانتظار موافقتك', text: (v) => ['المصروف', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' بمبلغ ', v.amount!), ' بانتظار موافقة الإدارة.'] },
  'payment.received': { title: 'تم تأكيد دفعة', text: (v) => ['تأكد استلام دفعة', ...opt(v.customer, ` من ${v.customer}`), ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.invoice, ' للفاتورة ', v.invoice!), '.'] },
  'payment.rejected': { title: 'رُفض إيصال دفع', text: (v) => ['رُفض إيصال الدفع', ...opt(v.customer, ` من ${v.customer}`), ...opt(v.invoice, ' للفاتورة ', v.invoice!), '.', ...opt(v.note, ` السبب: ${v.note}`)] },
  'invoice.overdue': { title: 'فاتورة تأخر سدادها', text: (v) => [...(v.invoice ? ['الفاتورة ', v.invoice] : ['فاتورة']), ...opt(v.customer, ` على ${v.customer}`), ' تجاوزت موعد السداد', ...opt(v.amount, '، المتبقي ', v.amount!), '.'] },
  'container.late': { title: 'حاوية متأخرة', text: (v) => ['الحاوية', ...opt(v.container, ' ', v.container!), ' تجاوزت موعد التجهيز ولم تغادر بعد.'] },
  'claim.status': { title: 'تحديث على مطالبة', text: (v) => ['المطالبة', ...opt(v.claim, ' ', v.claim!), ...opt(v.customer, ` للعميل ${v.customer}`), ...(v.claimStatus ? [' أصبحت ', arClaimStatus[v.claimStatus] ?? v.claimStatus] : [' تحدّثت']), '.'] },
  'order.status': { title: 'تغيّرت حالة طلب', text: (v) => ['الطلب', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), ...(v.status ? [' أصبح «', v.status, '»'] : [' تحدّثت حالته']), '.'] },
  'order.needs_action': { title: 'طُلبت معلومات من العميل', text: (v) => ['الطلب', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), ' بانتظار رد العميل', ...opt(v.note, `: ${v.note}`), '.'] },
  'warehouse.received': { title: 'بضاعة وصلت المستودع', text: (v) => ['وصلت بضاعة', ...opt(v.customer, ` العميل ${v.customer}`), ' إلى مستودع الصين', ...opt(v.receipt, '، الإيصال ', v.receipt!), ...opt(v.cartons, '، الكراتين: ', v.cartons!), '.'] },
  'shipment.stage': { title: 'تحديث على شحنة عميلك', text: (v) => ['شحنة', ...opt(v.customer, ` ${v.customer}`), ...opt(v.tracking, ' ', v.tracking!), ...(v.stage ? [' أصبحت «', v.stage, '»'] : [' تحدّثت']), '.'] },
  'purchase.stage': { title: 'تحديث على طلب شراء', text: (v) => ['طلب الشراء', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), ...(v.result ? [' أصبح: ', arPurchaseStage[v.result] ?? v.result] : [' انتقل لمرحلة جديدة']), '.'] },
  'acd.approved': { title: 'اعتُمدت شهادة ACD', text: (v) => ['اعتُمدت شهادة ACD', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), '.'] },
  'warehouse.waybill': { title: 'بوليصة وصور بضاعة عميلك', text: (v) => ['جهزت البوليصة', ...opt(v.receipt, ' ', v.receipt!), ' وصور البضاعة', ...opt(v.customer, ` للعميل ${v.customer}`), ' وأُرسلت له.'] },
  'inspection.report': { title: 'تقرير فحص جاهز', text: (v) => ['صدر تقرير فحص البضاعة', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.customer, ` للعميل ${v.customer}`), '.'] },
  'supplier_payment.recorded': { title: 'دفعة لمورد عميلك', text: (v) => [v.result === 'failed' ? 'تعذّر الدفع للمورد' : 'سُجّلت دفعة للمورد', ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.order, ' للطلب ', v.order!), '.'] },
  _: { title: 'تنبيه من البوابة', text: () => ['حدث جديد في بوابة العملاء يحتاج متابعة.'] },
};
const enStaff: Record<string, Sentence> = {
  'order.submitted': { title: 'New order awaiting pricing', text: (v) => ['New order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` from ${v.customer}`), ' is waiting for a quote.'] },
  'ticket.message': { title: 'New support message', text: (v) => ['New message', ...opt(v.ticket, ' on ticket ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), ...opt(v.customer, ` from ${v.customer}`), '.'] },
  'ticket.new': { title: 'New support ticket', text: (v) => [...opt(v.customer, `${v.customer} `), 'opened a new ticket', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), '.'] },
  'payment.receipt': { title: 'Transfer receipt to review', text: (v) => ['A transfer receipt was uploaded', ...opt(v.invoice, ' for invoice ', v.invoice!), ...opt(v.amount, ' (', v.amount!, ')'), ...opt(v.customer, ` by ${v.customer}`), '.'] },
  'invoice.drafts': { title: 'Shipping invoice drafts to review', text: () => ['Shipping invoice drafts were created for a container about to arrive. Review and approve them.'] },
  'invoice.request': { title: 'Invoice waiting for approval', text: (v) => [...(v.invoice ? ['Invoice ', v.invoice] : ['A new invoice']), ...opt(v.amount, ' for ', v.amount!), ...opt(v.order, ' (order ', v.order!, ')'), ' is waiting for the accountant or management.'] },
  'invoice.approved': { title: 'Invoice approved, ready to send', text: (v) => [...(v.invoice ? ['Invoice ', v.invoice] : ['The invoice']), ...opt(v.order, ' (order ', v.order!, ')'), ' is approved. Send it to the customer from its page.'] },
  'quote.accepted': { title: 'Quote accepted', text: (v) => ['The customer accepted the quote', ...opt(v.order, ' for order ', v.order!), '.'] },
  'quote.rejected': { title: 'Quote declined', text: (v) => ['The customer declined the quote', ...opt(v.order, ' for order ', v.order!), ...opt(v.note, `: ${v.note}`), '.'] },
  'claim.new': { title: 'New damage / loss claim', text: (v) => [...opt(v.customer, `${v.customer} `), 'opened a new claim', ...opt(v.claim, ' ', v.claim!), ...opt(v.tracking, ' on shipment ', v.tracking!), ...opt(v.amount, ' (', v.amount!, ')'), '.'] },
  'expense.approved': { title: 'Expense approved', text: (v) => ['Management approved the expense', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' (', v.amount!, ')'), '.', ...opt(v.note, ` Note: ${v.note}`)] },
  'expense.rejected': { title: 'Expense rejected', text: (v) => ['Management rejected the expense', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' (', v.amount!, ')'), ...(v.note ? [`. Reason: ${v.note}`] : ['.']), ' You can correct it and send it again.'] },
  'admin.daily_summary': { title: 'Daily summary', text: (v) => (v.lines ?? []).flatMap((l, i) => (i ? ['\n', l] : [l])) },
  'customer.assigned': { title: 'Customers assigned to you', text: (v) => [!v.count || v.count === 1 ? 'A customer was assigned to you' : `${v.count} customers were assigned to you`, '.'] },
  'agent.gaps': { title: 'Questions the AI assistant could not answer', text: (v) => [`This week customers asked ${v.count ?? 0} questions the assistant found no answer to in Company information. Add the answer in an article the customer assistant reads:`, ...(v.lines ?? []).flatMap((l) => ['\n', `• ${l}`])] },
  'agent.handoff': { title: 'A customer wants an employee', text: (v) => [...opt(v.customer, `${v.customer} `), 'asked the AI assistant for an employee', ...opt(v.subject, `: “${v.subject}”`), v.result === 'owner' ? '. It is assigned to you: this is your customer.' : '. The first to reply takes it.'] },
  'ticket.assigned': { title: 'Chat assigned to you', text: (v) => ['Ticket', ...opt(v.ticket, ' ', v.ticket!), ' was assigned to you', ...opt(v.customer, ` (${v.customer})`), '.'] },
  'credit.decided': { title: 'Credit sale decision', text: (v) => [v.result === 'approved' ? 'Management approved the credit sale' : 'Management rejected the credit sale', ...opt(v.order, ' for order ', v.order!), ...opt(v.result === 'approved' && v.count, ` (${v.count} days)`), '.', ...opt(v.note, ` Note: ${v.note}`)] },
  'store.quote_request': { title: 'Quote request for a product', text: (v) => [...(v.customer ? [`${v.customer} asked`] : ['A customer asked']), ' for a quote on ', v.product ? `“${v.product}”` : 'a store product', ...opt(v.count, ', quantity: ', { c: String(v.count) }), '.', ...opt(v.note, ` Customer note: ${v.note}`)] },
  'ticket.reopened': { title: 'Ticket reopened', text: (v) => [v.customer ? `${v.customer} reopened` : 'The customer reopened', ' ticket', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), '.'] },
  'customer.new': { title: 'New customer', text: (v) => [`${v.customer ?? 'A customer'} opened an account.`] },
  'order.customer_reply': { title: 'Customer answered your question', text: (v) => [v.customer ?? 'The customer', ' sent what was asked for', ...opt(v.order, ' on order ', v.order!), '. The order is ready for review.'] },
  'order.cancelled': { title: 'Customer cancelled an order', text: (v) => [v.customer ?? 'The customer', ' cancelled order', ...opt(v.order, ' ', v.order!), '.'] },
  'packing.updated': { title: 'New packing list', text: (v) => [v.customer ?? 'The customer', ' updated the packing list', ...opt(v.order, ' of order ', v.order!), '.'] },
  'documents.uploaded': { title: 'New documents from a customer', text: (v) => [v.customer ?? 'The customer', ' uploaded documents', ...opt(v.order, ' for order ', v.order!), '.'] },
  'order.handoff': { title: 'Order handed to operations', text: (v) => ['Order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` of ${v.customer}`), ' was handed to operations.', ...opt(v.note, ` Note: ${v.note}`)] },
  'quote.approval': { title: 'Quote waiting for your approval', text: (v) => ['A quote with a discount or a lower price', ...opt(v.order, ' for order ', v.order!), ...opt(v.amount, ' (', v.amount!, ')'), ' is waiting for management.'] },
  'quote.decided': { title: 'Decision on your quote', text: (v) => [v.result === 'approved' ? 'Management approved the quote and it was sent to the customer' : 'Management rejected the quote', ...opt(v.order, ', order ', v.order!), '.', ...opt(v.note, ` Note: ${v.note}`)] },
  'credit.requested': { title: 'Credit sale waiting for your approval', text: (v) => ['A credit sale was requested', ...opt(v.order, ' for order ', v.order!), ...opt(v.count, ` (${v.count} days)`), '.', ...opt(v.note, ` Reason: ${v.note}`)] },
  'expense.submitted': { title: 'Expense waiting for your approval', text: (v) => ['Expense', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, ' (', v.amount!, ')'), ' is waiting for management.'] },
  'payment.received': { title: 'Payment confirmed', text: (v) => ['A payment', ...opt(v.customer, ` from ${v.customer}`), ...opt(v.amount, ' of ', v.amount!), ...opt(v.invoice, ' for invoice ', v.invoice!), ' was confirmed.'] },
  'payment.rejected': { title: 'Payment receipt rejected', text: (v) => ['The payment receipt', ...opt(v.customer, ` from ${v.customer}`), ...opt(v.invoice, ' for invoice ', v.invoice!), ' was rejected.', ...opt(v.note, ` Reason: ${v.note}`)] },
  'invoice.overdue': { title: 'Invoice overdue', text: (v) => [...(v.invoice ? ['Invoice ', v.invoice] : ['An invoice']), ...opt(v.customer, ` of ${v.customer}`), ' is past its due date', ...opt(v.amount, ', balance ', v.amount!), '.'] },
  'container.late': { title: 'Late container', text: (v) => ['Container', ...opt(v.container, ' ', v.container!), ' is past its preparation deadline and has not left.'] },
  'claim.status': { title: 'Claim update', text: (v) => ['Claim', ...opt(v.claim, ' ', v.claim!), ...opt(v.customer, ` of ${v.customer}`), ...(v.claimStatus ? [' is now ', enClaimStatus[v.claimStatus] ?? v.claimStatus] : [' was updated']), '.'] },
  'order.status': { title: 'Order status changed', text: (v) => ['Order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` of ${v.customer}`), ...(v.status ? [' is now “', v.status, '”'] : [' was updated']), '.'] },
  'order.needs_action': { title: 'Information asked from a customer', text: (v) => ['Order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` of ${v.customer}`), ' is waiting for the customer', ...opt(v.note, `: ${v.note}`), '.'] },
  'warehouse.waybill': { title: "Waybill and photos of your customer's goods", text: (v) => ['Waybill', ...opt(v.receipt, ' ', v.receipt!), ' and the photos', ...opt(v.customer, ` of ${v.customer}`), ' were sent to the customer.'] },
  'warehouse.received': { title: 'Goods arrived at the warehouse', text: (v) => ['Goods', ...opt(v.customer, ` of ${v.customer}`), ' arrived at the China warehouse', ...opt(v.receipt, ', receipt ', v.receipt!), ...opt(v.cartons, ', cartons: ', v.cartons!), '.'] },
  'shipment.stage': { title: "Update on your customer's shipment", text: (v) => ['Shipment', ...opt(v.tracking, ' ', v.tracking!), ...opt(v.customer, ` of ${v.customer}`), ...(v.stage ? [' is now “', v.stage, '”'] : [' was updated']), '.'] },
  'purchase.stage': { title: 'Purchase order update', text: (v) => ['Purchase order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` of ${v.customer}`), ...(v.result ? [' is now ', enPurchaseStage[v.result] ?? v.result] : [' moved to a new stage']), '.'] },
  'acd.approved': { title: 'ACD certificate approved', text: (v) => ['The ACD certificate', ...opt(v.order, ' of order ', v.order!), ...opt(v.customer, ` (${v.customer})`), ' was approved.'] },
  'inspection.report': { title: 'Inspection report ready', text: (v) => ['The inspection report', ...opt(v.order, ' of order ', v.order!), ...opt(v.customer, ` (${v.customer})`), ' is ready.'] },
  'supplier_payment.recorded': { title: "Payment to your customer's supplier", text: (v) => [v.result === 'failed' ? 'The payment to the supplier failed' : 'A payment to the supplier was recorded', ...opt(v.amount, ' (', v.amount!, ')'), ...opt(v.order, ' for order ', v.order!), '.'] },
  _: { title: 'Portal alert', text: () => ['Something new in the client portal needs a look.'] },
};
const who = (v: EventVars) => (v.customer ? `${v.customer} ` : '客户');
const zhStaff: Record<string, Sentence> = {
  'order.submitted': { title: '新订单待报价', text: (v) => ['新订单', ...opt(v.order, ' ', v.order!), ...opt(v.customer, `（${v.customer}）`), '正在等待报价。'] },
  'ticket.message': { title: '新的支持消息', text: (v) => ['工单', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, `“${v.subject}”`), '收到新消息', ...opt(v.customer, `（来自 ${v.customer}）`), '。'] },
  'ticket.new': { title: '新的支持工单', text: (v) => [who(v), '提交了新工单', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, `“${v.subject}”`), '。'] },
  'payment.receipt': { title: '待审核的转账凭证', text: (v) => [who(v), '上传了', ...opt(v.invoice, '发票 ', v.invoice!, ' 的'), '转账凭证', ...opt(v.amount, '（', v.amount!, '）'), '。'] },
  'invoice.drafts': { title: '待审核的运费发票草稿', text: () => ['已为即将到港的集装箱生成运费发票草稿，请审核并批准。'] },
  'invoice.request': { title: '发票待审批', text: (v) => [...(v.invoice ? ['发票 ', v.invoice] : ['一张新发票']), ...opt(v.amount, '（金额 ', v.amount!, '）'), ...opt(v.order, '（订单 ', v.order!, '）'), '正在等待会计或管理层审批。'] },
  'invoice.approved': { title: '发票已批准，可以发送', text: (v) => [...(v.invoice ? ['发票 ', v.invoice] : ['该发票']), ...opt(v.order, '（订单 ', v.order!, '）'), '已获批准。请在其页面发送给客户。'] },
  'quote.accepted': { title: '报价已确认', text: (v) => ['客户已确认', ...opt(v.order, '订单 ', v.order!, ' 的'), '报价。'] },
  'quote.rejected': { title: '报价已拒绝', text: (v) => ['客户拒绝了', ...opt(v.order, '订单 ', v.order!, ' 的'), '报价', ...opt(v.note, `：${v.note}`), '。'] },
  'claim.new': { title: '新的损坏 / 丢失索赔', text: (v) => [who(v), '提交了新的索赔', ...opt(v.claim, ' ', v.claim!), ...opt(v.tracking, '（货物 ', v.tracking!, '）'), ...opt(v.amount, '，金额 ', v.amount!), '。'] },
  'expense.approved': { title: '费用已批准', text: (v) => ['管理层已批准费用', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, '（', v.amount!, '）'), '。', ...opt(v.note, `备注：${v.note}`)] },
  'expense.rejected': { title: '费用被拒绝', text: (v) => ['管理层拒绝了费用', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, '（', v.amount!, '）'), ...(v.note ? [`。原因：${v.note}`] : []), '。您可以修改后重新提交。'] },
  'admin.daily_summary': { title: '每日汇总', text: (v) => (v.lines ?? []).flatMap((l, i) => (i ? ['\n', l] : [l])) },
  'customer.assigned': { title: '分配给您的客户', text: (v) => [!v.count || v.count === 1 ? '有一位客户已分配给您' : `有 ${v.count} 位客户已分配给您`, '。'] },
  'agent.gaps': { title: '智能助手无法回答的问题', text: (v) => [`本周客户提出了 ${v.count ?? 0} 个助手在公司资料中找不到答案的问题。请在客户助手可读的文章中补充答案：`, ...(v.lines ?? []).flatMap((l) => ['\n', `• ${l}`])] },
  'agent.handoff': { title: '客户请求人工客服', text: (v) => [...opt(v.customer, `${v.customer} `), '通过智能助手请求人工客服', ...opt(v.subject, `：“${v.subject}”`), v.result === 'owner' ? '。这是您的客户，已分配给您。' : '。第一个回复的员工将负责。'] },
  'ticket.assigned': { title: '分配给您的对话', text: (v) => ['工单', ...opt(v.ticket, ' ', v.ticket!), ' 已分配给您', ...opt(v.customer, `（${v.customer}）`), '。'] },
  'credit.decided': { title: '赊销审批结果', text: (v) => [v.result === 'approved' ? '管理层已批准' : '管理层已拒绝', ...opt(v.order, '订单 ', v.order!, ' 的'), '赊销', ...opt(v.result === 'approved' && v.count, `（${v.count} 天）`), '。', ...opt(v.note, `备注：${v.note}`)] },
  'store.quote_request': { title: '产品报价申请', text: (v) => [v.customer ? `${v.customer} ` : '有客户', '申请了', v.product ? `“${v.product}”` : '一款商城产品', '的报价', ...opt(v.count, '，数量：', { c: String(v.count) }), '。', ...opt(v.note, `客户备注：${v.note}`)] },
  'ticket.reopened': { title: '工单已重新打开', text: (v) => [who(v), '重新打开了工单', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, `“${v.subject}”`), '。'] },
  'customer.new': { title: '新客户', text: (v) => [v.customer ? `${v.customer} 开通了账户。` : '有新客户开通了账户。'] },
  'order.customer_reply': { title: '客户已回复您的问题', text: (v) => [who(v), '已提交', ...opt(v.order, '订单 ', v.order!, ' '), '所需的信息。订单可以审核了。'] },
  'order.cancelled': { title: '客户取消了订单', text: (v) => [who(v), '取消了订单', ...opt(v.order, ' ', v.order!), '。'] },
  'packing.updated': { title: '新的装箱单', text: (v) => [who(v), '更新了', ...opt(v.order, '订单 ', v.order!, ' 的'), '装箱单。'] },
  'documents.uploaded': { title: '客户上传了新文件', text: (v) => [who(v), '上传了', ...opt(v.order, '订单 ', v.order!, ' 的'), '文件。'] },
  'order.handoff': { title: '订单已移交运营', text: (v) => ['订单', ...opt(v.order, ' ', v.order!), ...opt(v.customer, `（${v.customer}）`), ' 已移交运营团队。', ...opt(v.note, `备注：${v.note}`)] },
  'quote.approval': { title: '报价待您审批', text: (v) => [...opt(v.order, '订单 ', v.order!, ' 的'), '一份含折扣或低价的报价', ...opt(v.amount, '（', v.amount!, '）'), '正在等待管理层审批。'] },
  'quote.decided': { title: '您的报价审批结果', text: (v) => [v.result === 'approved' ? '管理层已批准报价，并已发送给客户' : '管理层拒绝了报价', ...opt(v.order, '，订单 ', v.order!), '。', ...opt(v.note, `备注：${v.note}`)] },
  'credit.requested': { title: '赊销待您审批', text: (v) => ['有一笔赊销申请', ...opt(v.order, '（订单 ', v.order!, '）'), ...opt(v.count, `，期限 ${v.count} 天`), '。', ...opt(v.note, `原因：${v.note}`)] },
  'expense.submitted': { title: '费用待您审批', text: (v) => ['费用', ...opt(v.entry, ' ', v.entry!), ...opt(v.amount, '（', v.amount!, '）'), ' 正在等待管理层审批。'] },
  'payment.received': { title: '付款已确认', text: (v) => ['一笔付款', ...opt(v.customer, `（来自 ${v.customer}）`), ...opt(v.amount, '，金额 ', v.amount!), ...opt(v.invoice, '，发票 ', v.invoice!), '，已确认。'] },
  'payment.rejected': { title: '付款凭证被拒绝', text: (v) => ['付款凭证', ...opt(v.customer, `（来自 ${v.customer}）`), ...opt(v.invoice, '，发票 ', v.invoice!), '，已被拒绝。', ...opt(v.note, `原因：${v.note}`)] },
  'invoice.overdue': { title: '发票已逾期', text: (v) => [...(v.invoice ? ['发票 ', v.invoice] : ['一张发票']), ...opt(v.customer, `（${v.customer}）`), ' 已超过付款期限', ...opt(v.amount, '，余额 ', v.amount!), '。'] },
  'container.late': { title: '集装箱延误', text: (v) => ['集装箱', ...opt(v.container, ' ', v.container!, ' '), '已超过备货截止日期，仍未发出。'] },
  'claim.status': { title: '索赔更新', text: (v) => ['索赔', ...opt(v.claim, ' ', v.claim!), ...opt(v.customer, `（${v.customer}）`), ...(v.claimStatus ? [' 当前状态：', zhClaimStatus[v.claimStatus] ?? v.claimStatus] : [' 已更新']), '。'] },
  'order.status': { title: '订单状态已变更', text: (v) => ['订单', ...opt(v.order, ' ', v.order!), ...opt(v.customer, `（${v.customer}）`), ...(v.status ? [' 当前状态为“', v.status, '”'] : [' 已更新']), '。'] },
  'order.needs_action': { title: '已向客户索取信息', text: (v) => ['订单', ...opt(v.order, ' ', v.order!), ...opt(v.customer, `（${v.customer}）`), ' 正在等待客户提供信息', ...opt(v.note, `：${v.note}`), '。'] },
  'warehouse.waybill': { title: '客户货物的运单和照片', text: (v) => ['运单', ...opt(v.receipt, ' ', v.receipt!), ...opt(v.customer, `（${v.customer}）`), ' 及照片已发送给客户。'] },
  'warehouse.received': { title: '货物已到达仓库', text: (v) => [...opt(v.customer, `${v.customer} 的`), '货物已到达中国仓库', ...opt(v.receipt, '，收货单 ', v.receipt!), ...opt(v.cartons, '，箱数：', v.cartons!), '。'] },
  'shipment.stage': { title: '客户货运更新', text: (v) => ['货物', ...opt(v.tracking, ' ', v.tracking!), ...opt(v.customer, `（${v.customer}）`), ...(v.stage ? [' 当前状态为“', v.stage, '”'] : [' 已更新']), '。'] },
  'purchase.stage': { title: '采购订单更新', text: (v) => ['采购订单', ...opt(v.order, ' ', v.order!), ...opt(v.customer, `（${v.customer}）`), ...(v.result ? [' 当前状态：', zhPurchaseStage[v.result] ?? v.result] : [' 已进入新阶段']), '。'] },
  'acd.approved': { title: 'ACD 证书已批准', text: (v) => [...opt(v.order, '订单 ', v.order!, ' '), ...opt(v.customer, `（${v.customer}）`), ...opt(v.order || v.customer, '的'), 'ACD 证书已获批准。'] },
  'inspection.report': { title: '验货报告已出', text: (v) => [...opt(v.order, '订单 ', v.order!, ' '), ...opt(v.customer, `（${v.customer}）`), ...opt(v.order || v.customer, '的'), '验货报告已出。'] },
  'supplier_payment.recorded': { title: '客户的供应商付款', text: (v) => [v.result === 'failed' ? '向供应商的付款失败' : '已登记一笔向供应商的付款', ...opt(v.amount, '（', v.amount!, '）'), ...opt(v.order, '，订单 ', v.order!), '。'] },
  _: { title: '门户提醒', text: () => ['客户门户中有新内容需要查看。'] },
};

const ar = {
  title: 'الإشعارات',
  sub: 'كل التحديثات على طلباتك وشحناتك وفواتيرك وتذاكر الدعم في مكان واحد.',
  find: 'رقم الطلب، الشحنة أو نص الإشعار', markAll: 'تحديد الكل كمقروء',
  allRead: 'كل الإشعارات مقروءة',
  tabAll: 'الكل',
  tabUnread: 'غير المقروءة',
  empty: 'لا توجد إشعارات',
  emptySub: 'بنبلغك هنا أول ما يصير أي تحديث على طلباتك أو شحناتك.',
  emptyUnread: 'ما عندك إشعارات غير مقروءة',
  unread: 'جديد',
  open: 'فتح',
  newer: 'الأحدث',
  older: 'الأقدم',
  page: 'صفحة {n}',
  // email / WhatsApp
  hello: 'مرحباً {name}،',
  helloNoName: 'مرحباً،',
  openPortal: 'افتح في البوابة',
  footer: 'وصلتك هذه الرسالة لأنك مشترك في تنبيهات بوابة عملاء فليكس. تقدر تغيّر طريقة التنبيهات من صفحة حسابي.',
  staffFooter: 'تنبيه داخلي من بوابة عملاء فليكس.',
  brand: 'فليكس للخدمات اللوجستية',
  events: arEvents,
  staff: arStaff,
};

const en: typeof ar = {
  title: 'Notifications',
  sub: 'Every update on your orders, shipments, invoices and support tickets in one place.',
  find: 'Order, shipment or notification text', markAll: 'Mark all as read',
  allRead: 'Everything is read',
  tabAll: 'All',
  tabUnread: 'Unread',
  empty: 'No notifications yet',
  emptySub: 'We will let you know here as soon as anything changes on your orders or shipments.',
  emptyUnread: 'No unread notifications',
  unread: 'New',
  open: 'Open',
  newer: 'Newer',
  older: 'Older',
  page: 'Page {n}',
  hello: 'Hello {name},',
  helloNoName: 'Hello,',
  openPortal: 'Open in the portal',
  footer: 'You receive this message because you are subscribed to FXL client portal alerts. You can change how we notify you on your account page.',
  staffFooter: 'Internal alert from the FXL client portal.',
  brand: 'FXL Logistics',
  events: enEvents,
  staff: enStaff,
};

const zh: typeof ar = {
  title: '通知',
  sub: '您的订单、货运、发票和支持工单的所有动态，集中在一处。',
  find: '订单号、货运号或通知内容', markAll: '全部标为已读',
  allRead: '所有通知均已读',
  tabAll: '全部',
  tabUnread: '未读',
  empty: '暂无通知',
  emptySub: '您的订单或货运一有变化，我们就会在这里通知您。',
  emptyUnread: '没有未读通知',
  unread: '新',
  open: '打开',
  newer: '较新',
  older: '较早',
  page: '第 {n} 页',
  hello: '{name}，您好：',
  helloNoName: '您好：',
  openPortal: '在门户中打开',
  footer: '您收到此消息是因为您订阅了 FXL 客户门户提醒。您可以在账户页面更改通知方式。',
  staffFooter: '来自 FXL 客户门户的内部提醒。',
  brand: 'FXL Logistics',
  events: zhEvents,
  staff: zhStaff,
};

export const dict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type NotifyDict = typeof ar;
/** Words for the raw codes some events carry, for the owner-edited texts (./custom.ts). */
export const codeLabels = { ar: { claim: arClaimStatus, purchase: arPurchaseStage }, en: { claim: enClaimStatus, purchase: enPurchaseStage }, zh: { claim: zhClaimStatus, purchase: zhPurchaseStage } };
