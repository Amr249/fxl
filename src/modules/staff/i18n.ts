const ar = {
  tagline: 'الموظفين',
  consoleTitle: 'لوحة موظفي فليكس',
  nav: {
    work: 'العمل اليومي', admin: 'الإدارة',
    dashboard: 'لوحة التحكم', orders: 'الطلبات', shipments: 'الشحنات', invoices: 'الفواتير', payments: 'المدفوعات', tickets: 'تذاكر الدعم',
    customers: 'العملاء', team: 'فريق العمل', audit: 'سجل العمليات', warehouse: 'مستودع الصين', claims: 'المطالبات',
  },
  roles: { admin: 'مدير النظام', ops: 'العمليات', finance: 'المالية', support: 'خدمة العملاء' } as Record<string, string>,
  auth: {
    label: 'دخول الموظفين',
    signInTitle: 'دخول فريق فليكس', signInSub: 'سجّل الدخول برمز يصلك على بريد العمل أو واتساب. الدخول متاح لحسابات الموظفين المفعّلة فقط.',
    identifier: 'بريد العمل أو رقم الجوال', identifierHint: 'مثال: name@fxl.sa أو 0547014904',
    verifyTitle: 'أدخل رمز التحقق', verifyGeneric: 'إذا كان الحساب مسجّلاً ومفعّلاً فقد أرسلنا رمزاً من 6 أرقام. صلاحيته 5 دقائق.',
    changeId: 'تغيير البريد أو الرقم', customerPortal: 'بوابة العملاء',
    panel: 'كل الطلبات والشحنات والفواتير وتذاكر العملاء في مكان واحد.',
  },
  top: { signedInAs: 'مسجّل باسم' },
  dash: {
    label: 'نظرة عامة', title: 'لوحة التحكم', sub: 'الطلبات والمدفوعات والتذاكر التي تنتظر فريق فليكس، الأقدم أولاً.',
    awaitingPricing: 'بانتظار التسعير', needsAction: 'بانتظار العميل', paymentsToReview: 'تحويلات للمراجعة', openTickets: 'تذاكر مفتوحة', inTransit: 'شحنات في الطريق',
    oldestPricing: 'أقدم الطلبات بانتظار التسعير', oldestAction: 'طلبات تنتظر إجراء العميل', oldestPayments: 'تحويلات بنكية للمراجعة', oldestTickets: 'تذاكر تنتظر الرد',
    todayOrders: 'طلبات اليوم', todayCustomers: 'عملاء جدد اليوم', viewAll: 'عرض الكل', empty: 'لا يوجد شيء هنا الآن', since: 'منذ',
    waiting: 'ينتظر منذ',
  },
  team: {
    label: 'الإدارة', title: 'فريق العمل', sub: 'أضف الموظفين وحدد صلاحياتهم. الموظف الموقوف يخرج من كل الأجهزة فوراً.',
    add: 'إضافة موظف', name: 'الاسم', email: 'بريد العمل', phone: 'رقم الجوال (للواتساب)', role: 'الصلاحية', status: 'الحالة', lastSeen: 'آخر نشاط',
    active: 'مفعّل', disabled: 'موقوف', disable: 'إيقاف', enable: 'تفعيل', changeRole: 'تغيير', you: 'أنت', added: 'تمت إضافة الموظف.', saved: 'تم الحفظ.',
    roleHelp: 'مدير النظام: كل شيء مع الفريق والسجل · العمليات: الطلبات والشحنات · المالية: الفواتير والمدفوعات · خدمة العملاء: التذاكر.',
    never: 'لم يسجّل الدخول بعد', members: 'الموظفون',
  },
  audit: {
    label: 'الإدارة', title: 'سجل العمليات', sub: 'كل تغيير يجريه الموظفون أو النظام، الأحدث أولاً.',
    entity: 'النوع', actor: 'المنفّذ', action: 'العملية', record: 'السجل', when: 'الوقت', details: 'التفاصيل',
    allEntities: '— كل الأنواع —', allActors: '— الكل —', system: 'النظام', customer: 'عميل', filter: 'تصفية', reset: 'مسح', empty: 'لا توجد عمليات مطابقة',
  },
  pager: { prev: 'السابق', next: 'التالي', of: 'صفحة {p} من {n}', total: '{n} نتيجة' },
  errors: {
    self: 'لا يمكنك تغيير صلاحيتك أو إيقاف حسابك بنفسك.', notFound: 'لم نجد هذا السجل.', emailTaken: 'هذا البريد مسجّل لموظف آخر.',
    phoneTaken: 'هذا الرقم مسجّل لموظف آخر.', phone: 'رقم الجوال غير صحيح.', email: 'البريد الإلكتروني غير صحيح.', name: 'اكتب الاسم.', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  } as Record<string, string>,
  ticketStatus: { open: 'مفتوحة', answered: 'تم الرد', resolved: 'محلولة', closed: 'مغلقة' } as Record<string, string>,
  invoiceStatus: { unpaid: 'غير مدفوعة', partially_paid: 'مدفوعة جزئياً', paid: 'مدفوعة', void: 'ملغاة' } as Record<string, string>,
};

