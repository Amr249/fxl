// Texts of the store in the customer portal (Arabic and English), and the helpers that pick a product's text in the
// page's language. Pure: no database, safe to import from client components.
import type { StoreSpec, StoreText } from '@/db/schema/store';

const ar = {
  title: 'المنتجات',
  sub: 'تصفّح المعدات والمنتجات التي نوفرها من الصين. اختر المنتج واطلب عرض سعر، وفريقنا يرد عليك بالسعر والتفاصيل.',
  all: 'الكل',
  searchLabel: 'بحث',
  searchPlaceholder: 'ابحث بالاسم أو الماركة أو الموديل',
  search: 'بحث',
  clear: 'مسح البحث',
  open: 'عرض التفاصيل',
  empty: 'لا توجد منتجات حالياً',
  emptySub: 'نجهّز قائمة المنتجات الآن. ارجع قريباً، أو تواصل معنا إذا كنت تبحث عن منتج محدد.',
  noResults: 'لا توجد منتجات مطابقة',
  noResultsSub: 'جرّب كلمة بحث أخرى أو اختر قسماً آخر.',
  showAll: 'عرض كل المنتجات',
  back: 'كل المنتجات',
  brand: 'الماركة',
  model: 'الموديل',
  category: 'القسم',
  features: 'المميزات',
  specs: 'المواصفات',
  spec: 'المواصفة',
  value: 'القيمة',
  catalog: 'كتالوج المورد',
  catalogOpen: 'فتح الكتالوج الكامل',
  image: 'صورة {n}',
  noImage: 'لا توجد صورة',
  quoteTitle: 'اطلب عرض سعر',
  quoteSub: 'لا يوجد سعر ثابت للمنتج. أرسل الكمية المطلوبة وفريقنا يجهّز لك عرض السعر.',
  quantity: 'الكمية',
  note: 'ملاحظات',
  optional: 'اختياري',
  notePlaceholder: 'مثال: ميناء الوصول، المواصفات المطلوبة، موعد الاستلام',
  send: 'إرسال الطلب',
  sent: 'استلمنا طلبك، وسيتواصل معك فريقنا بعرض السعر.',
  openRequest: 'لديك طلب عرض سعر مفتوح على هذا المنتج، وفريقنا يعمل عليه. تقدر ترسل طلباً جديداً بعد الرد عليه.',
  myRequests: 'طلبات عروض الأسعار',
  productRequests: 'طلباتك السابقة على هذا المنتج',
  noRequests: 'لم ترسل طلب عرض سعر على هذا المنتج بعد.',
  product: 'المنتج',
  date: 'التاريخ',
  statusLabel: 'الحالة',
  status: { new: 'جديد', answered: 'تم الرد', closed: 'مغلق' } as Record<string, string>,
  errors: {
    generic: 'تعذّر إرسال الطلب. حاول مرة أخرى.',
    quantity: 'اكتب الكمية رقماً صحيحاً من 1 فأكثر.',
    quantityMax: 'الكمية كبيرة جداً. اكتب رقماً أصغر واذكر التفاصيل في الملاحظات.',
    note: 'الملاحظات طويلة جداً (الحد 1000 حرف).',
    product: 'هذا المنتج غير متاح حالياً.',
    open: 'لديك طلب عرض سعر مفتوح على هذا المنتج.',
    tooMany: 'أرسلت طلبات كثيرة اليوم. حاول غداً أو تواصل مع فريق الدعم.',
  } as Record<string, string>,
};

const en: typeof ar = {
  title: 'Products',
  sub: 'Browse the equipment and products we supply from China. Pick a product and request a quote; our team replies with the price and details.',
  all: 'All',
  searchLabel: 'Search',
  searchPlaceholder: 'Search by name, brand or model',
  search: 'Search',
  clear: 'Clear search',
  open: 'View details',
  empty: 'No products yet',
  emptySub: 'We are preparing the product list. Check back soon, or contact us if you are looking for a specific product.',
  noResults: 'No matching products',
  noResultsSub: 'Try another search word or pick another category.',
  showAll: 'Show all products',
  back: 'All products',
  brand: 'Brand',
  model: 'Model',
  category: 'Category',
  features: 'Features',
  specs: 'Specifications',
  spec: 'Specification',
  value: 'Value',
  catalog: 'Supplier catalogue',
  catalogOpen: 'Open the full catalogue',
  image: 'Image {n}',
  noImage: 'No image',
  quoteTitle: 'Request a quote',
  quoteSub: 'Products have no fixed price. Send the quantity you need and our team will prepare a quote for you.',
  quantity: 'Quantity',
  note: 'Notes',
  optional: 'optional',
  notePlaceholder: 'For example: destination port, required specification, when you need it',
  send: 'Send request',
  sent: 'We received your request. Our team will contact you with a quote.',
  openRequest: 'You already have an open quote request for this product and our team is working on it. You can send a new one once it is answered.',
  myRequests: 'Quote requests',
  productRequests: 'Your earlier requests for this product',
  noRequests: 'You have not requested a quote for this product yet.',
  product: 'Product',
  date: 'Date',
  statusLabel: 'Status',
  status: { new: 'New', answered: 'Answered', closed: 'Closed' },
  errors: {
    generic: 'We could not send the request. Please try again.',
    quantity: 'Enter the quantity as a whole number, 1 or more.',
    quantityMax: 'That quantity is too large. Enter a smaller number and put the details in the notes.',
    note: 'The notes are too long (1000 characters at most).',
    product: 'This product is not available right now.',
    open: 'You already have an open quote request for this product.',
    tooMany: 'You sent many requests today. Try again tomorrow or contact support.',
  },
};

