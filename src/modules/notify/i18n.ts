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

const arEvents: Record<string, Sentence> = {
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

export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type NotifyDict = typeof ar;
/** Words for the raw codes some events carry, for the owner-edited texts (./custom.ts). */
export const codeLabels = { ar: { claim: arClaimStatus, purchase: arPurchaseStage }, en: { claim: enClaimStatus, purchase: enPurchaseStage } };
