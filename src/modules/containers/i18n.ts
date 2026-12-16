const ar = {
  nav: 'الحاويات', title: 'الحاويات', newContainer: 'حاوية جديدة', edit: 'تعديل', save: 'حفظ', create: 'إنشاء', cancel: 'إلغاء',
  filters: { all: 'الكل', space: 'فيها مساحة', china: 'في الصين', sea: 'في البحر', arrived: 'وصلت', late: 'متأخرة' } as Record<string, string>,
  status: 'الحالة', search: 'ابحث برقم الحاوية أو الخط أو الرحلة أو الميناء', searchLoad: 'ابحث بالتتبّع أو الطلب أو العميل', empty: 'لا توجد حاويات',
  number: 'رقم الحاوية', carrier: 'الخط الملاحي', type: 'النوع', types: { '20': '20 قدم', '40': '40 قدم', '40HC': '40 قدم HC' } as Record<string, string>,
  route: 'المسار', loadingPort: 'ميناء التحميل', arrivalPort: 'ميناء الوصول', voyage: 'رقم الرحلة', departure: 'المغادرة', eta: 'الوصول المتوقع',
  prepDeadline: 'موعد التجهيز', note: 'ملاحظة', optional: 'اختياري', capacity: 'السعة', shipments: 'الشحنات', createdBy: 'أنشأها', none: '—',
  late: 'متأخرة', info: 'بيانات الحاوية', container: 'الحاوية',
  delete: 'حذف الحاوية', deleteConfirm: 'تأكيد الحذف',
  // linked shipments and loading list
  loadingList: 'قائمة التحميل', customer: 'العميل', tracking: 'رقم التتبّع', cartons: 'الكراتين', weight: 'الوزن', volume: 'الحجم', share: 'النسبة',
  total: 'الإجمالي', fill: 'نسبة الامتلاء', of: 'من', cbm: 'م³', kg: 'كجم', print: 'طباعة', noShipments: 'لا توجد شحنات في الحاوية', remove: 'إزالة',
  addShipment: 'إضافة شحنة', searchShipment: 'رقم التتبّع، الطلب أو العميل', add: 'إضافة', noCandidates: 'لا توجد شحنات بحرية متاحة',
  // status update
  update: 'تحديث الحالة', stage: 'المرحلة', newEta: 'موعد وصول جديد', saveUpdate: 'تحديث وإبلاغ العملاء',
  updated: 'تم التحديث: {s} شحنة، أُبلغ {c} عميل.', history: 'سجل التحديثات', noHistory: 'لا توجد تحديثات', moved: '{s} شحنة · {c} عميل',
  // room left
  left: 'المتبقي', loaded: 'المحمّل', full: 'ممتلئة', over: 'تجاوز السعة', spaceTitle: 'المساحة المتبقية في الحاويات', noSpace: 'لا توجد حاويات فيها مساحة',
  openContainers: 'حاويات لم تغادر', withSpace: 'حاويات فيها مساحة', leftTotal: 'إجمالي المتبقي', unmeasured: '{n} شحنة بدون حجم', noCbm: 'بدون حجم', tooBig: 'أكبر من المتبقي',
  // the container's data file
  dataFile: 'ملف بيانات الحاوية', dataFileSub: 'بيانات الحاوية والمتبقي وقائمة التحميل.', openFile: 'طباعة / PDF', excel: 'Excel', order: 'رقم الطلب', account: 'رمز الحساب', issued: 'تاريخ الإصدار',
  // dashboard card
  lateTitle: 'حاويات متأخرة', noLate: 'لا توجد حاويات متأخرة', viewAll: 'عرض الكل',
  errors: {
    invalid: 'راجع البيانات ثم حاول مرة أخرى.', number: 'اكتب رقم الحاوية بحروف وأرقام إنجليزية.', duplicate: 'رقم الحاوية مسجّل من قبل.',
    date: 'تاريخ غير صحيح.', stage: 'اختر مرحلة مختلفة أو موعد وصول جديد.', notFound: 'الحاوية غير موجودة.', taken: 'الشحنة غير متاحة.',
    departed: 'لا يمكن حذف حاوية غادرت.',
    generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  } as Record<string, string>,
};

const en: typeof ar = {
  nav: 'Containers', title: 'Containers', newContainer: 'New container', edit: 'Edit', save: 'Save', create: 'Create', cancel: 'Cancel',
  filters: { all: 'All', space: 'With space', china: 'In China', sea: 'At sea', arrived: 'Arrived', late: 'Late' },
  status: 'Status', search: 'Search container no., line, voyage or port', searchLoad: 'Search tracking, order or customer', empty: 'No containers',
  number: 'Container no.', carrier: 'Shipping line', type: 'Type', types: { '20': '20 ft', '40': '40 ft', '40HC': '40 ft HC' },
  route: 'Route', loadingPort: 'Loading port', arrivalPort: 'Arrival port', voyage: 'Voyage no.', departure: 'Departure', eta: 'ETA',
  prepDeadline: 'Ready by', note: 'Note', optional: 'optional', capacity: 'Capacity', shipments: 'Shipments', createdBy: 'Created by', none: '—',
  late: 'Late', info: 'Container details', container: 'Container',
  delete: 'Delete container', deleteConfirm: 'Confirm delete',
  loadingList: 'Loading list', customer: 'Customer', tracking: 'Tracking no.', cartons: 'Cartons', weight: 'Weight', volume: 'Volume', share: 'Share',
  total: 'Total', fill: 'Fill', of: 'of', cbm: 'm³', kg: 'kg', print: 'Print', noShipments: 'No shipments in this container', remove: 'Remove',
  addShipment: 'Add shipment', searchShipment: 'Tracking, order or customer', add: 'Add', noCandidates: 'No sea shipments available',
  update: 'Update status', stage: 'Stage', newEta: 'New ETA', saveUpdate: 'Update and notify customers',
  updated: 'Updated: {s} shipments, {c} customers notified.', history: 'Update history', noHistory: 'No updates', moved: '{s} shipments · {c} customers',
  left: 'Left', loaded: 'Loaded', full: 'Full', over: 'Over capacity', spaceTitle: 'Space left in containers', noSpace: 'No containers with space',
  openContainers: 'Not departed', withSpace: 'With space', leftTotal: 'Total left', unmeasured: '{n} shipments without volume', noCbm: 'No volume', tooBig: 'More than the space left',
  dataFile: 'Container data file', dataFileSub: 'Container details, space left and the loading list.', openFile: 'Print / PDF', excel: 'Excel', order: 'Order no.', account: 'Account code', issued: 'Issued on',
  lateTitle: 'Late containers', noLate: 'No late containers', viewAll: 'View all',
  errors: {
    invalid: 'Check the details and try again.', number: 'Enter the container number in English letters and digits.', duplicate: 'This container number already exists.',
    date: 'The date is not valid.', stage: 'Choose a different stage or a new ETA.', notFound: 'Container not found.', taken: 'The shipment is not available.',
    departed: 'A container that has departed cannot be deleted.',
    generic: 'Could not save, please try again.',
  },
};

export const containersDict = (locale: string) => (locale === 'ar' ? ar : en);
export type ContainersDict = typeof ar;