const en: typeof ar = {
  tagline: 'Staff',
  consoleTitle: 'FXL staff console',
  nav: {
    work: 'Daily work', admin: 'Admin',
    dashboard: 'Dashboard', orders: 'Orders', shipments: 'Shipments', invoices: 'Invoices', payments: 'Payments', tickets: 'Support tickets',
    customers: 'Customers', team: 'Team', audit: 'Audit log', warehouse: 'China warehouse', claims: 'Claims',
  },
  roles: { admin: 'Admin', ops: 'Operations', finance: 'Finance', support: 'Support' },
  auth: {
    label: 'Staff sign-in',
    signInTitle: 'FXL team sign-in', signInSub: 'Sign in with a code sent to your work email or WhatsApp. Only active staff accounts can sign in.',
    identifier: 'Work email or mobile number', identifierHint: 'e.g. name@fxl.sa or 0547014904',
    verifyTitle: 'Enter the code', verifyGeneric: 'If the account exists and is active, we sent a 6-digit code. It is valid for 5 minutes.',
    changeId: 'Use another email or number', customerPortal: 'Client portal',
    panel: 'Every order, shipment, invoice and customer ticket in one place.',
  },
  top: { signedInAs: 'Signed in as' },
  dash: {
    label: 'Overview', title: 'Dashboard', sub: 'Orders, payments and tickets waiting for the FXL team, oldest first.',
    awaitingPricing: 'Awaiting pricing', needsAction: 'Waiting for customer', paymentsToReview: 'Transfers to review', openTickets: 'Open tickets', inTransit: 'Shipments in transit',
    oldestPricing: 'Oldest orders awaiting pricing', oldestAction: 'Orders waiting for the customer', oldestPayments: 'Bank transfers to review', oldestTickets: 'Tickets waiting for a reply',
    todayOrders: "Today's orders", todayCustomers: 'New customers today', viewAll: 'View all', empty: 'Nothing here right now', since: 'since',
    waiting: 'Waiting since',
  },
  team: {
    label: 'Admin', title: 'Team', sub: 'Add staff and set their access. A disabled user is signed out of every device at once.',
    add: 'Add staff member', name: 'Name', email: 'Work email', phone: 'Mobile (for WhatsApp)', role: 'Role', status: 'Status', lastSeen: 'Last active',
    active: 'Active', disabled: 'Disabled', disable: 'Disable', enable: 'Enable', changeRole: 'Change', you: 'You', added: 'Staff member added.', saved: 'Saved.',
    roleHelp: 'Admin: everything incl. team and audit · Operations: orders and shipments · Finance: invoices and payments · Support: tickets.',
    never: 'Never signed in', members: 'Staff members',
  },
  audit: {
    label: 'Admin', title: 'Audit log', sub: 'Every change made by staff or the system, newest first.',
    entity: 'Type', actor: 'By', action: 'Action', record: 'Record', when: 'When', details: 'Details',
    allEntities: '— All types —', allActors: '— Everyone —', system: 'System', customer: 'Customer', filter: 'Filter', reset: 'Clear', empty: 'No matching entries',
  },
  pager: { prev: 'Previous', next: 'Next', of: 'Page {p} of {n}', total: '{n} results' },
  errors: {
    self: 'You cannot change your own role or disable your own account.', notFound: 'Record not found.', emailTaken: 'This email belongs to another staff member.',
    phoneTaken: 'This number belongs to another staff member.', phone: 'Invalid mobile number.', email: 'Invalid email address.', name: 'Enter the name.', generic: 'Could not save, please try again.',
  },
  ticketStatus: { open: 'Open', answered: 'Answered', resolved: 'Resolved', closed: 'Closed' },
  invoiceStatus: { unpaid: 'Unpaid', partially_paid: 'Partly paid', paid: 'Paid', void: 'Void' },
};

export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type StaffDict = typeof ar;
