export const STAGES = ['new', 'replied', 'quote_sent', 'follow_up', 'confirmed', 'not_serious'] as const;
export type Stage = (typeof STAGES)[number];
export const SOURCES = ['portal', 'whatsapp', 'website', 'social', 'referral', 'other'] as const;
export const SERIOUSNESS = ['serious', 'not_serious'] as const;

const ar = {
  stage: 'المرحلة', allStages: 'كل المراحل',
  stages: { new: 'جديد', replied: 'تم الرد', quote_sent: 'أُرسل عرض سعر', follow_up: 'متابعة', confirmed: 'طلب مؤكد', not_serious: 'غير جاد' } as Record<string, string>,
  source: 'المصدر',
  sources: { portal: 'البوابة', whatsapp: 'واتساب', website: 'الموقع', social: 'وسائل التواصل', referral: 'توصية', other: 'أخرى' } as Record<string, string>,
  seriousness: 'الجدية', notRated: 'غير مصنّف',
  serious: { serious: 'جاد', not_serious: 'غير جاد' } as Record<string, string>,
  owner: 'الموظف المسؤول', allOwners: 'كل الموظفين', unassigned: 'غير مسند',
  followUp: 'المتابعة القادمة', noFollowUp: 'لا يوجد', overdue: 'متأخرة', today: 'اليوم',
  view: 'العرض', views: { all: 'كل العملاء', due: 'متابعات مستحقة', quotes: 'عروض بلا تأكيد', unassigned: 'غير مسندين' } as Record<string, string>,
  search: 'بحث', clear: 'مسح الفلاتر',
  file: 'ملف العميل', note: 'ملاحظة', notePh: 'ماذا حدث مع العميل؟', notes: 'سجل المتابعات', noNotes: 'لا توجد ملاحظات',
  save: 'حفظ', saved: 'تم الحفظ.', error: 'تعذّر الحفظ، حاول مرة أخرى.',
  done: 'تمت المتابعة', dueFollowUps: 'متابعات مستحقة', noDue: 'لا توجد متابعات مستحقة', viewAll: 'عرض الكل',
  stagesNav: 'مراحل العملاء', nameAr: 'الاسم بالعربية', nameEn: 'الاسم بالإنجليزية',
  quotes: 'عروض الأسعار', noQuotes: 'لا توجد عروض أسعار', shipments: 'الشحنات', noShipments: 'لا توجد شحنات',
  col: { order: 'الطلب', version: 'النسخة', total: 'الإجمالي', validUntil: 'صالح حتى', status: 'الحالة', tracking: 'رقم التتبع', container: 'رقم الحاوية' },
  quoteStatus: { sent: 'مرسل', accepted: 'مقبول', rejected: 'مرفوض', expired: 'منتهي' } as Record<string, string>,
  approval: { pending: 'بانتظار الموافقة', approved: 'خصم معتمد', rejected: 'خصم مرفوض' } as Record<string, string>,
  // customer distribution (management)
  dist: {
    title: 'توزيع العملاء', sub: 'إسناد العملاء الجدد للموظفين ونقل العملاء بين الموظفين.',
    load: 'حِمل الموظفين', employee: 'الموظف', owned: 'العملاء', newMonth: 'جدد هذا الشهر',
    customer: 'العميل', country: 'الدولة', created: 'تاريخ التسجيل', ai: 'تقييم AI', score: 'قيّم الآن',
    to: 'إلى الموظف', choose: '-- اختر --', selectAll: 'تحديد الكل',
    assignSelected: 'إسناد المحدد ({n})', moveSelected: 'نقل المحدد ({n})', moveAll: 'نقل كل عملاء {name} ({n})',
    confirmAssign: 'سيتم إسناد {n} عميل إلى {to}.', confirmMove: 'سيتم نقل {n} عميل من {from} إلى {to}.',
    confirm: 'تأكيد', cancel: 'إلغاء', done: 'تم إسناد {n} عميل.',
    pick: 'اختر العملاء والموظف.', none: 'لا يوجد عملاء للإسناد.', empty: 'لا يوجد عملاء هنا', first: 'يعرض أول {n} من {total}.',
  },
};

const en: typeof ar = {
  stage: 'Stage', allStages: 'All stages',
  stages: { new: 'New', replied: 'Replied', quote_sent: 'Quote sent', follow_up: 'Follow-up', confirmed: 'Order confirmed', not_serious: 'Not serious' },
  source: 'Source',
  sources: { portal: 'Portal', whatsapp: 'WhatsApp', website: 'Website', social: 'Social media', referral: 'Referral', other: 'Other' },
  seriousness: 'Seriousness', notRated: 'Not rated',
  serious: { serious: 'Serious', not_serious: 'Not serious' },
  owner: 'Owner', allOwners: 'All staff', unassigned: 'Unassigned',
  followUp: 'Next follow-up', noFollowUp: 'None', overdue: 'Overdue', today: 'Today',
  view: 'View', views: { all: 'All customers', due: 'Follow-ups due', quotes: 'Quotes not confirmed', unassigned: 'Unassigned' },
  search: 'Search', clear: 'Clear filters',
  file: 'Customer file', note: 'Note', notePh: 'What happened with the customer?', notes: 'Follow-up log', noNotes: 'No notes',
  save: 'Save', saved: 'Saved.', error: 'Could not save, please try again.',
  done: 'Followed up', dueFollowUps: 'Follow-ups due', noDue: 'No follow-ups due', viewAll: 'View all',
  stagesNav: 'Customer stages', nameAr: 'Arabic name', nameEn: 'English name',
  quotes: 'Quotes', noQuotes: 'No quotes', shipments: 'Shipments', noShipments: 'No shipments',
  col: { order: 'Order', version: 'Version', total: 'Total', validUntil: 'Valid until', status: 'Status', tracking: 'Tracking no.', container: 'Container no.' },
  quoteStatus: { sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected', expired: 'Expired' },
  approval: { pending: 'Awaiting approval', approved: 'Discount approved', rejected: 'Discount rejected' },
  dist: {
    title: 'Customer distribution', sub: 'Assign new customers to employees and move customers between employees.',
    load: 'Employee load', employee: 'Employee', owned: 'Customers', newMonth: 'New this month',
    customer: 'Customer', country: 'Country', created: 'Registered', ai: 'AI score', score: 'Score now',
    to: 'To employee', choose: '-- Choose --', selectAll: 'Select all',
    assignSelected: 'Assign selected ({n})', moveSelected: 'Move selected ({n})', moveAll: 'Move all customers of {name} ({n})',
    confirmAssign: '{n} customers will be assigned to {to}.', confirmMove: '{n} customers will move from {from} to {to}.',
    confirm: 'Confirm', cancel: 'Cancel', done: '{n} customers assigned.',
    pick: 'Choose customers and an employee.', none: 'No customers to assign.', empty: 'No customers here', first: 'Showing the first {n} of {total}.',
  },
};

export const crmDict = (locale: string) => (locale === 'en' ? en : ar);
export type CrmDict = typeof ar;
