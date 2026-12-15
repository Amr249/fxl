export const PURCHASE_STAGES = ['at_factory', 'preparing', 'ready', 'sent_to_warehouse', 'received'] as const;
export type PurchaseStage = (typeof PURCHASE_STAGES)[number];
export const PRICE_CURRENCIES = ['USD', 'CNY', 'SAR', 'SDG'] as const;
export const isPurchaseStage = (v: unknown): v is PurchaseStage => (PURCHASE_STAGES as readonly unknown[]).includes(v);

const ar = {
  label: 'شراء بالنيابة', title: 'مراحل الشراء', notStarted: 'لم يبدأ',
  stages: { at_factory: 'لدى المصنع', preparing: 'قيد التجهيز', ready: 'جاهز', sent_to_warehouse: 'مرسل للمستودع', received: 'مستلم' } as Record<string, string>,
  waiting: 'بانتظار الدفع وتأكيد المحاسب', overridden: 'بدأ الشراء باستثناء من الإدارة',
  startAnyway: 'ابدأ على أي حال', stage: 'المرحلة', note: 'ملاحظة', optional: 'اختياري', move: 'تحديث المرحلة',
  items: 'المنتجات', factory: 'المصنع', link: 'رابط المنتج', qty: 'الكمية', price: 'سعر الوحدة', currency: 'العملة',
  save: 'حفظ', saved: 'تم الحفظ', auto: 'استلام المستودع',
  errors: {
    invalid: 'راجع البيانات ثم حاول مرة أخرى.', denied: 'لا تملك صلاحية هذا الإجراء.', notFound: 'لم نجد هذا السجل.',
    gate: 'لا يبدأ الشراء قبل دفع الفاتورة وتأكيد المحاسب.', state: 'حالة الطلب لا تسمح بهذا الإجراء.', same: 'الطلب في هذه المرحلة بالفعل.',
    url: 'الرابط غير صحيح.', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  },
};

const en: typeof ar = {
  label: 'Buying on behalf', title: 'Purchase stages', notStarted: 'Not started',
  stages: { at_factory: 'At the factory', preparing: 'Being prepared', ready: 'Ready', sent_to_warehouse: 'Sent to the warehouse', received: 'Received' },
  waiting: 'Waiting for payment and the accountant\'s confirmation', overridden: 'Purchasing started by a management exception',
  startAnyway: 'Start anyway', stage: 'Stage', note: 'Note', optional: 'optional', move: 'Update stage',
  items: 'Products', factory: 'Factory', link: 'Product link', qty: 'Quantity', price: 'Unit price', currency: 'Currency',
  save: 'Save', saved: 'Saved', auto: 'Warehouse receipt',
  errors: {
    invalid: 'Check the details and try again.', denied: 'You are not allowed to do this.', notFound: 'Record not found.',
    gate: 'Purchasing cannot start before the invoice is paid and confirmed by the accountant.', state: 'The order status does not allow this.', same: 'The order is already at this stage.',
    url: 'The link is not valid.', generic: 'Could not save, please try again.',
  },
};

export const purchasingDict = (locale: string) => (locale === 'en' ? en : ar);
export type PurchasingDict = typeof ar;