const zh: typeof ar = {
  title: '产品',
  sub: '浏览我们从中国供应的设备和产品。选择产品并申请报价，我们的团队会回复您价格和详细信息。',
  all: '全部',
  searchLabel: '搜索',
  searchPlaceholder: '按名称、品牌或型号搜索',
  search: '搜索',
  clear: '清除搜索',
  open: '查看详情',
  empty: '暂无产品',
  emptySub: '我们正在准备产品列表。请稍后再来查看；如果您在寻找特定产品，也可以联系我们。',
  noResults: '没有匹配的产品',
  noResultsSub: '请尝试其他关键词或选择其他类别。',
  showAll: '显示全部产品',
  back: '全部产品',
  brand: '品牌',
  model: '型号',
  category: '类别',
  features: '产品特点',
  specs: '规格参数',
  spec: '规格',
  value: '数值',
  catalog: '供应商目录',
  catalogOpen: '打开完整目录',
  image: '图片 {n}',
  noImage: '暂无图片',
  quoteTitle: '申请报价',
  quoteSub: '产品没有固定价格。请填写您需要的数量，我们的团队将为您准备报价。',
  quantity: '数量',
  note: '备注',
  optional: '选填',
  notePlaceholder: '例如：目的港、所需规格、需要的时间',
  send: '提交申请',
  sent: '我们已收到您的申请，团队会尽快与您联系并提供报价。',
  openRequest: '您已有该产品的报价申请正在处理中。待我们回复后，您可以再提交新的申请。',
  myRequests: '报价申请',
  productRequests: '您之前对该产品的申请',
  noRequests: '您尚未申请该产品的报价。',
  product: '产品',
  date: '日期',
  statusLabel: '状态',
  status: { new: '新申请', answered: '已回复', closed: '已关闭' },
  errors: {
    generic: '申请提交失败，请重试。',
    quantity: '请输入数量，须为 1 或以上的整数。',
    quantityMax: '数量过大。请输入较小的数字，并在备注中说明详情。',
    note: '备注过长（最多 1000 个字符）。',
    product: '该产品目前不可用。',
    open: '您已有该产品的报价申请正在处理中。',
    tooMany: '您今天提交的申请过多。请明天再试或联系客户支持。',
  },
};

export const storeDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type StoreDict = typeof ar;

const has = (v: string | undefined | null): v is string => typeof v === 'string' && v.trim() !== '';

/** A product / category text in the page's language; Arabic when that language is missing. */
export function storeText(t: StoreText | null | undefined, locale: string): string {
  if (!t) return '';
  return (locale === 'zh' && has(t.zh) ? t.zh : locale !== 'ar' && has(t.en) ? t.en : t.ar) ?? '';
}

/** Features or specification lines in the page's language; the Arabic list when the other one is empty. */
export function storeList<T extends string | StoreSpec>(l: { ar: T[]; en?: T[] } | null | undefined, locale: string): T[] {
  if (!l) return [];
  return (locale !== 'ar' && l.en?.length ? l.en : l.ar) ?? [];
}

/** Specification lines grouped by `group`, in the order the groups first appear ("" = lines without a group). */
export function groupSpecs(specs: StoreSpec[]): { group: string; rows: StoreSpec[] }[] {
  const out: { group: string; rows: StoreSpec[] }[] = [];
  for (const s of specs) {
    const g = s.group?.trim() ?? '';
    let b = out.find((x) => x.group === g);
    if (!b) out.push((b = { group: g, rows: [] }));
    b.rows.push(s);
  }
  return out;
}
