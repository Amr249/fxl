// Texts of the owner's (admin) pages. One key per feature: add yours next to `overview`.
const ar = {
  searchPh: { neglect: 'ابحث بالعميل أو الموظف أو المهمة', dist: 'ابحث بالاسم أو رمز الحساب أو الجوال' },
  overview: {
    customers: 'العملاء', orders: 'الطلبات', containers: 'الحاويات', finance: 'المالية هذا الشهر (دولار)',
    newToday: 'عملاء جدد اليوم', newWeek: 'جدد هذا الأسبوع', newMonth: 'جدد هذا الشهر', unassigned: 'عملاء غير مسندين',
    aiHigh: 'تقييم الذكاء 70+', newest: 'أحدث العملاء', noCustomers: 'لا يوجد عملاء بعد',
    ordersToday: 'طلبات اليوم', ordersMonth: 'طلبات هذا الشهر', completedMonth: 'مكتملة هذا الشهر', openNow: 'مفتوحة الآن',
    lateOrders: 'طلبات متأخرة', lateOrdersSub: 'بلا تغيير في الحالة منذ 7 أيام أو أكثر',
    etaPassed: 'تجاوزت موعد الوصول المتوقع', lateContainersSub: 'تجاوزت موعد التجهيز ولم تغادر',
    today: 'اليوم', unpaid: 'فواتير غير مدفوعة', overdue: 'متأخر', invoices: 'فاتورة',
    viewAll: 'عرض الكل', report: 'التقرير الشهري', debts: 'الديون',
  },
  neglect: {
    nav: 'الإهمال', title: 'كشف الإهمال',
    sub: 'عملاء بلا متابعة منذ {days} يوماً، والمتابعات والمهام المتأخرة لكل موظف.',
    noFollowUp: 'عملاء بلا متابعة', noFollowUpSub: 'لهم مسؤول، بلا موعد متابعة قادم، وبلا تواصل منذ {days} يوماً',
    unassigned: 'عملاء بلا مسؤول', unassignedSub: 'مسجّلون منذ أكثر من {days} يوم',
    overdueFollowUps: 'متابعات متأخرة', overdueTasks: 'مهام متأخرة', overdueTasksSub: 'غير مهام المتابعة',
    weakEmployees: 'موظفون متابعتهم ضعيفة',
    employees: 'المتابعة لكل موظف', weakRule: 'ضعيفة: أقل من {pct}% من العملاء تم التواصل معهم خلال {days} يوماً، أو {n} متابعات متأخرة فأكثر.',
    employee: 'الموظف', owned: 'عملاؤه', contacted: 'تواصل خلال {days} يوماً', pct: 'النسبة', oldest: 'أقدم عميل بلا تواصل',
    weak: 'ضعيفة', ok: 'جيدة', customer: 'العميل', owner: 'المسؤول', lastContact: 'آخر تواصل', followUp: 'موعد المتابعة', task: 'المهمة', due: 'الاستحقاق',
    days: '{n} يوم', none: 'لا يوجد', showing: 'أول {n} من {total}',
    emptyEmployees: 'لا يوجد موظفو مبيعات', emptyCustomers: 'لا يوجد عملاء مهملون', emptyFollowUps: 'لا توجد متابعات متأخرة', emptyTasks: 'لا توجد مهام متأخرة',
  },
  digest: {
    send: 'أرسل ملخص اليوم لي الآن', sending: 'جارٍ الإرسال',
    sent: 'أُرسل الملخص، يصلك خلال دقيقة.', noContact: 'أضف بريداً أو رقم جوال لحسابك أولاً.', failed: 'تعذّر إرسال الملخص، حاول مرة أخرى.',
    // the message itself (always Arabic, like every staff email)
    day: 'ملخص يوم {day}',
    overdueTasks: 'مهام متأخرة: {n}', taskLine: '- {title} ({assignee}، {due})',
    noFollowUp: 'عملاء بلا متابعة منذ {days} يوماً: {n}', unassigned: 'عملاء بلا مسؤول: {n}',
    orders: 'طلبات جديدة: أمس {yesterday}، اليوم حتى الآن {today}',
    sales: 'مبيعات أمس: {amount} ({n} فاتورة)', salesUnconverted: 'فواتير أمس بعملات بلا سعر صرف: {list}',
    newCustomers: 'عملاء جدد أمس: {n}', lateContainers: 'حاويات متأخرة: {n}',
    approvals: 'موافقات معلّقة: {n} (عروض أسعار {quotes}، مصروفات {expenses})',
  },
};

