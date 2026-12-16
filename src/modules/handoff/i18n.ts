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

const zh: typeof en = {
  label: '运营', title: '移交运营部', dept: '部门', depts: { shipping: '运输部', purchasing: '采购部' },
  assignee: '运营人员', anyone: '部门内任意人员', note: '备注', optional: '选填',
  send: '移交', update: '更新移交', saved: '已移交。', at: '移交日期', by: '移交人',
  inbox: '移交给您的订单', inboxEmpty: '暂无移交的订单',
  errors: {
    invalid: '请检查信息后重试。', notFound: '未找到该订单。', state: '该订单当前状态下无法移交。',
    assignee: '请选择一名在职的运营人员。', locked: '仅移交该订单的员工或管理层可以修改。', generic: '保存失败，请重试。',
  },
};

export const handoffDict = (locale: string) => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
export type HandoffDict = typeof ar;
