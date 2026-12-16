// Carton labels and the supplier sheet. The printed label and sheet themselves are English + Chinese on purpose:
// the supplier and the warehouse in China read them, not the customer.
const ar = {
  card: 'ملصقات الكراتين', cartons: 'عدد الكراتين', kg: 'الوزن الإجمالي (كجم)', cbm: 'الحجم الإجمالي (م³)',
  print: 'طباعة الملصقات', supplier: 'تعليمات المورد', printBtn: 'طباعة', copy: 'نسخ النص لـ WeChat', copied: 'تم النسخ',
  save: 'حفظ', saved: 'تم حفظ الملصقات.', open: 'فتح الملصقات', invalid: 'اكتب عدد الكراتين (1 إلى 500)، والوزن والحجم أرقام صحيحة.', error: 'تعذّر الحفظ، حاول مرة ثانية.',
  savedBy: 'آخر حفظ: {who} · {at}', byCustomer: 'العميل', byStaff: 'فريق فليكس', none: 'لم تُحفظ بيانات الملصقات بعد. اكتبها مرة واحدة وتظهر للعميل وللموظفين، ويمكن تعديلها في أي وقت.',
};
const en: typeof ar = {
  card: 'Carton labels', cartons: 'Number of cartons', kg: 'Total weight (kg)', cbm: 'Total volume (m³)',
  print: 'Print labels', supplier: 'Supplier instructions', printBtn: 'Print', copy: 'Copy text for WeChat', copied: 'Copied',
  save: 'Save', saved: 'Labels saved.', open: 'Open labels', invalid: 'Enter the cartons (1 to 500); weight and volume must be numbers.', error: 'Could not save, try again.',
  savedBy: 'Last saved: {who} · {at}', byCustomer: 'the customer', byStaff: 'FXL team', none: 'No label details saved yet. Enter them once and both the customer and FXL staff see them; they can be edited any time.',
};
const zh: typeof en = {
  card: '箱唛标签', cartons: '箱数', kg: '总重量 (kg)', cbm: '总体积 (m³)',
  print: '打印标签', supplier: '供应商须知', printBtn: '打印', copy: '复制文本到微信 (WeChat)', copied: '已复制',
  save: '保存', saved: '标签已保存。', open: '打开标签', invalid: '请填写箱数 (1 至 500)，重量和体积须为数字。', error: '无法保存，请重试。',
  savedBy: '最后保存：{who} · {at}', byCustomer: '客户', byStaff: 'FXL 团队', none: '尚未保存标签信息。填写一次，客户和员工都能看到，随时可修改。',
};
export const labelsDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);

/** The receiving warehouse, as the supplier and the driver need it. */
export const WAREHOUSE_ZH = { address: '佛山市南海区狮山镇前进西路6号旁', amap: '高德导航：先益仓库', contact: '肖先生 13640837393' };