const en: typeof ar = {
  searchPh: { neglect: 'Search customer, employee or task', dist: 'Search name, account code or phone' },
  overview: {
    customers: 'Customers', orders: 'Orders', containers: 'Containers', finance: 'Finance this month (USD)',
    newToday: 'New customers today', newWeek: 'New this week', newMonth: 'New this month', unassigned: 'Unassigned customers',
    aiHigh: 'AI score 70+', newest: 'Newest customers', noCustomers: 'No customers yet',
    ordersToday: "Today's orders", ordersMonth: 'Orders this month', completedMonth: 'Completed this month', openNow: 'Open now',
    lateOrders: 'Late orders', lateOrdersSub: 'No status change for 7 days or more',
    etaPassed: 'past the expected arrival', lateContainersSub: 'Past the preparation deadline, not departed',
    today: 'Today', unpaid: 'Unpaid invoices', overdue: 'Overdue', invoices: 'invoices',
    viewAll: 'View all', report: 'Monthly report', debts: 'Debts',
  },
  neglect: {
    nav: 'Neglect', title: 'Neglect detection',
    sub: 'Customers with no follow-up for {days} days, and overdue follow-ups and tasks per employee.',
    noFollowUp: 'Customers without follow-up', noFollowUpSub: 'Have an owner, no coming follow-up date, no contact for {days} days',
    unassigned: 'Customers without an owner', unassignedSub: 'Registered more than {days} days ago',
    overdueFollowUps: 'Overdue follow-ups', overdueTasks: 'Overdue tasks', overdueTasksSub: 'Other than follow-up tasks',
    weakEmployees: 'Employees with weak follow-up',
    employees: 'Follow-up per employee', weakRule: 'Weak: fewer than {pct}% of customers contacted in {days} days, or {n} or more overdue follow-ups.',
    employee: 'Employee', owned: 'Customers', contacted: 'Contacted in {days} days', pct: 'Share', oldest: 'Longest without contact',
    weak: 'Weak', ok: 'Good', customer: 'Customer', owner: 'Owner', lastContact: 'Last contact', followUp: 'Follow-up date', task: 'Task', due: 'Due',
    days: '{n} days', none: 'None', showing: 'First {n} of {total}',
    emptyEmployees: 'No sales employees', emptyCustomers: 'No neglected customers', emptyFollowUps: 'No overdue follow-ups', emptyTasks: 'No overdue tasks',
  },
  digest: {
    send: "Send today's summary to me now", sending: 'Sending',
    sent: 'Summary sent. It reaches you within a minute.', noContact: 'Add an email or a mobile number to your account first.', failed: 'Could not send the summary, try again.',
    day: 'Summary for {day}',
    overdueTasks: 'Overdue tasks: {n}', taskLine: '- {title} ({assignee}, {due})',
    noFollowUp: 'Customers without follow-up for {days} days: {n}', unassigned: 'Customers without an owner: {n}',
    orders: 'New orders: yesterday {yesterday}, today so far {today}',
    sales: "Yesterday's sales: {amount} ({n} invoices)", salesUnconverted: "Yesterday's invoices in currencies with no rate: {list}",
    newCustomers: 'New customers yesterday: {n}', lateContainers: 'Late containers: {n}',
    approvals: 'Pending approvals: {n} (quotes {quotes}, expenses {expenses})',
  },
};

export const adminDict = (locale: string) => (locale === 'ar' ? ar : en);
export type AdminDict = typeof ar;
