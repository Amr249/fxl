const ar = {
  title: 'المستندات',
  label: 'ملفاتك',
  sub: 'كل مستندات طلباتك في مكان واحد: قوائم التعبئة، فواتير الموردين، بوالص الشحن، الشهادات، الإيصالات وفواتير فليكس.',
  kinds: {
    all: 'الكل', packing: 'قوائم التعبئة', supplier_invoice: 'فواتير البضاعة', bl: 'بوالص الشحن', certificate: 'الشهادات',
    receipt: 'الإيصالات', invoice: 'فواتير فليكس', other: 'مستندات أخرى',
  } as Record<string, string>,
  kindOne: {
    packing: 'قائمة تعبئة', purchase_invoice: 'فاتورة شراء', origin: 'شهادة منشأ', supplier_invoice: 'فاتورة تجارية', supplier_qr: 'رمز دفع المورد', bl: 'بوليصة شحن', certificate: 'شهادة', receipt: 'إيصال', invoice: 'فاتورة فليكس', other: 'مستند',
  } as Record<string, string>,
  allOrders: '— كل الطلبات —', noOrder: 'بدون طلب', search: 'ابحث باسم الملف أو رقم الطلب', filter: 'بحث', clear: 'مسح',
  order: 'الطلب', date: 'التاريخ', size: 'الحجم', download: 'تحميل', open: 'فتح', byFxl: 'من فليكس',
  empty: 'لا توجد مستندات', emptySub: 'ارفع مستنداتك هنا أو من صفحة الطلب، وبتظهر هنا تلقائياً.', emptyFilter: 'لا توجد مستندات تطابق البحث.',
  upload: 'رفع مستندات', uploadTitle: 'رفع مستندات جديدة', uploadSub: 'اختر نوع المستند واربطه بطلب إذا كان يخصّ شحنة معيّنة.',
  kind: 'نوع المستند', linkOrder: 'ربط بطلب', files: 'الملفات', save: 'حفظ المستندات', close: 'إغلاق',
  saved: 'تم حفظ المستندات.', internalOnly: 'داخلي: لا يظهر للعميل',
  errors: { files: 'ارفع ملفاً واحداً على الأقل.', order: 'الطلب غير موجود.', generic: 'حدث خطأ، حاول مرة أخرى.' } as Record<string, string>,
  shown: '{n} مستند',
  optional: 'اختياري',
};

const en: typeof ar = {
  title: 'Documents',
  label: 'Your files',
  sub: 'Every document of your orders in one place: packing lists, supplier invoices, bills of lading, certificates, receipts and FXL invoices.',
  kinds: {
    all: 'All', packing: 'Packing lists', supplier_invoice: 'Goods invoices', bl: 'Bills of lading', certificate: 'Certificates',
    receipt: 'Receipts', invoice: 'FXL invoices', other: 'Other',
  },
  kindOne: {
    packing: 'Packing list', purchase_invoice: 'Purchase invoice', origin: 'Certificate of origin', supplier_invoice: 'Commercial invoice', supplier_qr: 'Supplier payment code', bl: 'Bill of lading', certificate: 'Certificate', receipt: 'Receipt', invoice: 'FXL invoice', other: 'Document',
  },
  allOrders: '— All orders —', noOrder: 'No order', search: 'Search by file name or order number', filter: 'Search', clear: 'Clear',
  order: 'Order', date: 'Date', size: 'Size', download: 'Download', open: 'Open', byFxl: 'From FXL',
  empty: 'No documents yet', emptySub: 'Upload documents here or on an order page and they show up here.', emptyFilter: 'No documents match your search.',
  upload: 'Upload documents', uploadTitle: 'Upload new documents', uploadSub: 'Choose the document type and link it to an order if it belongs to a shipment.',
  kind: 'Document type', linkOrder: 'Link to order', files: 'Files', save: 'Save documents', close: 'Close',
  saved: 'Documents saved.', internalOnly: 'Internal: hidden from the customer',
  errors: { files: 'Upload at least one file.', order: 'Order not found.', generic: 'Something went wrong, try again.' },
  shown: '{n} documents',
  optional: 'optional',
};

const zh: typeof en = {
  title: '文件',
  label: '您的文件',
  sub: '您所有订单的文件集中在一处：装箱单、供应商发票、提单、证书、收据和 FXL 发票。',
  kinds: {
    all: '全部', packing: '装箱单', supplier_invoice: '货物发票', bl: '提单', certificate: '证书',
    receipt: '收据', invoice: 'FXL 发票', other: '其他',
  },
  kindOne: {
    packing: '装箱单', purchase_invoice: '采购发票', origin: '原产地证书', supplier_invoice: '商业发票', supplier_qr: '供应商收款码', bl: '提单', certificate: '证书', receipt: '收据', invoice: 'FXL 发票', other: '文件',
  },
  allOrders: '— 全部订单 —', noOrder: '无订单', search: '按文件名或订单号搜索', filter: '搜索', clear: '清除',
  order: '订单', date: '日期', size: '大小', download: '下载', open: '打开', byFxl: '来自 FXL',
  empty: '暂无文件', emptySub: '在此处或订单页面上传文件，文件会自动显示在这里。', emptyFilter: '没有符合搜索条件的文件。',
  upload: '上传文件', uploadTitle: '上传新文件', uploadSub: '请选择文件类型；如属于某批货物，请关联到对应订单。',
  kind: '文件类型', linkOrder: '关联订单', files: '文件', save: '保存文件', close: '关闭',
  saved: '文件已保存。', internalOnly: '内部：客户不可见',
  errors: { files: '请至少上传一个文件。', order: '未找到该订单。', generic: '出现错误，请重试。' },
  shown: '{n} 个文件',
  optional: '选填',
};

export const dict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type DocumentsDict = typeof ar;
