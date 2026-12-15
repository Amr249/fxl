// Strings for the China warehouse (consolidation): customer page, staff console page, and the receipts on shipping requests.
const ar = {
  searchGoods: 'ابحث برقم الإيصال أو المورّد أو التتبّع',
  label: 'مستودع الصين',
  title: 'مستودع الصين',
  tabs: { goods: 'بضاعتي', address: 'عنوان المستودع', rules: 'تعليمات المورد' },
  toAddress: 'عنوان المستودع',
  sub: 'كل ما وصلنا من مورديك في مستودع فليكس بالصين. اختر الطرود الجاهزة واشحنها معاً في شحنة واحدة لتوفّر في التكلفة.',
  status: { in_stock: 'في المستودع', reserved: 'محجوزة لطلب شحن', shipped: 'تم شحنها' } as Record<string, string>,
  groups: { in_stock: 'جاهزة للشحن', reserved: 'محجوزة لطلبات شحن', shipped: 'تم شحنها' } as Record<string, string>,
  condition: { ok: 'سليمة', damaged: 'بها تلف', short: 'ناقصة العدد' } as Record<string, string>,
  // staff only
  check: {
    title: 'المطابقة والتصاريح', matchLabel: 'مطابقة البضاعة للطلب', permitsLabel: 'التصاريح', note: 'سبب عدم المطابقة (لا يظهر للعميل)',
    match: { match: 'مطابقة', mismatch: 'غير مطابقة' } as Record<string, string>,
    permits: { needed: 'تحتاج تصاريح', none: 'لا تحتاج تصاريح' } as Record<string, string>,
    cbm: { full: 'CBM مكتمل', partial: 'CBM غير مكتمل' } as Record<string, string>,
    cbmOf: '{n} من {t} م³', unset: 'لم تُحدّد', allMatch: 'المطابقة: الكل', allPermits: 'التصاريح: الكل', allCbm: 'CBM: الكل', unsetMatch: 'المطابقة: لم تُحدّد', unsetPermits: 'التصاريح: لم تُحدّد',
  },
  totals: { receipts: 'طرود في المستودع', cartons: 'كراتين', kg: 'الوزن (كجم)', cbm: 'الحجم (م³)' },
  cartonsN: '{n} كرتون',
  receivedAt: 'تاريخ الاستلام',
  supplier: 'المورد',
  tracking: 'رقم شحنة المورد',
  description: 'الوصف',
  order: 'طلب الشحن',
  photos: 'صور البضاعة',
  noPhotos: 'لا توجد صور.',
  notes: 'ملاحظات المستودع',
  select: 'اختيار',
  selected: 'تم اختيار {n} من الطرود',
  selectHint: 'اختر الطرود التي تريد شحنها معاً.',
  shipSelected: 'اشحن المختارة',
  selectAll: 'اختيار الكل',
  // empty state / how it works
  emptyTitle: 'لا توجد بضاعة لك في المستودع بعد',
  emptySub: 'خدمة التجميع: اطلب من مورديك في الصين توصيل البضاعة إلى مستودعنا في فوشان. نستلمها، نفحص عدد الكراتين وحالتها، نصوّرها لك، ثم تشحن كل ما تجمّع في شحنة واحدة.',
  howTitle: 'كيف تُرسل البضاعة إلى مستودعنا',
  how: [
    'أعطِ المورد عنوان الاستلام أدناه.',
    'اطلب منه كتابة رمز حسابك على كل كرتون، حتى نعرف أن البضاعة لك.',
    'نبلغك فور وصول البضاعة مع الصور والوزن والحجم.',
    'اختر الطرود الجاهزة واطلب شحنها معاً.',
  ],
  addressTitle: 'عنوان الاستلام في الصين',
  addressLines: ['FXL / Flex Logistic', '佛山市南海区狮山镇前进西路6号旁', '高德导航：先益仓库', 'Next to No. 6 Qianjin West Road, Shishan Town, Nanhai District, Foshan, China', '联系人 Contact: 肖先生 (Mr. Xiao) +86 136 4083 7393'],
  addressNote: 'تأكّد من الدعم قبل أول إرسال، فقد يختلف عنوان التسليم حسب نوع البضاعة.',
  rulesLabel: 'تعليمات للمورد',
  rulesTitle: 'شروط التغليف والتسليم للمستودع',
  rules: [
    { title: 'تغليف البضاعة', items: [
      'تُكتب عبارة MADE IN CHINA بالإنجليزية بوضوح على كل كرتونة خارجية.',
      'تُلصق علامة الشحن الخاصة بك على كل كرتونة خارجية دون استثناء.',
      'الكراتين الخارجية متينة ونظيفة ومناسبة للنقل الطويل والشحن البحري.',
      'البضاعة القابلة للكسر تُحمى من الصدمات والرطوبة.',
      'تُغلَّف الموديلات والمقاسات المختلفة كلٌّ على حدة مع بيان واضح.',
    ] },
    { title: 'البيانات المطلوبة على كل كرتونة', items: [
      'علامة الشحن الخاصة بالعميل.', 'اسم المنتج.', 'رقم الموديل.', 'الكمية.', 'رقم الكرتونة (مثال: 1/20، 2/20).',
      'الوزن الإجمالي.', 'الوزن الصافي.', 'مقاس الكرتونة (الطول × العرض × الارتفاع بالسنتيمتر).', 'MADE IN CHINA.',
    ] },
    { title: 'ما يُرسل قبل التسليم', items: [
      'قائمة التعبئة.', 'إجمالي عدد الكراتين وكمية كل كرتونة.', 'الوزن الإجمالي والصافي ومقاس كل كرتونة.',
      'الحجم الإجمالي للبضاعة (متر مكعب).', 'الوزن الإجمالي للبضاعة.', 'صور المنتج والتغليف بعد الانتهاء.',
      'تأكيد أن البضاعة جاهزة بالكامل.', 'تاريخ ووقت الوصول المتوقع إلى المستودع.',
    ] },
  ],
  rulesZhTitle: 'النص الصيني لإرساله إلى المورد',
  marking: 'رمزك على الكراتين',
  markingHint: 'رمز حسابك. بدون هذا الرمز قد يتأخر تسجيل البضاعة باسمك.',
  // shipping request
  onRequest: {
    title: 'الطرود المختارة من مستودع الصين',
    sub: 'سنشحن هذه الطرود معاً في هذا الطلب، وتُحجز لك حتى يكتمل أو يُلغى.',
    change: 'تغيير الاختيار',
    total: '{n} طرد · {c} كرتون',
  },
  details: { title: 'طرود مستودع الصين في هذا الطلب' },
  // staff
  staff: {
    title: 'مستودع الصين',
    sub: 'تسجيل البضاعة الواصلة من الموردين لكل عميل، مع الصور، ومتابعة ما شُحن منها.',
    all: 'الكل',
    record: 'تسجيل بضاعة واصلة',
    recordSub: 'اختر العميل أولاً بالبحث برمز الحساب أو الاسم أو الجوال.',
    find: 'ابحث عن العميل',
    findPh: 'رمز الحساب، الاسم، الجوال أو البريد',
    findBtn: 'بحث',
    noCustomers: 'لا يوجد عميل يطابق البحث.',
    pick: 'اختيار',
    change: 'تغيير العميل',
    customer: 'العميل',
    supplierName: 'اسم المورد',
    courierTrackingNo: 'رقم شحنة الشركة الصينية (المورد ← المستودع)',
    description: 'وصف البضاعة',
    cartons: 'عدد الكراتين',
    weightKg: 'الوزن الإجمالي (كجم)',
    cbm: 'الحجم الإجمالي (م³)',
    condition: 'حالة البضاعة عند الاستلام',
    notes: 'ملاحظات (تظهر للعميل)',
    photos: 'صور البضاعة (تظهر للعميل)',
    save: 'حفظ وإبلاغ العميل',
    saved: 'تم تسجيل {no} وإبلاغ العميل.',
    search: 'ابحث بالإيصال أو العميل أو المورّد أو الطلب',
    filter: 'تصفية',
    colReceipt: 'الإيصال',
    colCustomer: 'العميل',
    colGoods: 'البضاعة',
    colSize: 'الكراتين / الوزن / الحجم',
    colStatus: 'الحالة',
    colOrder: 'الطلب',
    empty: 'لا توجد إيصالات استلام',
    emptySub: 'اضغط «تسجيل بضاعة واصلة» لإضافة أول إيصال.',
    markShipped: 'تم الشحن',
    release: 'إرجاع للمستودع',
    cartonsShort: 'كراتين',
    open: 'التفاصيل',
    prepare: 'تجهيز ودمج',
  },
  errors: {
    invalid: 'راجع البيانات المظللة ثم حاول مرة أخرى.',
    customer: 'اختر العميل.',
    order: 'الطلب لا يخص هذا العميل.',
    cartons: 'اكتب عدد الكراتين.',
    number: 'رقم غير صحيح.',
    notFound: 'الإيصال غير موجود.',
    state: 'لا يمكن تنفيذ هذا الإجراء في حالة الإيصال الحالية.',
    generic: 'حدث خطأ، حاول مرة أخرى.',
  } as Record<string, string>,
};

