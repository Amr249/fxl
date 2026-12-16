const ar = {
  title: 'محادثات مساعد العملاء', tab: 'مساعد العملاء', chat: 'المحادثة', customer: 'العميل', status: 'الحالة', messages: 'الرسائل', updated: 'آخر نشاط', result: 'النتيجة',
  st: { ai: 'مع المساعد', human: 'مع موظف', closed: 'مغلقة' } as Record<string, string>,
  find: 'ابحث باسم العميل أو رقم حسابه أو عنوان المحادثة', empty: 'لا توجد محادثات بعد',
  order: 'طلب', ticket: 'تذكرة', cost: 'التكلفة التقريبية', tools: 'ما بحث عنه المساعد', you: 'العميل', bot: 'المساعد', note: 'النظام',
  gaps: 'أسئلة لم يعرف المساعد إجابتها', gapsSub: 'أضف إجابتها في «معلومات الشركة» وفعّل «يجاوب منه مساعد العملاء»، ثم علّمها منجزة.', noGaps: 'لا توجد أسئلة معلّقة', done: 'تمت الإضافة', openChat: 'فتح المحادثة',
  via: 'أنشأه المساعد الذكي',
};
const en: typeof ar = {
  title: 'Customer assistant chats', tab: 'Customer assistant', chat: 'Chat', customer: 'Customer', status: 'Status', messages: 'Messages', updated: 'Last activity', result: 'Result',
  st: { ai: 'With the assistant', human: 'With an employee', closed: 'Closed' },
  find: 'Search by customer, account number or chat title', empty: 'No chats yet',
  order: 'Request', ticket: 'Ticket', cost: 'Approx. cost', tools: 'What the assistant looked up', you: 'Customer', bot: 'Assistant', note: 'System',
  gaps: 'Questions the assistant could not answer', gapsSub: 'Add the answer in "Company information", tick "The customer assistant answers from it too", then mark it done.', noGaps: 'No open questions', done: 'Added', openChat: 'Open chat',
  via: 'Prepared by the AI assistant',
};
export const agentStaffDict = (locale: string) => (locale === 'ar' ? ar : en);
