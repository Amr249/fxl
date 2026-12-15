export const ACD_BY = ['customer', 'fxl'] as const;
export type AcdBy = (typeof ACD_BY)[number];
export const ACD_STATUSES = ['pending', 'documents', 'submitted', 'approved', 'rejected'] as const;
export type AcdStatus = (typeof ACD_STATUSES)[number];
/** An order going to Sudan where nobody answered who obtains the certificate yet (no certificate row). List only. */
export const ACD_UNDECIDED = 'undecided';
/** List filter: "open" is the undecided orders and everything not yet approved or rejected. */
export const ACD_FILTERS = ['open', ACD_UNDECIDED, ...ACD_STATUSES, 'all'] as const;
export type AcdFilter = (typeof ACD_FILTERS)[number];
export const ACD_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;

const ar = {
  search: 'ابحث برقم الطلب أو العميل أو رقم الشهادة',
  nav: 'شهادات ACD', title: 'شهادات ACD', label: 'السودان', card: 'شهادة ACD',
  question: 'من يستخرج شهادة ACD؟',
  by: { customer: 'العميل', fxl: 'فليكس' } as Record<string, string>,
  byCustomer: { customer: 'أنا', fxl: 'فليكس' } as Record<string, string>,
  byLabel: 'من يستخرجها', notSet: 'لم يحدَّد بعد',
  status: 'الحالة',
  statuses: { undecided: 'لم يُحدَّد', pending: 'بانتظار البدء', documents: 'تجهيز المستندات', submitted: 'مقدَّمة', approved: 'معتمدة', rejected: 'مرفوضة' } as Record<string, string>,
  filters: { open: 'المفتوحة', all: 'الكل' } as Record<string, string>,
  add: 'شهادة جديدة', pickOrder: 'اختر طلباً إلى السودان', noOrders: 'لا توجد طلبات إلى السودان بانتظار الاختيار.', pick: 'اختيار', changeOrder: 'تغيير الطلب',
  next: { decide: 'حدّد من يستخرجها', take: 'استلام الشهادة', update: 'تحديث الحالة', view: 'عرض' },
  order: 'الطلب', customer: 'العميل', assignee: 'المسؤول', nobody: 'غير محدد', updated: 'آخر تحديث',
  certificateNo: 'رقم الشهادة', goodsValue: 'قيمة البضاعة', freightValue: 'قيمة الشحن', currency: 'العملة', note: 'ملاحظة داخلية', optional: 'اختياري',
  moveTo: 'نقل إلى', confirm: 'أؤكد صحة القيم المصرَّح بها قبل التقديم',
  certificateFiles: 'الشهادة', supportFiles: 'مستندات مساندة', noFiles: 'لا توجد ملفات', addFiles: 'إرفاق', remove: 'حذف', uploadCertificate: 'ارفع الشهادة',
  save: 'حفظ', saved: 'تم الحفظ', update: 'تحديث الحالة',
  locked: 'مقفلة بعد الاعتماد', unlock: 'فك القفل', approvedAt: 'تاريخ الاعتماد',
  download: 'تحميل الشهادة', empty: 'لا توجد شهادات',
  task: 'شهادة ACD للطلب {order}',
  errors: {
    invalid: 'راجع البيانات ثم حاول مرة أخرى.', denied: 'لا تملك صلاحية هذا الإجراء.', notFound: 'لم نجد هذا السجل.',
    locked: 'الشهادة مقفلة بعد الاعتماد.', move: 'لا يمكن النقل إلى هذه الحالة.', docs: 'أرفق مستندات الشهادة على الطلب أولاً: فاتورة الشراء، الفاتورة التجارية، شهادة المنشأ، قائمة التعبئة وبوليصة الشحن.', values: 'أدخل قيمة البضاعة وقيمة الشحن أولاً.',
    confirm: 'أكّد صحة القيم قبل التقديم.', certificateNo: 'أدخل رقم الشهادة قبل الاعتماد.', started: 'بدأ العمل على الشهادة، تواصل مع فليكس لتغيير الاختيار.',
    files: 'ارفع ملفاً واحداً على الأقل.', assignee: 'اختر موظف عمليات نشطاً.', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  },
};

const en: typeof ar = {
  search: 'Search order no., customer or certificate no.',
  nav: 'ACD certificates', title: 'ACD certificates', label: 'Sudan', card: 'ACD certificate',
  question: 'Who obtains the ACD certificate?',
  by: { customer: 'Customer', fxl: 'FXL' },
  byCustomer: { customer: 'Me', fxl: 'FXL' },
  byLabel: 'Obtained by', notSet: 'Not set yet',
  status: 'Status',
  statuses: { undecided: 'Not decided', pending: 'Not started', documents: 'Preparing documents', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected' },
  filters: { open: 'Open', all: 'All' },
  add: 'New certificate', pickOrder: 'Choose an order going to Sudan', noOrders: 'No Sudan orders are waiting for a choice.', pick: 'Choose', changeOrder: 'Change order',
  next: { decide: 'Choose who gets it', take: 'Take it', update: 'Update status', view: 'View' },
  order: 'Order', customer: 'Customer', assignee: 'Assignee', nobody: 'Unassigned', updated: 'Updated',
  certificateNo: 'Certificate number', goodsValue: 'Goods value', freightValue: 'Freight value', currency: 'Currency', note: 'Internal note', optional: 'optional',
  moveTo: 'Move to', confirm: 'I confirm the declared values are correct before submission',
  certificateFiles: 'Certificate', supportFiles: 'Supporting documents', noFiles: 'No files', addFiles: 'Attach', remove: 'Remove', uploadCertificate: 'Upload the certificate',
  save: 'Save', saved: 'Saved', update: 'Update status',
  locked: 'Locked after approval', unlock: 'Unlock', approvedAt: 'Approved on',
  download: 'Download certificate', empty: 'No certificates',
  task: 'ACD certificate for order {order}',
  errors: {
    invalid: 'Check the details and try again.', denied: 'You are not allowed to do this.', notFound: 'Record not found.',
    locked: 'The certificate is locked after approval.', move: 'This status change is not allowed.', docs: 'Attach the certificate documents to the order first: purchase invoice, commercial invoice, certificate of origin, packing list and bill of lading.', values: 'Enter the goods value and the freight value first.',
    confirm: 'Confirm the values before submission.', certificateNo: 'Enter the certificate number before approval.', started: 'Work on the certificate has started. Contact FXL to change this.',
    files: 'Upload at least one file.', assignee: 'Choose an active operations employee.', generic: 'Could not save, please try again.',
  },
};

export const acdDict = (locale: string) => (locale === 'en' ? en : ar);
export type AcdDict = typeof ar;
