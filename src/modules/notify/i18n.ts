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
  receipt?: Part; cartons?: Part; supplier?: string; // warehouse.received
  claim?: Part; claimStatus?: string; // claim.status / claim.new (claimStatus = raw code)
};

type Sentence = { title: string; text: (v: EventVars) => Parts };

const opt = (cond: unknown, ...p: Parts): Parts => (cond ? p : []);

const arClaimStatus: Record<string, string> = { submitted: 'بانتظار المراجعة', under_review: 'قيد المراجعة', approved: 'معتمدة', rejected: 'مرفوضة', paid: 'تم صرف التعويض' };
const enClaimStatus: Record<string, string> = { submitted: 'waiting for review', under_review: 'under review', approved: 'approved', rejected: 'rejected', paid: 'compensation paid' };
const claimPaid = (v: EventVars) => v.claimStatus === 'approved' || v.claimStatus === 'paid';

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
  'shipment.stage': { title: 'تحديث على شحنتك', text: (v) => ['شحنتك', ...opt(v.tracking ?? v.order, ' ', (v.tracking ?? v.order)!), v.stage ? ` الآن: ${v.stage}.` : ' انتقلت لمرحلة جديدة.'] },
  'ticket.reply': { title: 'رد جديد على تذكرتك', text: (v) => ['ردّ فريق فليكس على تذكرتك', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), '.'] },
  'warehouse.received': { title: 'وصلت بضاعتك إلى مستودعنا في الصين', text: (v) => ['استلمنا ', ...(v.cartons ? [v.cartons, ' كرتون'] : ['بضاعتك']), ...opt(v.supplier, ` من ${v.supplier}`), ' في مستودعنا بالصين', ...opt(v.receipt, ' (', v.receipt!, ')'), '. تقدر تشوف الصور وتطلب الشحن من البوابة.'] },
  'inspection.report': { title: 'تقرير الفحص جاهز', text: (v) => ['صدر تقرير فحص البضاعة', ...opt(v.order, ' لطلبك ', v.order!), v.result === 'pass' ? '، والنتيجة: مطابقة.' : v.result === 'fail' ? '، والنتيجة: غير مطابقة.' : v.result === 'partial' ? '، والنتيجة: مطابقة جزئياً.' : '.', ' افتح الطلب لمشاهدة التفاصيل والصور.'] },
  'supplier_payment.recorded': { title: 'تحديث على الدفع للمورد', text: (v) => v.result === 'failed'
    ? ['تعذّر تحويل الدفعة للمورد', ...opt(v.amount, ' بمبلغ ', v.amount!), ...opt(v.order, ' في طلبك ', v.order!), '. فريقنا يتابع الموضوع وبيتواصل معك.']
    : ['حوّلنا للمورد', ...opt(v.amount, ' مبلغ ', v.amount!), ...opt(v.order, ' عن طلبك ', v.order!), '. تجد الإيصال في صفحة الطلب.'] },
  'claim.status': { title: 'تحديث على مطالبتك', text: (v) => ['مطالبتك', ...opt(v.claim, ' ', v.claim!), ...(v.claimStatus ? [' الآن: ', arClaimStatus[v.claimStatus] ?? v.claimStatus] : [' تم تحديثها']), ...opt(v.amount && claimPaid(v), ' بمبلغ ', v.amount!), '.', ...opt(v.note, ' ', v.note!)] },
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
  'shipment.stage': { title: 'Shipment update', text: (v) => ['Your shipment', ...opt(v.tracking ?? v.order, ' ', (v.tracking ?? v.order)!), v.stage ? ` is now: ${v.stage}.` : ' moved to a new stage.'] },
  'ticket.reply': { title: 'New reply on your ticket', text: (v) => ['FXL replied to your ticket', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), '.'] },
  'warehouse.received': { title: 'Your goods reached our China warehouse', text: (v) => ['We received ', ...(v.cartons ? [v.cartons, ' cartons'] : ['your goods']), ...opt(v.supplier, ` from ${v.supplier}`), ' at our China warehouse', ...opt(v.receipt, ' (', v.receipt!, ')'), '. See the photos and request shipping in the portal.'] },
  'inspection.report': { title: 'Inspection report ready', text: (v) => ['The inspection report', ...opt(v.order, ' for order ', v.order!), ' is ready', v.result === 'pass' ? ': passed.' : v.result === 'fail' ? ': failed.' : v.result === 'partial' ? ': partially passed.' : '.', ' Open the order to see the details and photos.'] },
  'supplier_payment.recorded': { title: 'Supplier payment update', text: (v) => v.result === 'failed'
    ? ['The payment to your supplier', ...opt(v.amount, ' of ', v.amount!), ...opt(v.order, ' (order ', v.order!, ')'), ' could not be completed. Our team is on it and will contact you.']
    : ['We paid your supplier', ...opt(v.amount, ' ', v.amount!), ...opt(v.order, ' for order ', v.order!), '. The receipt is on the order page.'] },
  'claim.status': { title: 'Claim update', text: (v) => ['Your claim', ...opt(v.claim, ' ', v.claim!), ...(v.claimStatus ? [' is now ', enClaimStatus[v.claimStatus] ?? v.claimStatus] : [' was updated']), ...opt(v.amount && claimPaid(v), ' for ', v.amount!), '.', ...opt(v.note, ' ', v.note!)] },
  _: { title: 'New update', text: () => ['You have a new update in your FXL portal account.'] },
};

