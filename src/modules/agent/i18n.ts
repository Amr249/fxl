// Words of the customer agent's chat window (widget.tsx) and the staff pages about it.
const ar = {
  name: 'مساعد فليكس', search: 'ابحث في المحادثات', openPage: 'فتح في صفحة كاملة', nav: 'المساعد الذكي', open: 'اسأل مساعد فليكس', close: 'إغلاق', newChat: 'محادثة جديدة', history: 'المحادثات السابقة', back: 'رجوع', noChats: 'لا توجد محادثات سابقة.',
  hello: 'أهلاً! أنا مساعد فليكس الذكي', helloSub: 'أشرح لك خدماتنا، أقترح منتجات، أجهّز معك أي طلب خطوة بخطوة، وأتابع معك طلباتك الحالية.',
  tips: ['ما الخدمات التي تقدمونها؟', 'أريد شحن بضاعة من الصين', 'ما المطلوب مني الآن؟', 'أين وصل طلبي؟', 'أريد التحدث مع موظف'],
  placeholder: 'اكتب رسالتك…', send: 'إرسال', stop: 'إيقاف', thinking: 'يفكّر', latest: 'الذهاب إلى آخر المحادثة',
  upload: { packing: 'رفع قائمة التعبئة', supplier_invoice: 'رفع الفاتورة التجارية', purchase_invoice: 'رفع فاتورة الشراء', origin: 'رفع شهادة المنشأ', supplier_qr: 'رفع رمز الدفع QR', bl: 'رفع البوليصة', product: 'رفع صورة أو مواصفات المنتج' } as Record<string, string>,
  attach: 'إرفاق ملفات (يمكنك اختيار أكثر من ملف)', removeFile: 'إزالة', tooMany: 'يمكنك إرفاق 10 ملفات كحد أقصى في المرة الواحدة.', someFailed: (n: string) => `تعذّر رفع: ${n}. جرّب PDF أو صورة أو Excel.`,
  uploading: 'جارٍ الرفع…', uploaded: (kind: string, name: string) => `[upload] ${kind}: ${name}`, uploadFailed: 'تعذّر رفع الملف. جرّب ملفاً آخر (PDF أو صورة أو Excel).',
  forOrder: (no: string) => `للطلب ${no}`, quoteTitle: (no: string) => `عرض السعر للطلب ${no}`, quoteTotal: 'المبلغ', quoteValid: 'صالح حتى', quoteAccept: 'قبول عرض السعر', quoteReject: 'رفض عرض السعر', quoteReason: 'السبب',
  reasons: { price_high: 'السعر مرتفع', found_other: 'وجدت عرضاً آخر', timing: 'التوقيت غير مناسب', changed_plans: 'تغيّرت خططي', other: 'سبب آخر' } as Record<string, string>,
  confirmTitle: 'راجع طلبك قبل الإرسال', ack: 'أؤكد أن البضاعة ليست من الممنوعات', confirm: 'تأكيد وإرسال للتسعير', confirming: 'جارٍ الإرسال…', edit: 'أريد تعديل شيء',
  human: (no: string | null) => `تم تحويلك إلى موظف فليكس${no ? ` (التذكرة ${no})` : ''}. اكتب رسالتك هنا وستصله، وسيظهر رده في هذه المحادثة.`,
  backToAi: 'العودة للمساعد', staff: 'فريق فليكس', you: 'أنت',
  errors: { limit: 'وصلت إلى الحد اليومي من الرسائل. يمكنك المتابعة غداً أو التواصل معنا عبر واتساب.', budget: 'المساعد غير متاح الآن. تواصل معنا على الواتساب أو من صفحة الدعم.', config: 'المساعد غير متاح الآن. تواصل معنا على الواتساب أو من صفحة الدعم.', auth: 'انتهت الجلسة. سجّل الدخول من جديد.', closed: 'هذه التذكرة مغلقة. ابدأ محادثة جديدة.', failed: 'تعذّر الإرسال. حاول مرة أخرى.' } as Record<string, string>,
  disclaimer: 'المساعد قد يخطئ. الأسعار والمواعيد تصلك من فريق فليكس فقط.',
};
type Dict = typeof ar;

