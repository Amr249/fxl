// Carton labels and the supplier sheet. The printed label and sheet themselves are English + Chinese on purpose:
// the supplier and the warehouse in China read them, not the customer.
const ar = {
  card: 'ملصقات الكراتين', cartons: 'عدد الكراتين', kg: 'الوزن الإجمالي (كجم)', cbm: 'الحجم الإجمالي (م³)',
  print: 'طباعة الملصقات', supplier: 'تعليمات المورد', printBtn: 'طباعة', copy: 'نسخ النص لـ WeChat', copied: 'تم النسخ',
};
const en: typeof ar = {
  card: 'Carton labels', cartons: 'Number of cartons', kg: 'Total weight (kg)', cbm: 'Total volume (m³)',
  print: 'Print labels', supplier: 'Supplier instructions', printBtn: 'Print', copy: 'Copy text for WeChat', copied: 'Copied',
};
const zh: typeof en = {
  card: '箱唛标签', cartons: '箱数', kg: '总重量 (kg)', cbm: '总体积 (m³)',
  print: '打印标签', supplier: '供应商须知', printBtn: '打印', copy: '复制文本到微信 (WeChat)', copied: '已复制',
};
export const labelsDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);

/** The receiving warehouse, as the supplier and the driver need it. */
export const WAREHOUSE_ZH = { address: '佛山市南海区狮山镇前进西路6号旁', amap: '高德导航：先益仓库', contact: '肖先生 13640837393' };