// Staff alerts (email to STAFF_NOTIFY_EMAIL, optional WhatsApp)
const arStaff: Record<string, Sentence> = {
  'order.submitted': { title: 'طلب جديد بانتظار التسعير', text: (v) => ['وصل طلب جديد', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` من ${v.customer}`), '، بانتظار التسعير.'] },
  'ticket.message': { title: 'رسالة دعم جديدة', text: (v) => ['رسالة جديدة', ...opt(v.ticket, ' على التذكرة ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), ...opt(v.customer, ` من ${v.customer}`), '.'] },
  'ticket.new': { title: 'تذكرة دعم جديدة', text: (v) => ['فتح العميل', ...opt(v.customer, ` ${v.customer}`), ' تذكرة جديدة', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` «${v.subject}»`), '.'] },
  'payment.receipt': { title: 'إيصال تحويل بانتظار المراجعة', text: (v) => ['رفع العميل', ...opt(v.customer, ` ${v.customer}`), ' إيصال تحويل', ...opt(v.invoice, ' للفاتورة ', v.invoice!), ...opt(v.amount, ' بمبلغ ', v.amount!), '.'] },
  'quote.accepted': { title: 'العميل اعتمد عرض السعر', text: (v) => ['اعتمد العميل عرض السعر', ...opt(v.order, ' للطلب ', v.order!), '.'] },
  'quote.rejected': { title: 'العميل رفض عرض السعر', text: (v) => ['رفض العميل عرض السعر', ...opt(v.order, ' للطلب ', v.order!), ...opt(v.note, `: ${v.note}`), '.'] },
  'claim.new': { title: 'مطالبة تلف أو فقدان جديدة', text: (v) => ['فتح العميل', ...opt(v.customer, ` ${v.customer}`), ' مطالبة جديدة', ...opt(v.claim, ' ', v.claim!), ...opt(v.tracking, ' على الشحنة ', v.tracking!), ...opt(v.amount, ' بمبلغ ', v.amount!), '.'] },
  _: { title: 'تنبيه من البوابة', text: () => ['حدث جديد في بوابة العملاء يحتاج متابعة.'] },
};
const enStaff: Record<string, Sentence> = {
  'order.submitted': { title: 'New order awaiting pricing', text: (v) => ['New order', ...opt(v.order, ' ', v.order!), ...opt(v.customer, ` from ${v.customer}`), ' is waiting for a quote.'] },
  'ticket.message': { title: 'New support message', text: (v) => ['New message', ...opt(v.ticket, ' on ticket ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), ...opt(v.customer, ` from ${v.customer}`), '.'] },
  'ticket.new': { title: 'New support ticket', text: (v) => [...opt(v.customer, `${v.customer} `), 'opened a new ticket', ...opt(v.ticket, ' ', v.ticket!), ...opt(v.subject, ` “${v.subject}”`), '.'] },
  'payment.receipt': { title: 'Transfer receipt to review', text: (v) => ['A transfer receipt was uploaded', ...opt(v.invoice, ' for invoice ', v.invoice!), ...opt(v.amount, ' (', v.amount!, ')'), ...opt(v.customer, ` by ${v.customer}`), '.'] },
  'quote.accepted': { title: 'Quote accepted', text: (v) => ['The customer accepted the quote', ...opt(v.order, ' for order ', v.order!), '.'] },
  'quote.rejected': { title: 'Quote declined', text: (v) => ['The customer declined the quote', ...opt(v.order, ' for order ', v.order!), ...opt(v.note, `: ${v.note}`), '.'] },
  'claim.new': { title: 'New damage / loss claim', text: (v) => [...opt(v.customer, `${v.customer} `), 'opened a new claim', ...opt(v.claim, ' ', v.claim!), ...opt(v.tracking, ' on shipment ', v.tracking!), ...opt(v.amount, ' (', v.amount!, ')'), '.'] },
  _: { title: 'Portal alert', text: () => ['Something new in the client portal needs a look.'] },
};

const ar = {
  title: 'الإشعارات',
  sub: 'كل التحديثات على طلباتك وشحناتك وفواتيرك وتذاكر الدعم في مكان واحد.',
  markAll: 'تحديد الكل كمقروء',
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
  markAll: 'Mark all as read',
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