const en: typeof ar = {
  searchGoods: 'Search receipt no., supplier or tracking',
  label: 'China warehouse',
  title: 'China warehouse',
  tabs: { goods: 'My goods', address: 'Warehouse address', rules: 'Supplier instructions' },
  toAddress: 'Warehouse address',
  sub: 'Everything your suppliers delivered to the FXL warehouse in China. Pick the parcels that are ready and ship them together in one shipment to save on cost.',
  status: { in_stock: 'In warehouse', reserved: 'Reserved for a shipping request', shipped: 'Shipped' },
  groups: { in_stock: 'Ready to ship', reserved: 'Reserved for shipping requests', shipped: 'Shipped' },
  condition: { ok: 'Good', damaged: 'Damaged', short: 'Short count' },
  check: {
    title: 'Match and permits', matchLabel: 'Goods match the order', permitsLabel: 'Permits', note: 'What does not match (not shown to the customer)',
    match: { match: 'Matching', mismatch: 'Not matching' },
    permits: { needed: 'Permits needed', none: 'No permits needed' },
    cbm: { full: 'CBM complete', partial: 'CBM incomplete' },
    cbmOf: '{n} of {t} m³', unset: 'Not set', allMatch: 'Match: all', allPermits: 'Permits: all', allCbm: 'CBM: all', unsetMatch: 'Match: not set', unsetPermits: 'Permits: not set',
  },
  totals: { receipts: 'Parcels in warehouse', cartons: 'Cartons', kg: 'Weight (kg)', cbm: 'Volume (CBM)' },
  cartonsN: '{n} cartons',
  receivedAt: 'Received on',
  supplier: 'Supplier',
  tracking: 'Supplier courier no.',
  description: 'Description',
  order: 'Shipping request',
  photos: 'Photos of the goods',
  noPhotos: 'No photos.',
  notes: 'Warehouse notes',
  select: 'Select',
  selected: '{n} parcels selected',
  selectHint: 'Pick the parcels you want to ship together.',
  shipSelected: 'Ship selected',
  selectAll: 'Select all',
  emptyTitle: 'None of your goods are in our warehouse yet',
  emptySub: 'Consolidation: ask your suppliers in China to deliver to our warehouse in Foshan. We receive the goods, check the carton count and condition, photograph them for you, and you ship everything together in one shipment.',
  howTitle: 'How to send goods to our warehouse',
  how: [
    'Give your supplier the receiving address below.',
    'Ask them to write your account code on every carton so we know the goods are yours.',
    'We tell you as soon as the goods arrive, with photos, weight and volume.',
    'Pick the parcels that are ready and ask us to ship them together.',
  ],
  addressTitle: 'Receiving address in China',
  addressLines: ['FXL / Flex Logistic', '佛山市南海区狮山镇前进西路6号旁', '高德导航：先益仓库', 'Next to No. 6 Qianjin West Road, Shishan Town, Nanhai District, Foshan, China', '联系人 Contact: 肖先生 (Mr. Xiao) +86 136 4083 7393'],
  addressNote: 'Check with support before your first delivery; the drop-off address can depend on the type of goods.',
  rulesLabel: 'Instructions for your supplier',
  rulesTitle: 'Packing and delivery requirements',
  rules: [
    { title: 'Packing', items: [
      'Every outer carton is clearly marked MADE IN CHINA in English.',
      'Every outer carton carries your shipping mark, with none left out.',
      'Outer cartons are strong, clean and fit for long-distance and sea transport.',
      'Fragile goods are protected against shock and moisture.',
      'Different models and sizes are packed separately and clearly marked.',
    ] },
    { title: 'On every outer carton', items: [
      'Customer shipping mark.', 'Product name.', 'Model number.', 'Quantity.', 'Carton number (for example 1/20, 2/20).',
      'Gross weight.', 'Net weight.', 'Carton size (length × width × height, in cm).', 'MADE IN CHINA.',
    ] },
    { title: 'To send before delivery', items: [
      'Packing list.', 'Total number of cartons and quantity per carton.', 'Gross weight, net weight and size of each carton.',
      'Total volume of the goods (CBM).', 'Total weight of the goods.', 'Photos of the product and the finished packing.',
      'Confirmation that all goods are ready.', 'Expected date and time of arrival at the warehouse.',
    ] },
  ],
  rulesZhTitle: 'Chinese text to send to your supplier',
  marking: 'Your mark on the cartons',
  markingHint: 'Your account code. Without it, registering the goods under your name may be delayed.',
  onRequest: {
    title: 'Parcels picked from the China warehouse',
    sub: 'We ship these parcels together on this request. They stay reserved for you until it is completed or cancelled.',
    change: 'Change selection',
    total: '{n} parcels · {c} cartons',
  },
  details: { title: 'China warehouse parcels on this request' },
  staff: {
    title: 'China warehouse',
    sub: 'Record goods arriving from suppliers for each customer, with photos, and follow what has shipped.',
    all: 'All',
    record: 'Record goods received',
    recordSub: 'First find the customer by account code, name or phone.',
    find: 'Find the customer',
    findPh: 'Account code, name, phone or email',
    findBtn: 'Search',
    noCustomers: 'No customer matches the search.',
    pick: 'Select',
    change: 'Change customer',
    customer: 'Customer',
    supplierName: 'Supplier name',
    courierTrackingNo: 'Chinese courier tracking no. (supplier to warehouse)',
    description: 'Goods description',
    cartons: 'Cartons',
    weightKg: 'Total weight (kg)',
    cbm: 'Total volume (CBM)',
    condition: 'Condition on arrival',
    notes: 'Notes (shown to the customer)',
    photos: 'Photos (shown to the customer)',
    save: 'Save and notify the customer',
    saved: '{no} recorded and the customer was notified.',
    search: 'Search receipt, customer, supplier or order',
    filter: 'Filter',
    colReceipt: 'Receipt',
    colCustomer: 'Customer',
    colGoods: 'Goods',
    colSize: 'Cartons / weight / volume',
    colStatus: 'Status',
    colOrder: 'Order',
    empty: 'No warehouse receipts',
    emptySub: 'Press “Record goods received” to add the first receipt.',
    markShipped: 'Mark shipped',
    release: 'Back to stock',
    cartonsShort: 'Cartons',
    open: 'Details',
    prepare: 'Prepare and merge',
  },
  errors: {
    invalid: 'Check the highlighted fields and try again.',
    customer: 'Choose the customer.',
    order: 'This order does not belong to the customer.',
    cartons: 'Enter the number of cartons.',
    number: 'Invalid number.',
    notFound: 'Receipt not found.',
    state: 'This action is not possible in the receipt’s current status.',
    generic: 'Something went wrong, try again.',
  },
};

