export const TASK_STATUSES = ['todo', 'in_progress', 'waiting', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export const TASK_REPEATS = ['none', 'daily', 'weekly', 'monthly'] as const;
export type TaskRepeat = (typeof TASK_REPEATS)[number];
export const PROJECT_STATUSES = ['active', 'on_hold', 'done', 'archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const TASK_VIEWS = ['my', 'board', 'list', 'calendar', 'projects', 'team', 'reports', 'labels'] as const;
export type TaskView = (typeof TASK_VIEWS)[number];
export const TASK_SORTS = ['due', 'priority', 'created', 'updated', 'status'] as const;
export type TaskSort = (typeof TASK_SORTS)[number];
export const TASK_REPORTS = ['working', 'late', 'projects', 'completed', 'waiting'] as const;
export type TaskReport = (typeof TASK_REPORTS)[number];

const ar = {
  nav: 'المهام', title: 'المهام والمشاريع', newTask: 'مهمة جديدة', editTask: 'تعديل المهمة',
  views: { my: 'مهامي', board: 'اللوحة', list: 'القائمة', calendar: 'التقويم', projects: 'المشاريع', team: 'الفريق', reports: 'التقارير', labels: 'التصنيفات' } as Record<string, string>,
  viewsNav: 'عروض المهام',
  status: 'الحالة', statuses: { todo: 'للتنفيذ', in_progress: 'قيد التنفيذ', waiting: 'بانتظار', done: 'منجزة' } as Record<string, string>,
  priority: 'الأولوية', priorities: { low: 'منخفضة', normal: 'عادية', high: 'عالية', urgent: 'عاجلة' } as Record<string, string>,
  repeat: 'التكرار', repeats: { none: 'بدون تكرار', daily: 'يومياً', weekly: 'أسبوعياً', monthly: 'شهرياً' } as Record<string, string>,
  repeatHint: 'عند إنجاز المهمة تُفتح المهمة التالية تلقائياً.',
  task: 'المهمة', customer: 'العميل', order: 'الطلب', shipment: 'الشحنة', project: 'المشروع', assignee: 'المسؤول', creator: 'أنشأها', system: 'النظام',
  due: 'الاستحقاق', start: 'البداية', note: 'الوصف', optional: 'اختياري', labels: 'التصنيفات', links: 'الروابط', details: 'التفاصيل',
  overdue: 'متأخرة', today: 'اليوم', done: 'تم', reopen: 'إعادة فتح', edit: 'تعديل', delete: 'حذف', open: 'مهام مفتوحة', view: 'فتح',
  save: 'حفظ', create: 'إنشاء', add: 'إضافة', cancel: 'إلغاء', empty: 'لا توجد مهام', none: 'بدون', all: 'الكل', me: 'أنا', everyone: 'الجميع',
  followUp: 'متابعة العميل {name}',
  containerPrep: 'تجهيز الحاوية {no}',
  acd: 'شهادة ACD للطلب {order}',
  warehouseIncomplete: 'بضاعة ناقصة للطلب {order}',
  warehouseWaybill: 'أنشئ البوليصة وارفع صور البضاعة: {no}', openReceipt: 'البوليصة والصور',
  systemTask: 'مهمة يديرها النظام: لا تُعدَّل يدوياً.',
  myDue: 'مهامي المستحقة', noDue: 'لا توجد مهام مستحقة', lateAll: 'مهام متأخرة', noLate: 'لا توجد مهام متأخرة', viewAll: 'عرض الكل',
  // my tasks
  my: { today: 'اليوم', overdue: 'متأخرة', upcoming: 'قادمة', done: 'منجزة مؤخراً', mine: 'المسندة إليّ', created: 'أنشأتها', scope: 'المهام', more: 'عرض الكل في القائمة' },
  // assignment
  assignTo: 'إسناد إلى', assignMe: 'لي', assignSome: 'موظفون محددون', assignAll: 'كل الموظفين', assignHint: 'كل موظف يحصل على نسخته الخاصة من المهمة ليغلقها.',
  batch: 'مهمة جماعية', batchOf: 'نسخ هذه المهمة ({done} من {n} منجزة)',
  orderNo: 'رقم الطلب', trackingNo: 'رقم تتبع الشحنة', linkHint: 'اكتب الرقم كما يظهر في النظام.',
  // board
  board: { moveTo: 'نقل إلى', statusOf: 'حالة المهمة: {title}', dropHint: 'اسحب البطاقة إلى عمود آخر أو غيّر الحالة من القائمة أسفل البطاقة.', more: '+{n} أخرى في القائمة', count: '{n} مهمة' },
  // filters
  filters: { person: 'الموظف', project: 'المشروع', status: 'الحالة', priority: 'الأولوية', label: 'التصنيف', from: 'من تاريخ', to: 'إلى تاريخ', search: 'بحث', searchPh: 'عنوان المهمة أو العميل', sort: 'الترتيب', clear: 'مسح', open: 'المفتوحة', late: 'المتأخرة', noProject: 'بدون مشروع' },
  sorts: { due: 'الاستحقاق', priority: 'الأولوية', created: 'الأحدث إنشاءً', updated: 'آخر تحديث', status: 'الحالة' } as Record<string, string>,
  // calendar
  cal: { prev: 'الشهر السابق', next: 'الشهر التالي', thisMonth: 'هذا الشهر', more: '+{n}', days: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'], tasksOn: 'مهام يوم {day}' },
  // task page
  checklist: 'قائمة التحقق', checklistAdd: 'بند جديد', checklistEmpty: 'لا توجد بنود', progress: '{done} من {n}', removeItem: 'حذف البند',
  comments: 'التعليقات', commentPh: 'اكتب تعليقاً…', commentSend: 'إرسال', commentsEmpty: 'لا توجد تعليقات', deleteComment: 'حذف التعليق',
  attachments: 'المرفقات', attachAdd: 'إرفاق ملف', attachHint: 'صور، PDF أو مستندات Office — حتى 10 ميجابايت، و10 ملفات للمهمة', attachEmpty: 'لا توجد مرفقات', attachRemove: 'حذف المرفق', uploading: 'جارٍ الرفع…', download: 'تحميل',
  activity: 'سجل النشاط', activityEmpty: 'لا يوجد نشاط',
  act: {
    created: 'أنشأ المهمة', status: 'غيّر الحالة من «{from}» إلى «{to}»', assignee: 'غيّر المسؤول من {from} إلى {to}', due: 'غيّر الاستحقاق من {from} إلى {to}',
    start: 'غيّر البداية من {from} إلى {to}', priority: 'غيّر الأولوية من «{from}» إلى «{to}»', edited: 'عدّل بيانات المهمة',
    checkAdd: 'أضاف بنداً: {title}', checkDone: 'أنجز بنداً: {title}', checkUndone: 'أعاد فتح بند: {title}', checkRemove: 'حذف بنداً: {title}',
    comment: 'أضاف تعليقاً', commentDelete: 'حذف تعليقاً', attachAdd: 'أرفق ملفاً: {name}', attachRemove: 'حذف مرفقاً: {name}', repeat: 'فُتحت المهمة التالية تلقائياً (تكرار)', repeatFrom: 'أُنشئت من مهمة متكررة',
  } as Record<string, string>,
  // projects
  proj: {
    title: 'المشاريع', new: 'مشروع جديد', created: 'أُضيف المشروع.', edit: 'تعديل المشروع', name: 'اسم المشروع', description: 'الوصف', owner: 'مالك المشروع', members: 'الأعضاء', start: 'البداية', end: 'النهاية',
    status: 'الحالة', statuses: { active: 'نشط', on_hold: 'متوقف مؤقتاً', done: 'منتهٍ', archived: 'مؤرشف' } as Record<string, string>,
    progress: 'التقدم', tasks: 'المهام', empty: 'لا توجد مشاريع', archive: 'أرشفة', showArchived: 'عرض المؤرشفة', hideArchived: 'إخفاء المؤرشفة', newTask: 'مهمة في المشروع',
    membersHint: 'الأعضاء يرون المشروع ومهامه وينشئون مهاماً لأنفسهم داخله.', tasksDone: '{done} من {n} مهمة منجزة', board: 'لوحة المشروع', list: 'كل مهام المشروع في القائمة', noTasks: 'لا توجد مهام في هذا المشروع',
  },
  // labels
  find: { tasks: 'ابحث بعنوان المهمة أو العميل', projects: 'ابحث باسم المشروع أو صاحبه', labels: 'ابحث باسم التصنيف', team: 'ابحث باسم الموظف', bell: 'ابحث برقم الطلب أو العميل أو نوع التنبيه' },
  lab: { title: 'التصنيفات', name: 'الاسم', color: 'اللون', add: 'إضافة تصنيف', empty: 'لا توجد تصنيفات', used: '{n} مهمة' },
  // team
  team: { title: 'حِمل العمل', employee: 'الموظف', open: 'مفتوحة', inProgress: 'قيد التنفيذ', overdue: 'متأخرة', doneWeek: 'منجزة هذا الأسبوع', total: 'الإجمالي', empty: 'لا يوجد موظفون' },
  // reports
  rep: {
    title: 'تقارير المهام', tabs: { working: 'من يعمل على ماذا', late: 'المهام المتأخرة', projects: 'تقرير المشاريع', completed: 'المنجزة في فترة', waiting: 'المهام المنتظرة' } as Record<string, string>,
    csv: 'تصدير CSV', period: 'الفترة', days7: 'آخر 7 أيام', days30: 'آخر 30 يوماً', custom: 'فترة محددة', employee: 'الموظف', project: 'المشروع', daysLate: 'أيام التأخير', byEmployee: 'حسب الموظف', byProject: 'حسب المشروع',
    lateCount: 'متأخرة', maxLate: 'أقصى تأخير (يوم)', completed: 'منجزة', onTime: 'في موعدها', lateDone: 'بعد موعدها', waitingDays: 'أيام بلا نشاط', lastActivity: 'آخر نشاط', members: 'الأعضاء', total: 'الإجمالي',
    empty: 'لا توجد بيانات لهذا التقرير', noProject: 'بدون مشروع', count: 'العدد', doneOn: 'تاريخ الإنجاز', limited: 'يعرض أول {n} صف؛ التصدير يشمل الكل.', dateHint: 'الفترة تُطبَّق على تاريخ الاستحقاق، وفي تقرير المنجزة على تاريخ الإنجاز.',
  },
  // notifications (staff bell)
  bell: {
    title: 'الإشعارات', open: 'الإشعارات ({n} غير مقروء)', empty: 'لا توجد إشعارات', markAll: 'تعليم الكل كمقروء', unread: 'جديد',
    assigned: 'مهمة جديدة أُسندت إليك', assignedBy: 'أسندها {by}', comment: 'تعليق جديد على مهمة', commentBy: 'علّق {by}', dueTomorrow: 'مهمة تستحق غداً', overdue: 'مهمة أصبحت متأخرة', taskGone: 'مهمة محذوفة',
  },
  ok: { saved: 'تم الحفظ.', created: 'تم إنشاء المهمة.', createdMany: 'تم إنشاء {n} مهمة.', deleted: 'تم الحذف.', status: 'تم تحديث الحالة.', nextOpened: 'تم الإنجاز وفُتحت المهمة التالية.', uploaded: 'تم رفع الملف.', comment: 'تمت إضافة التعليق.' },
  errors: {
    invalid: 'راجع البيانات ثم حاول مرة أخرى.', title: 'اكتب عنوان المهمة.', past: 'اختر تاريخاً من اليوم فصاعداً.', dates: 'تاريخ البداية يجب ألا يتجاوز الاستحقاق.',
    assignee: 'اختر موظفاً نشطاً يحق لك إسناد المهام إليه.', denied: 'لا تملك صلاحية هذا الإجراء.', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
    order: 'رقم الطلب غير موجود.', shipment: 'رقم التتبع غير موجود.', project: 'المشروع غير متاح لك.', name: 'اكتب الاسم.', color: 'اختر لوناً صحيحاً.',
    size: 'الملف أكبر من 10 ميجابايت.', type: 'نوع الملف غير مدعوم.', tooMany: 'بلغت المهمة الحد الأقصى: 10 مرفقات.', auth: 'انتهت الجلسة، سجّل الدخول من جديد.', comment: 'اكتب التعليق.', notFound: 'غير موجود.',
  },
};

const en: typeof ar = {
  nav: 'Tasks', title: 'Tasks & projects', newTask: 'New task', editTask: 'Edit task',
  views: { my: 'My tasks', board: 'Board', list: 'List', calendar: 'Calendar', projects: 'Projects', team: 'Team', reports: 'Reports', labels: 'Labels' },
  viewsNav: 'Task views',
  status: 'Status', statuses: { todo: 'To do', in_progress: 'In progress', waiting: 'Waiting', done: 'Done' },
  priority: 'Priority', priorities: { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' },
  repeat: 'Repeat', repeats: { none: 'No repeat', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' },
  repeatHint: 'When the task is marked done, the next one opens automatically.',
  task: 'Task', customer: 'Customer', order: 'Order', shipment: 'Shipment', project: 'Project', assignee: 'Assignee', creator: 'Created by', system: 'System',
  due: 'Due', start: 'Start', note: 'Description', optional: 'optional', labels: 'Labels', links: 'Links', details: 'Details',
  overdue: 'Overdue', today: 'Today', done: 'Done', reopen: 'Reopen', edit: 'Edit', delete: 'Delete', open: 'Open tasks', view: 'Open',
  save: 'Save', create: 'Create', add: 'Add', cancel: 'Cancel', empty: 'No tasks', none: 'None', all: 'All', me: 'Me', everyone: 'Everyone',
  followUp: 'Follow up with {name}',
  containerPrep: 'Prepare container {no}',
  acd: 'ACD certificate for order {order}',
  warehouseIncomplete: 'Incomplete goods for order {order}',
  warehouseWaybill: 'Create the waybill and upload the photos: {no}', openReceipt: 'Waybill and photos',
  systemTask: 'This task is kept by the system and is not edited by hand.',
  myDue: 'My tasks due', noDue: 'No tasks due', lateAll: 'Overdue tasks', noLate: 'No overdue tasks', viewAll: 'View all',
  my: { today: 'Today', overdue: 'Overdue', upcoming: 'Upcoming', done: 'Recently done', mine: 'Assigned to me', created: 'Created by me', scope: 'Tasks', more: 'See all in the list' },
  assignTo: 'Assign to', assignMe: 'Me', assignSome: 'Chosen employees', assignAll: 'All staff', assignHint: 'Each employee gets their own copy of the task to close.',
  batch: 'Group task', batchOf: 'Copies of this task ({done} of {n} done)',
  orderNo: 'Order number', trackingNo: 'Shipment tracking number', linkHint: 'Type the number as it appears in the system.',
  board: { moveTo: 'Move to', statusOf: 'Status of task: {title}', dropHint: 'Drag a card to another column, or change the status from the menu under the card.', more: '+{n} more in the list', count: '{n} tasks' },
  filters: { person: 'Employee', project: 'Project', status: 'Status', priority: 'Priority', label: 'Label', from: 'From', to: 'To', search: 'Search', searchPh: 'Task title or customer', sort: 'Sort', clear: 'Clear', open: 'Open', late: 'Overdue', noProject: 'No project' },
  sorts: { due: 'Due date', priority: 'Priority', created: 'Newest', updated: 'Last updated', status: 'Status' },
  cal: { prev: 'Previous month', next: 'Next month', thisMonth: 'This month', more: '+{n}', days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], tasksOn: 'Tasks on {day}' },
  checklist: 'Checklist', checklistAdd: 'New item', checklistEmpty: 'No items', progress: '{done} of {n}', removeItem: 'Remove item',
  comments: 'Comments', commentPh: 'Write a comment…', commentSend: 'Send', commentsEmpty: 'No comments', deleteComment: 'Delete comment',
  attachments: 'Attachments', attachAdd: 'Attach a file', attachHint: 'Images, PDF or Office documents — up to 10 MB, 10 files per task', attachEmpty: 'No attachments', attachRemove: 'Remove attachment', uploading: 'Uploading…', download: 'Download',
  activity: 'Activity', activityEmpty: 'No activity',
  act: {
    created: 'created the task', status: 'changed the status from "{from}" to "{to}"', assignee: 'changed the assignee from {from} to {to}', due: 'changed the due date from {from} to {to}',
    start: 'changed the start date from {from} to {to}', priority: 'changed the priority from "{from}" to "{to}"', edited: 'edited the task',
    checkAdd: 'added an item: {title}', checkDone: 'completed an item: {title}', checkUndone: 'reopened an item: {title}', checkRemove: 'removed an item: {title}',
    comment: 'added a comment', commentDelete: 'deleted a comment', attachAdd: 'attached a file: {name}', attachRemove: 'removed an attachment: {name}', repeat: 'The next task was opened automatically (repeat)', repeatFrom: 'Created from a repeating task',
  },
  proj: {
    title: 'Projects', new: 'New project', created: 'Project added.', edit: 'Edit project', name: 'Project name', description: 'Description', owner: 'Project owner', members: 'Members', start: 'Start', end: 'End',
    status: 'Status', statuses: { active: 'Active', on_hold: 'On hold', done: 'Done', archived: 'Archived' },
    progress: 'Progress', tasks: 'Tasks', empty: 'No projects', archive: 'Archive', showArchived: 'Show archived', hideArchived: 'Hide archived', newTask: 'Task in this project',
    membersHint: 'Members see the project and its tasks, and create tasks for themselves inside it.', tasksDone: '{done} of {n} tasks done', board: 'Project board', list: 'All project tasks in the list', noTasks: 'No tasks in this project',
  },
  find: { tasks: 'Search by task title or customer', projects: 'Search by project or owner', labels: 'Search by label name', team: 'Search by employee name', bell: 'Search by order number, customer or kind' },
  lab: { title: 'Labels', name: 'Name', color: 'Colour', add: 'Add label', empty: 'No labels', used: '{n} tasks' },
  team: { title: 'Workload', employee: 'Employee', open: 'Open', inProgress: 'In progress', overdue: 'Overdue', doneWeek: 'Done this week', total: 'Total', empty: 'No employees' },
  rep: {
    title: 'Task reports', tabs: { working: 'Who is working on what', late: 'Late tasks', projects: 'Projects report', completed: 'Completed in a period', waiting: 'Waiting tasks' },
    csv: 'Export CSV', period: 'Period', days7: 'Last 7 days', days30: 'Last 30 days', custom: 'Custom range', employee: 'Employee', project: 'Project', daysLate: 'Days late', byEmployee: 'By employee', byProject: 'By project',
    lateCount: 'Late', maxLate: 'Longest delay (days)', completed: 'Completed', onTime: 'On time', lateDone: 'After due date', waitingDays: 'Days without activity', lastActivity: 'Last activity', members: 'Members', total: 'Total',
    empty: 'No data for this report', noProject: 'No project', count: 'Count', doneOn: 'Done on', limited: 'Showing the first {n} rows; the export has all of them.', dateHint: 'The range applies to the due date; in the completed report, to the completion date.',
  },
  bell: {
    title: 'Notifications', open: 'Notifications ({n} unread)', empty: 'No notifications', markAll: 'Mark all as read', unread: 'New',
    assigned: 'A new task was assigned to you', assignedBy: 'Assigned by {by}', comment: 'New comment on a task', commentBy: '{by} commented', dueTomorrow: 'A task is due tomorrow', overdue: 'A task became overdue', taskGone: 'Deleted task',
  },
  ok: { saved: 'Saved.', created: 'Task created.', createdMany: '{n} tasks created.', deleted: 'Deleted.', status: 'Status updated.', nextOpened: 'Done. The next task was opened.', uploaded: 'File uploaded.', comment: 'Comment added.' },
  errors: {
    invalid: 'Check the details and try again.', title: 'Enter the task title.', past: 'Choose today or a later date.', dates: 'The start date must not be after the due date.',
    assignee: 'Choose an active employee you may assign tasks to.', denied: 'You are not allowed to do this.', generic: 'Could not save, please try again.',
    order: 'Order number not found.', shipment: 'Tracking number not found.', project: 'This project is not available to you.', name: 'Enter the name.', color: 'Choose a valid colour.',
    size: 'The file is larger than 10 MB.', type: 'This file type is not supported.', tooMany: 'This task already has 10 attachments.', auth: 'Your session ended, sign in again.', comment: 'Write the comment.', notFound: 'Not found.',
  },
};

export const tasksDict = (locale: string) => (locale === 'ar' ? ar : en);
export type TasksDict = typeof ar;
export const put = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''));

/** A follow-up task has no stored title: it is "Follow up with <customer>" in the viewer's language. */
export const taskTitle = (d: TasksDict, t: { kind: string; title: string; customer?: string | null }) =>
  t.kind === 'follow_up' ? d.followUp.replace('{name}', t.customer ?? '')
    : t.kind === 'container_prep' ? d.containerPrep.replace('{no}', t.title) // the stored title is the container number (modules/containers/service.ts)
    : t.kind === 'acd' ? d.acd.replace('{order}', t.title) // the stored title is the order number (modules/acd/service.ts)
    : t.kind === 'warehouse_incomplete' ? d.warehouseIncomplete.replace('{order}', t.title) // the stored title is the order number (modules/warehouse/ops-service.ts)
    : t.kind === 'warehouse_waybill' ? d.warehouseWaybill.replace('{no}', t.title) // a receipt number, or an order number while there is no receipt (modules/warehouse/waybill.ts)
    : t.title;
