// Labels of the bulk bar and quick actions that several staff lists share (staff system: ar / en).
const ar = {
  show: 'إظهار', hide: 'إخفاء', del: 'حذف', confirmDelete: 'حذف المحدد؟ لا يمكن التراجع.',
  stage: 'تغيير المرحلة', pickStage: 'اختر المرحلة', assign: 'تعيين لموظف', pickOwner: 'اختر الموظف',
  enable: 'تفعيل', disable: 'إيقاف', status: 'الحالة', pickStatus: 'اختر الحالة', close: 'إغلاق',
  done: 'تم: {n}', some: 'تم: {n}. لم يتم: {m}.', none: 'لم يتم تنفيذ الإجراء على أي صف.',
  role: 'تغيير الدور', pickRole: 'اختر الدور', assignMe: 'تعيين لي', approve: 'اعتماد', reject: 'رفض', active: 'نشط', inactive: 'موقوف',
};
const en: typeof ar = {
  show: 'Show', hide: 'Hide', del: 'Delete', confirmDelete: 'Delete the selected rows? This cannot be undone.',
  stage: 'Change stage', pickStage: 'Choose a stage', assign: 'Assign to', pickOwner: 'Choose an employee',
  enable: 'Enable', disable: 'Disable', status: 'Status', pickStatus: 'Choose a status', close: 'Close',
  done: 'Done: {n}', some: 'Done: {n}. Not done: {m}.', none: 'Nothing was done on the selected rows.',
  role: 'Change role', pickRole: 'Choose a role', assignMe: 'Assign to me', approve: 'Approve', reject: 'Reject', active: 'Active', inactive: 'Disabled',
};
export const bulkText = (locale: string) => (locale === 'ar' ? ar : en);
