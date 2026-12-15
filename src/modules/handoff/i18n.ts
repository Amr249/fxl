// Strings for handing a serious customer's order over to operations (shipping or purchasing).
export const HANDOFF_DEPTS = ['shipping', 'purchasing'] as const;
export type HandoffDept = (typeof HANDOFF_DEPTS)[number];

const ar = {
  label: 'العمليات', title: 'تحويل للعمليات', dept: 'القسم', depts: { shipping: 'الشحن', purchasing: 'المشتريات' } as Record<string, string>,
  assignee: 'موظف العمليات', anyone: 'أي موظف في القسم', note: 'ملاحظة', optional: 'اختياري',
  send: 'تحويل', update: 'تحديث التحويل', saved: 'تم التحويل.', at: 'تاريخ التحويل', by: 'حوّله',
  inbox: 'طلبات محوّلة لك', inboxEmpty: 'لا توجد طلبات محوّلة',
  errors: {
    invalid: 'راجع البيانات ثم حاول مرة أخرى.', notFound: 'الطلب غير موجود.', state: 'لا يمكن تحويل الطلب في هذه الحالة.',
    assignee: 'اختر موظف عمليات نشطاً.', locked: 'التحويل يعدّله من حوّل الطلب أو الإدارة.', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  } as Record<string, string>,
};

const en: typeof ar = {
  label: 'Operations', title: 'Hand over to operations', dept: 'Department', depts: { shipping: 'Shipping', purchasing: 'Purchasing' },
  assignee: 'Operations employee', anyone: 'Anyone in the department', note: 'Note', optional: 'optional',
  send: 'Hand over', update: 'Update hand-over', saved: 'Handed over.', at: 'Handed over on', by: 'By',
  inbox: 'Orders handed to you', inboxEmpty: 'No orders handed over',
  errors: {
    invalid: 'Check the details and try again.', notFound: 'Order not found.', state: 'This order cannot be handed over in its current status.',
    assignee: 'Choose an active operations employee.', locked: 'Only the employee who handed it over, or management, can change it.', generic: 'Could not save, please try again.',
  },
};

export const handoffDict = (locale: string) => (locale === 'en' ? en : ar);
export type HandoffDict = typeof ar;
