// Strings of the staff page that edits customer notification texts (templates). Kept apart from ./i18n.ts, which holds the texts themselves.

const ar = {
  title: 'نصوص الإشعارات',
  sub: 'نص كل إشعار يصل للعميل في البوابة وبالبريد، بالعربية والإنجليزية.',
  waNote: 'رسائل واتساب تُرسل بقوالب معتمدة من Meta ولا تتغير من هنا. يتبع هذه النصوص فقط سطر التحديث الحر داخل القالب.',
  other: 'أي تحديث آخر',
  arabic: 'العربية', english: 'الإنجليزية',
  edited: 'معدّل', builtIn: 'النص الأصلي',
  edit: 'تعديل', close: 'إغلاق',
  fTitle: 'العنوان', fBody: 'النص',
  emptyHint: 'الخانة الفارغة تعيد النص الأصلي.',
  vars: 'المتغيرات المتاحة',
  varsHint: 'اكتب المتغير بين قوسين كما هو. المتغير الذي لا قيمة له يُحذف من النص.',
  noVars: 'لا توجد متغيرات لهذا الإشعار.',
  preview: 'معاينة بقيم تجريبية',
  save: 'حفظ', reset: 'استرجاع النص الأصلي',
  saved: 'تم حفظ النص.', resetDone: 'تم استرجاع النص الأصلي.',
  errUnknown: 'متغيرات غير معروفة: {list}',
  errLong: 'النص أطول من المسموح. العنوان {title} حرفاً والنص {body} حرفاً.',
  errEvent: 'إشعار غير معروف.',
  errGeneric: 'تعذّر الحفظ، حاول مرة أخرى.',
  varNames: {
    order: 'رقم الطلب', invoice: 'رقم الفاتورة', tracking: 'رقم التتبّع', ticket: 'رقم التذكرة', amount: 'المبلغ',
    stage: 'مرحلة الشحنة', status: 'حالة الطلب', note: 'ملاحظة الفريق', subject: 'عنوان التذكرة', result: 'النتيجة',
    receipt: 'رقم إيصال المستودع', cartons: 'عدد الكراتين', supplier: 'المورد', claim: 'رقم المطالبة', claimStatus: 'حالة المطالبة',
    customer: 'اسم العميل', entry: 'رقم القيد',
  } as Record<string, string>,
};

const en: typeof ar = {
  title: 'Notification texts',
  sub: 'The text of each notification the customer gets in the portal and by email, in Arabic and English.',
  waNote: 'WhatsApp messages use templates approved by Meta and cannot be changed here. Only the free update line inside a template follows these texts.',
  other: 'Any other update',
  arabic: 'Arabic', english: 'English',
  edited: 'Edited', builtIn: 'Original text',
  edit: 'Edit', close: 'Close',
  fTitle: 'Title', fBody: 'Text',
  emptyHint: 'An empty box brings back the original text.',
  vars: 'Available placeholders',
  varsHint: 'Write a placeholder in braces exactly as shown. A placeholder with no value is left out of the text.',
  noVars: 'This notification has no placeholders.',
  preview: 'Preview with sample values',
  save: 'Save', reset: 'Reset to original',
  saved: 'Text saved.', resetDone: 'Original text restored.',
  errUnknown: 'Unknown placeholders: {list}',
  errLong: 'The text is too long. Title up to {title} characters, text up to {body}.',
  errEvent: 'Unknown notification.',
  errGeneric: 'Could not save, try again.',
  varNames: {
    order: 'Order no.', invoice: 'Invoice no.', tracking: 'Tracking no.', ticket: 'Ticket no.', amount: 'Amount',
    stage: 'Shipment stage', status: 'Order status', note: 'Team note', subject: 'Ticket subject', result: 'Result',
    receipt: 'Warehouse receipt no.', cartons: 'Cartons', supplier: 'Supplier', claim: 'Claim no.', claimStatus: 'Claim status',
    customer: 'Customer name', entry: 'Entry no.',
  },
};

export const templatesDict = (locale: string) => (locale === 'ar' ? ar : en);
export type TemplatesDict = typeof ar;