const en: Dict = {
  name: 'FXL Assistant', search: 'Search chats', openPage: 'Open full page', nav: 'AI assistant', open: 'Ask the FXL assistant', close: 'Close', newChat: 'New chat', history: 'Earlier chats', back: 'Back', noChats: 'No earlier chats.',
  hello: 'Hi! I\'m FXL\'s smart assistant', helloSub: 'I explain our services, suggest products, prepare any request with you step by step and help with the requests you have.',
  tips: ['What services do you offer?', 'I want to ship goods from China', 'What do I need to do now?', 'Where is my order?', 'I want to talk to a person'],
  placeholder: 'Write your message…', send: 'Send', stop: 'Stop', thinking: 'Thinking', latest: 'Go to the latest message',
  upload: { packing: 'Upload packing list', supplier_invoice: 'Upload commercial invoice', purchase_invoice: 'Upload purchase invoice', origin: 'Upload certificate of origin', supplier_qr: 'Upload payment QR', bl: 'Upload B/L', product: 'Upload product picture or specs' },
  attach: 'Attach files (you can pick several)', removeFile: 'Remove', tooMany: 'You can attach up to 10 files at a time.', someFailed: (n: string) => `Could not upload: ${n}. Try a PDF, picture or Excel.`,
  uploading: 'Uploading…', uploaded: (kind, name) => `[upload] ${kind}: ${name}`, uploadFailed: 'The file could not be uploaded. Try another file (PDF, picture or Excel).',
  forOrder: (no) => `for ${no}`, quoteTitle: (no) => `Quote for ${no}`, quoteTotal: 'Amount', quoteValid: 'Valid until', quoteAccept: 'Accept the quote', quoteReject: 'Reject the quote', quoteReason: 'Reason',
  reasons: { price_high: 'Price too high', found_other: 'Found another offer', timing: 'Timing', changed_plans: 'Plans changed', other: 'Other' },
  confirmTitle: 'Check your request before sending', ack: 'I confirm the goods are not prohibited', confirm: 'Confirm and send for pricing', confirming: 'Sending…', edit: 'I want to change something',
  human: (no) => `You are now with an FXL employee${no ? ` (ticket ${no})` : ''}. Write here; the reply appears in this chat.`,
  backToAi: 'Back to the assistant', staff: 'FXL team', you: 'You',
  errors: { limit: 'You reached today\'s message limit. Continue tomorrow or reach us on WhatsApp.', budget: 'The assistant is not available right now. Reach us on WhatsApp or the support page.', config: 'The assistant is not available right now. Reach us on WhatsApp or the support page.', auth: 'Your session ended. Sign in again.', closed: 'This ticket is closed. Start a new chat.', failed: 'Could not send. Try again.' },
  disclaimer: 'The assistant can make mistakes. Prices and dates come from the FXL team only.',
};

const zh: Dict = {
  name: 'FXL 助手', search: '搜索对话', openPage: '全屏打开', nav: '智能助手', open: '咨询 FXL 助手', close: '关闭', newChat: '新对话', history: '历史对话', back: '返回', noChats: '没有历史对话。',
  hello: '您好！我是 FXL 智能助手', helloSub: '我可以介绍我们的服务、推荐产品，和您一步步准备任何申请，并跟进您现有的申请。',
  tips: ['你们提供哪些服务？', '我想从中国运货', '我现在需要做什么？', '我的订单到哪了？', '我想找人工客服'],
  placeholder: '输入消息…', send: '发送', stop: '停止', thinking: '正在思考', latest: '跳到最新消息',
  upload: { packing: '上传装箱单', supplier_invoice: '上传商业发票', purchase_invoice: '上传采购发票', origin: '上传原产地证', supplier_qr: '上传付款二维码', bl: '上传提单', product: '上传产品图片或规格' },
  attach: '添加文件（可多选）', removeFile: '移除', tooMany: '每次最多添加 10 个文件。', someFailed: (n: string) => `无法上传：${n}。请使用 PDF、图片或 Excel。`,
  uploading: '上传中…', uploaded: (kind, name) => `[upload] ${kind}: ${name}`, uploadFailed: '文件上传失败，请换一个文件（PDF、图片或 Excel）。',
  forOrder: (no) => `用于 ${no}`, quoteTitle: (no) => `${no} 的报价`, quoteTotal: '金额', quoteValid: '有效期至', quoteAccept: '接受报价', quoteReject: '拒绝报价', quoteReason: '原因',
  reasons: { price_high: '价格太高', found_other: '找到其他报价', timing: '时间不合适', changed_plans: '计划有变', other: '其他' },
  confirmTitle: '发送前请核对申请', ack: '我确认货物不属于禁运品', confirm: '确认并发送报价', confirming: '发送中…', edit: '我想修改',
  human: (no) => `已为您转接 FXL 客服${no ? `（工单 ${no}）` : ''}。请在此留言，回复会显示在本对话中。`,
  backToAi: '返回助手', staff: 'FXL 团队', you: '您',
  errors: { limit: '您已达到今日消息上限。请明天继续或通过 WhatsApp 联系我们。', budget: '助手暂时不可用。请通过 WhatsApp 或支持页面联系我们。', config: '助手暂时不可用。请通过 WhatsApp 或支持页面联系我们。', auth: '会话已结束，请重新登录。', closed: '该工单已关闭，请开始新对话。', failed: '发送失败，请重试。' },
  disclaimer: '助手可能出错。价格和时间仅以 FXL 团队通知为准。',
};

export const dict = (locale: string): Dict => (locale === 'ar' ? ar : locale === 'zh' ? zh : en);
