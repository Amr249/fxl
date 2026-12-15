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

export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type DocumentsDict = typeof ar;
