const ar = {
  title: 'محادثات مساعد العملاء', tab: 'مساعد العملاء', chat: 'المحادثة', customer: 'العميل', status: 'الحالة', messages: 'الرسائل', updated: 'آخر نشاط', result: 'النتيجة',
  st: { ai: 'مع المساعد', human: 'مع موظف', closed: 'مغلقة' } as Record<string, string>,
  find: 'ابحث باسم العميل أو رقم حسابه أو عنوان المحادثة', empty: 'لا توجد محادثات بعد',
  order: 'طلب', ticket: 'تذكرة', cost: 'التكلفة التقريبية', tools: 'ما بحث عنه المساعد', you: 'العميل', bot: 'المساعد', note: 'النظام',
  gaps: 'أسئلة لم يعرف المساعد إجابتها', gapsSub: 'أضف إجابتها في «معلومات الشركة» وفعّل «يجاوب منه مساعد العملاء»، ثم علّمها منجزة.', noGaps: 'لا توجد أسئلة معلّقة', done: 'تمت الإضافة', openChat: 'فتح المحادثة',
  via: 'أنشأه المساعد الذكي',
  blocked: 'رسالة أوقفها الفحص',
  quality: 'الجودة والتكلفة', qualitySub: 'تكلفة مساعد العملاء واستخدامه، والرسائل التي أوقفها فحص الحماية، والأخطاء، ونتيجة آخر اختبار تلقائي.',
  today: 'اليوم', month: 'هذا الشهر', budget: 'من الحد الشهري', costUsd: 'التكلفة', msgs: 'رسائل العملاء', chats: 'محادثات', sent: 'طلبات أرسلها', handed: 'حُوّلت لموظف',
  blockedN: 'رسائل أوقفها الفحص', errorsN: 'أخطاء', evalLast: 'آخر اختبار تلقائي', evalNone: 'لم يُشغّل بعد', helpers: 'منها مهام جانبية (البحث والقراءة والفحص)',
  daily: 'آخر 14 يوماً', day: 'اليوم', topCustomers: 'أكثر العملاء استخداماً هذا الشهر', recentBlocked: 'آخر الرسائل التي أوقفها الفحص', recentErrors: 'آخر الأخطاء',
  noneYet: 'لا شيء', when: 'الوقت', what: 'التفاصيل', back: 'المحادثات',
};
const en: typeof ar = {
  title: 'Customer assistant chats', tab: 'Customer assistant', chat: 'Chat', customer: 'Customer', status: 'Status', messages: 'Messages', updated: 'Last activity', result: 'Result',
  st: { ai: 'With the assistant', human: 'With an employee', closed: 'Closed' },
  find: 'Search by customer, account number or chat title', empty: 'No chats yet',
  order: 'Request', ticket: 'Ticket', cost: 'Approx. cost', tools: 'What the assistant looked up', you: 'Customer', bot: 'Assistant', note: 'System',
  gaps: 'Questions the assistant could not answer', gapsSub: 'Add the answer in "Company information", tick "The customer assistant answers from it too", then mark it done.', noGaps: 'No open questions', done: 'Added', openChat: 'Open chat',
  via: 'Prepared by the AI assistant',
  blocked: 'Message stopped by the check',
  quality: 'Quality and cost', qualitySub: 'What the customer assistant costs and how it is used, messages stopped by the safety check, failures, and the last automatic test.',
  today: 'Today', month: 'This month', budget: 'of the monthly limit', costUsd: 'Cost', msgs: 'Customer messages', chats: 'Chats', sent: 'Requests sent', handed: 'Handed to staff',
  blockedN: 'Messages stopped', errorsN: 'Failures', evalLast: 'Last automatic test', evalNone: 'Not run yet', helpers: 'of which side jobs (search, reading, check)',
  daily: 'Last 14 days', day: 'Day', topCustomers: 'Top customers this month', recentBlocked: 'Latest stopped messages', recentErrors: 'Latest failures',
  noneYet: 'Nothing', when: 'When', what: 'Details', back: 'Chats',
};
export const agentStaffDict = (locale: string) => (locale === 'ar' ? ar : en);
