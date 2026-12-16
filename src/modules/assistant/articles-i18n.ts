// Texts of the "company information" pages: the articles the staff assistant answers from.
const ar = {
  title: 'معلومات الشركة للمساعد', tab: 'معلومات الشركة', add: 'إضافة مقال', newOne: 'مقال جديد', save: 'حفظ', saved: 'تم الحفظ.', remove: 'حذف المقال', removeConfirm: 'حذف هذا المقال نهائياً؟',
  name: 'العنوان', body: 'النص', active: 'يستخدمه المساعد', customers: 'يجاوب منه مساعد العملاء أيضاً (معلومة عامة يصح أن يعرفها العميل)', forCustomers: 'للعملاء', on: 'مفعّل', off: 'متوقف', updated: 'آخر تعديل', by: 'بواسطة', system: 'النظام', find: 'ابحث في العنوان أو النص', empty: 'لا توجد مقالات بعد',
  errors: { title: 'اكتب العنوان.', body: 'اكتب النص.', long: 'النص أطول من الحد ({n} حرف). قسّمه إلى مقالين.', notFound: 'المقال غير موجود.', generic: 'تعذّر الحفظ. حاول مرة أخرى.' },
};
const en: typeof ar = {
  title: 'Company information for the assistant', tab: 'Company information', add: 'Add article', newOne: 'New article', save: 'Save', saved: 'Saved.', remove: 'Delete article', removeConfirm: 'Delete this article for good?',
  name: 'Title', body: 'Text', active: 'Used by the assistant', customers: 'The customer assistant answers from it too (public information a customer may know)', forCustomers: 'Customers', on: 'On', off: 'Off', updated: 'Last change', by: 'By', system: 'System', find: 'Search the title or the text', empty: 'No articles yet',
  errors: { title: 'Enter the title.', body: 'Enter the text.', long: 'The text is over the limit ({n} characters). Split it into two articles.', notFound: 'Article not found.', generic: 'Could not save. Please try again.' },
};
export const articlesDict = (locale: string) => (locale === 'ar' ? ar : en);
export type ArticlesDict = typeof ar;
export const ARTICLE_MAX = 6000;
