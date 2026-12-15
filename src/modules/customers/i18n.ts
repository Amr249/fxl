const ar = {
  account: {
    label: 'الحساب', title: 'حسابي', sub: 'بياناتك وطرق التواصل والعناوين والأجهزة المسجّل دخولك منها.',
    profile: 'الملف الشخصي', profileSub: 'الاسم والشركة كما تظهر في عروض الأسعار والفواتير.',
    notify: 'التنبيهات', notifySub: 'نرسل تحديثات الطلبات والشحنات والفواتير على القنوات التي تختارها. تبقى الإشعارات داخل البوابة دائماً.',
    notifyWa: 'تنبيهات واتساب', notifyWaHint: 'تحديثات فورية على جوالك.', notifyEmail: 'تنبيهات البريد الإلكتروني', notifyEmailHint: 'نسخة من كل تحديث مع المستندات.',
    contacts: 'طرق التواصل', contactsSub: 'وثّق رقمك وبريدك لتستقبل رموز الدخول والتنبيهات عليهما.',
    phone: 'رقم الجوال (واتساب)', email: 'البريد الإلكتروني',
    verify: 'توثيق', change: 'تغيير', cancel: 'إلغاء', sendCode: 'إرسال الرمز', confirm: 'تأكيد الرمز', resend: 'إعادة الإرسال',
    newPhone: 'رقم الجوال الجديد', newEmail: 'البريد الإلكتروني الجديد', newPhoneHint: 'سنرسل رمزاً إلى الرقم الجديد على واتساب.', newEmailHint: 'سنرسل رمزاً إلى البريد الجديد.',
    codeSentWa: 'أرسلنا رمزاً من 6 أرقام إلى واتساب', codeSentEmail: 'أرسلنا رمزاً من 6 أرقام إلى', verifiedOk: 'تم التوثيق بنجاح.', changedOk: 'تم التغيير والتوثيق بنجاح.',
    addresses: 'دفتر العناوين', addressesSub: 'العنوان الافتراضي يُقترح تلقائياً في طلبات الشحن والتوصيل.', addNew: 'عنوان جديد',
    remove: 'حذف', removeConfirm: 'حذف هذا العنوان؟', inUse: 'لا يمكن حذف عنوان مرتبط بطلب سابق. يمكنك إضافة عنوان جديد وتعيينه افتراضياً.', setDefault: 'تعيين كافتراضي',
    sessions: 'الأجهزة والجلسات', sessionsSub: 'الأجهزة المسجّل دخولك منها حالياً.', thisDevice: 'هذا الجهاز', lastSeen: 'آخر نشاط', signedIn: 'تسجيل الدخول',
    signOut: 'تسجيل الخروج', signOutOthers: 'تسجيل الخروج من الأجهزة الأخرى', unknownDevice: 'جهاز غير معروف', noOthers: 'لا توجد أجهزة أخرى.',
    code: 'رمز الحساب', codeHint: 'اذكر هذا الرمز عند التواصل مع فريق فليكس أو عند كتابة بيانات الشحن.', country: 'الدولة', since: 'عميل منذ',
  },
  errors: {
    same: 'هذه هي القيمة الحالية نفسها.', taken: 'هذا الرقم أو البريد مستخدم في حساب آخر.', phone: 'رقم الجوال غير صحيح.', email: 'البريد الإلكتروني غير صحيح.',
    verified: 'هذه القناة موثّقة مسبقاً.', name: 'اكتب الاسم الكامل (3 أحرف على الأقل).', generic: 'تعذّر الحفظ، حاول مرة أخرى.',
  } as Record<string, string>,
  staff: {
    label: 'العملاء', title: 'العملاء', sub: 'ابحث بالاسم أو الجوال أو البريد أو رمز الحساب أو الشركة.',
    search: 'بحث', placeholder: 'اسم، جوال، بريد، FXL-1001، شركة…', all: 'الكل', active: 'نشط', blocked: 'موقوف',
    colCustomer: 'العميل', colContact: 'التواصل', colCountry: 'الدولة', colOrders: 'الطلبات', colJoined: 'التسجيل', colStatus: 'الحالة',
    empty: 'لا يوجد عملاء مطابقون', back: 'العملاء',
    profile: 'بيانات العميل', channels: 'قنوات التواصل', addresses: 'العناوين', orders: 'الطلبات', invoices: 'الفواتير', tickets: 'التذاكر',
    company: 'الشركة', preferred: 'قناة رموز الدخول', notify: 'التنبيهات', joined: 'تاريخ التسجيل', none: 'لا يوجد',
    block: 'إيقاف العميل', unblock: 'إعادة تفعيل العميل', blockHint: 'العميل الموقوف لا يستطيع الدخول، ويخرج من كل أجهزته فوراً.',
    blockedNote: 'هذا الحساب موقوف حالياً.', blockedOk: 'تم إيقاف العميل.', unblockedOk: 'تمت إعادة تفعيل العميل.',
    find: { orders: 'ابحث برقم الطلب', quotes: 'ابحث برقم الطلب', shipments: 'ابحث برقم التتبع أو الحاوية أو الطلب', invoices: 'ابحث برقم الفاتورة', tickets: 'ابحث برقم التذكرة أو الموضوع', addresses: 'ابحث بالاسم أو الجوال أو العنوان' },
    noAddresses: 'لا توجد عناوين', noOrders: 'لا توجد طلبات', noInvoices: 'لا توجد فواتير', noTickets: 'لا توجد تذاكر',
    total: 'الإجمالي', paid: 'المدفوع', due: 'الاستحقاق',
  },
};

