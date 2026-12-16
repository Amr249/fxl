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

const zh: typeof en = {
  label: '代购', title: '采购阶段', notStarted: '未开始',
  stages: { at_factory: '在工厂', preparing: '备货中', ready: '已备好', sent_to_warehouse: '已发往仓库', received: '已收货' },
  waiting: '等待付款及会计确认', overridden: '经管理层特批已开始采购',
  startAnyway: '仍然开始', stage: '阶段', note: '备注', optional: '选填', move: '更新阶段',
  items: '产品', factory: '工厂', link: '产品链接', qty: '数量', price: '单价', currency: '币种',
  save: '保存', saved: '已保存', auto: '仓库收货',
  errors: {
    invalid: '请检查信息后重试。', denied: '您无权执行此操作。', notFound: '未找到该记录。',
    gate: '发票付款并经会计确认后才能开始采购。', state: '当前订单状态不允许此操作。', same: '订单已处于该阶段。',
    url: '链接无效。', generic: '保存失败，请重试。',
  },
};

export const purchasingDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type PurchasingDict = typeof ar;