export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type WarehouseDict = typeof ar;

/** The warehouse's own wording, in Chinese, for the customer to forward to a supplier as it is. */
export const SUPPLIER_RULES_ZH = `一、产品包装要求：
1. 每个外箱必须清楚标注英文：MADE IN CHINA（中国制造）。
2. 每个外箱必须粘贴我方客户专属唛头（Shipping Mark），不能遗漏。
3. 外箱必须坚固、干净，适合长途运输和海运。
4. 易碎产品必须做好防震、防潮保护。
5. 不同型号、规格的产品请分开包装，并清楚标记。

二、每个外箱必须标注以下信息：
1. 客户唛头（Customer Shipping Mark）。
2. 产品名称（Product Name）。
3. 产品型号（Model Number）。
4. 产品数量（Quantity）。
5. 箱号（Carton No.，例如：1/20、2/20）。
6. 毛重（Gross Weight）。
7. 净重（Net Weight）。
8. 外箱尺寸（长×宽×高，单位：CM）。
9. MADE IN CHINA。

三、发货前必须提供以下资料：
1. 产品装箱清单（Packing List）。
2. 总箱数及每箱数量。
3. 每箱毛重、净重及尺寸。
4. 货物总体积（CBM）。
5. 货物总重量。
6. 产品及包装完成后的照片。
7. 货物是否全部准备完成。
8. 预计送达仓库的日期和时间。

四、送货地址：
佛山市南海区狮山镇前进西路6号旁
高德导航：先益仓库
联系人：肖先生
联系电话：13640837393`;