const en: typeof ar = {
  account: {
    label: 'Account', title: 'My account', sub: 'Your details, contact channels, addresses and signed-in devices.',
    profile: 'Profile', profileSub: 'Name and company as they appear on quotes and invoices.',
    notify: 'Notifications', notifySub: 'We send order, shipment and invoice updates on the channels you choose. In-portal notifications are always on.',
    notifyWa: 'WhatsApp updates', notifyWaHint: 'Instant updates on your phone.', notifyEmail: 'Email updates', notifyEmailHint: 'A copy of every update with documents.',
    contacts: 'Contact channels', contactsSub: 'Verify your mobile and email to get sign-in codes and updates on them.',
    phone: 'Mobile (WhatsApp)', email: 'Email',
    verify: 'Verify', change: 'Change', cancel: 'Cancel', sendCode: 'Send code', confirm: 'Confirm code', resend: 'Resend',
    newPhone: 'New mobile number', newEmail: 'New email address', newPhoneHint: 'We will send a code to the new number on WhatsApp.', newEmailHint: 'We will send a code to the new address.',
    codeSentWa: 'We sent a 6-digit code on WhatsApp to', codeSentEmail: 'We sent a 6-digit code to', verifiedOk: 'Verified.', changedOk: 'Changed and verified.',
    addresses: 'Address book', addressesSub: 'The default address is suggested in shipping and delivery requests.', addNew: 'New address',
    remove: 'Delete', removeConfirm: 'Delete this address?', inUse: 'An address used by an order cannot be deleted. Add a new one and set it as default instead.', setDefault: 'Set as default',
    sessions: 'Devices and sessions', sessionsSub: 'Devices currently signed in to your account.', thisDevice: 'This device', lastSeen: 'Last active', signedIn: 'Signed in',
    signOut: 'Sign out', signOutOthers: 'Sign out of other devices', unknownDevice: 'Unknown device', noOthers: 'No other devices.',
    code: 'Account code', codeHint: 'Mention this code when you contact FXL or write shipping marks.', country: 'Country', since: 'Customer since',
  },
  errors: {
    same: 'That is the current value.', taken: 'This number or email is used by another account.', phone: 'Invalid mobile number.', email: 'Invalid email address.',
    verified: 'This channel is already verified.', name: 'Enter your full name (3 letters or more).', generic: 'Could not save, please try again.',
  },
  staff: {
    label: 'Customers', title: 'Customers', sub: 'Search by name, mobile, email, account code or company.',
    search: 'Search', placeholder: 'Name, mobile, email, FXL-1001, company…', all: 'All', active: 'Active', blocked: 'Blocked',
    colCustomer: 'Customer', colContact: 'Contact', colCountry: 'Country', colOrders: 'Orders', colJoined: 'Joined', colStatus: 'Status',
    empty: 'No matching customers', back: 'Customers',
    profile: 'Customer details', channels: 'Contact channels', addresses: 'Addresses', orders: 'Orders', invoices: 'Invoices', tickets: 'Tickets',
    company: 'Company', preferred: 'Sign-in code channel', notify: 'Notifications', joined: 'Joined', none: 'None',
    block: 'Block customer', unblock: 'Unblock customer', blockHint: 'A blocked customer cannot sign in and is signed out of every device at once.',
    blockedNote: 'This account is blocked.', blockedOk: 'Customer blocked.', unblockedOk: 'Customer unblocked.',
    find: { orders: 'Search by order no.', quotes: 'Search by order no.', shipments: 'Search by tracking, container or order no.', invoices: 'Search by invoice no.', tickets: 'Search by ticket no. or subject', addresses: 'Search by name, mobile or address' },
    noAddresses: 'No addresses', noOrders: 'No orders', noInvoices: 'No invoices', noTickets: 'No tickets',
    total: 'Total', paid: 'Paid', due: 'Due',
  },
};

export const dict = (locale: string) => (locale === 'en' ? en : ar);
export type CustomersDict = typeof ar;
