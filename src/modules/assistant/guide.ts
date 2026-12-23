// How to do things in the system, per role: what the assistant answers to "how do I…?" and "where is…?".
// One entry = one thing an employee can do: the page (a link) and the steps with the real button names.
// The build supplies current routes and labels. Keep business rules here.
import pages from './console-index.json';
import { hasPage } from './console-guide';

import { profileSteps } from './profile-guide';

type Role = 'support' | 'ops' | 'finance' | 'admin';
type Entry = { roles: Role[]; href: string; ar: string; en: string };

const ANY: Role[] = ['support', 'ops', 'finance', 'admin'];
const SALES: Role[] = ['support', 'admin'];
const OPS: Role[] = ['ops', 'admin'];
const FIN: Role[] = ['finance', 'admin'];
const DESK: Role[] = ['support', 'ops', 'admin'];
const STORE: Role[] = ['ops', 'finance', 'admin'];
const ADMIN: Role[] = ['admin'];

export const GUIDE: Entry[] = [
  { roles: SALES, href: '/staff/customers', ar: profileSteps(false, 'ar').join(' '), en: profileSteps(false, 'en').join(' ') },
  { roles: ['ops','finance'], href: '/staff/customers', ar: profileSteps(true, 'ar').join(' '), en: profileSteps(true, 'en').join(' ') },
  { roles: ANY, href: '/staff', ar: 'الرئيسية وملخص لوحة الموظف حسب دوره.', en: 'Staff dashboard and role overview.' },
  { roles: ANY, href: '/staff/customers', ar: 'التعديل متاح للحساب المسجل ذاتيًا أو المنشأ بواسطة الفريق ضمن صلاحية فتح الملف. الإدارة لكل العملاء، الموظف للمسند إليه، وقائد المبيعات أيضًا لغير المسند. لا يمكن تكرار رقم أو بريد أو إزالة بريد مستخدم لرمز الدخول.', en: 'Self-registered and staff-created accounts follow the same edit steps. Admin can open all profiles, employees their own assigned customers, sales lead also unassigned ones. Phone and email must be unique. Keep email if used for sign-in codes.' },
  { roles: OPS, href: '/staff/clients', ar: 'قائمة عملاء الشحن. لتعديل بيانات العميل استخدم صفحة العملاء المخصّصين لك.', en: 'Shipping client list. Use your assigned customer list for profile edits.' },
  { roles: ANY, href: '/staff/agent-chats', ar: 'محادثات مساعد العملاء، افتح المحادثة المتاحة لك لقراءة الرسائل.', en: 'Customer assistant conversations. Open a visible chat to read its messages.' },
  { roles: ADMIN, href: '/staff/agent-chats/quality', ar: 'الجودة والتكلفة لمساعد العملاء والاستخدام والأخطاء.', en: 'Customer assistant quality, costs, usage and errors.' },
  { roles: ANY, href: '/staff/tasks/list', ar: 'قائمة المهام وتصفية المهام حسب الحالة.', en: 'Task list and status filters.' },
  { roles: ANY, href: '/staff/tasks/calendar', ar: 'تقويم المهام حسب التواريخ.', en: 'Task calendar by date.' },
  { roles: ANY, href: '/staff/tasks/board', ar: 'عرض المهام في لوحة حسب الحالة.', en: 'Task board by status.' },
  { roles: ADMIN, href: '/staff/tasks/labels', ar: 'إدارة تسميات المهام.', en: 'Manage task labels.' },
  { roles: ANY, href: '/staff/tasks/new', ar: 'إسناد المهام يقتصر على حسابات الفريق المعتمدة النشطة حسب الصلاحية. الموظف لنفسه، مالك المشروع لأعضائه، قائد المبيعات لفريقه، والإدارة للفريق المعتمد. حسابات بيكسل التجريبية مخفية من الإسناد فقط.', en: 'Assignment uses active approved staff. Employees assign to self, project owners to members, sales leads to sales staff, management to the approved team. Demo users are hidden from assignment only.' },
  { roles: ANY, href: '/staff/notifications', ar: 'راجع إشعارات الإسناد هنا، والمهام المسندة إليك في مهامي.', en: 'Check assignment alerts here and assigned work in My tasks.' },
  { roles: FIN, href: '/staff/accounting/journal', ar: 'دفتر اليومية والقيود المحاسبية.', en: 'Accounting journal and entries.' },
  { roles: FIN, href: '/staff/finance/categories', ar: 'تصنيفات الإيرادات والمصروفات.', en: 'Income and expense categories.' },
  { roles: ADMIN, href: '/staff/articles/new', ar: 'إضافة مقال لمعلومات الشركة المستخدمة في إجابات المساعد.', en: 'Add an article to company knowledge.' },
  { roles: ADMIN, href: '/staff/store/new', ar: 'إضافة منتج للمتجر.', en: 'Add a store product.' },
  { roles: ADMIN, href: '/staff/store/categories/new', ar: 'إضافة فئة للمتجر.', en: 'Add a store category.' },
  { roles: OPS, href: '/staff/acd/new', ar: 'إنشاء شهادة ACD جديدة.', en: 'Create an ACD certificate.' },
  { roles: OPS, href: '/staff/warehouse?match=mismatch', ar: 'فلتر البضائع غير المطابقة. افتح الإيصال ثم «المطابقة والتصاريح» ← «مطابقة البضاعة للطلب» ← «غير مطابقة». اكتب عند الحاجة «سبب عدم المطابقة للعميل» ثم «حفظ». الملاحظة الداخلية خاصة. ينشأ إشعار عند أول تسجيل أو إضافة سبب جديد، دون تكراره بالحفظ نفسه.', en: 'Filter mismatches. Open a receipt, go to “Match and permits”, set “Goods match the order” to “Not matching”, optionally fill “Reason for the customer” and click “Save”. Internal notes stay private. A new mismatch or changed public reason triggers a notice.' },
  { roles: OPS, href: '/staff/warehouse/new', ar: 'عند الاستلام الجديد حدّد مطابقة البضاعة للطلب. إذا اخترت غير مطابقة يضاف إشعار للعميل بسبب عدم المطابقة المكتوب له.', en: 'For a new receipt select the goods match result. A mismatch queues a customer notice with the public reason.' },
  { roles: OPS, href: '/staff/warehouse', ar: 'فحص حجم الطلب (CBM) مستقل عن مطابقة البضاعة. بعد وصول كل الدفعات افتح الإيصال المرتبط بالطلب وراجع المتوقع ومجموع المستلم. عند الزيادة أو النقص اضغط «تأكيد الفرق وإشعار العميل» لإرسال القيم والفرق. «تأكيد المطابقة» لا يرسل إشعار فرق.', en: 'Order volume check (CBM) is separate from goods matching. After all deliveries open the linked receipt and compare total received with expected. “Confirm difference and notify customer” reports both volumes and excess or shortage. “Confirm match” sends no alert.' },
  { roles: STORE, href: '/staff/warehouse?cbm=partial', ar: 'تصفية نقص الحجم. الدفعات غير المكتملة قد تفسر النقص.', en: 'Filter CBM shortfalls. More deliveries may be pending.' },
  { roles: STORE, href: '/staff/warehouse?cbm=excess', ar: 'تصفية زيادة الحجم.', en: 'Filter excess CBM.' },
  { roles: ANY, href: '/staff/invoices', ar: 'افتح الفاتورة واضغط «تحميل PDF» مباشرة. لا يوجد زر نسخة الطباعة. في إيميل صدور الفاتورة «معاينة الفاتورة PDF» لعرضها كاملة برابط مؤقت لمدة ٧٢ ساعة يتأثر بتغيير البريد، وزر منفصل لفتح البوابة.', en: 'Open the invoice and click “Download PDF”. No separate print view button. The issue email has “Preview invoice PDF” with a 72-hour link bound to the email address, and a separate portal link.' },
  { roles: ANY, href: '/staff/shipments', ar: 'إشعارات العميل بالبريد تعرض ملخص البيانات المتاحة قبل رابط البوابة مثل مرحلة الشحنة والناقل والتتبع، أو بيانات الاستلام أو الفاتورة. يلزم بريد مسجّل وإشعارات بريد مفعلة حتى مع دخول واتساب. إنشاء الإشعار لا يثبت وصوله.', en: 'Customer email shows available shipment stage, carrier and tracking, receipt details or invoice summary before the portal link. A saved email and enabled email notifications are required even for WhatsApp sign-in. Queuing is not proof of delivery.' },
  { roles: ANY, href: '/staff/orders', ar: 'عند إرسال طلب الشحن للتسعير بوليصة الشحن والشهادة اختياريتان. يظهر حقل شهادة واحد حسب الوجهة: سابر للسعودية، ACD للسودان، وشهادة المنشأ لبقية الدول. تختلف مستندات إنشاء الشحنة الفعلية لاحقًا.', en: 'Shipping request for pricing: bill of lading and one destination certificate are optional. Saudi Arabia shows SABER, Sudan shows ACD, other destinations show certificate of origin. Physical shipment requirements apply separately.' },
  { roles: ANY, href: '/staff/shipments/new', ar: 'مستندات الشحن البحري المشترك LCL من العميل قائمة التعبئة فقط. لباقي الشحنات الدولية فاتورة الشراء والتجارية وشهادة المنشأ وقائمة التعبئة. عند تقديم الطلب اختر تعبئة قالب Excel المعتمد ورفعه، أو التواصل مع المورد لجلب البيانات مع اسم المورد ورقم جواله وملاحظات اختيارية. تلزم القائمة قبل إنشاء الشحنة.', en: 'Sea LCL requires only the packing list from the customer. Other international shipments need purchase and commercial invoices, origin certificate and packing list. Choose the completed Excel template or supplier contact (name and mobile required, notes optional). The list must be ready before shipment creation.' },
  // ---- customers
  { roles: SALES, href: '/staff/customers/new', ar: 'إضافة عميل جديد: أدخل الاسم والدولة والجوال وحدّد الموظف المسؤول إن ظهر الحقل ثم «إضافة العميل».', en: 'Add a customer: enter name, country and mobile, select the owner if shown, then "Add customer".' },
  { roles: SALES, href: '/staff/customers', ar: 'عرض العملاء والبحث عنهم: ابحث بالاسم أو الجوال أو رقم الحساب، واضغط على العميل لفتح ملفه. داخل الملف: تغيير المرحلة والجدية وموعد المتابعة، كتابة ملاحظة، تقييم الجدية بالذكاء الاصطناعي، وطلباته وفواتيره وتذاكره.', en: 'See and search customers: by name, mobile or account number; click one to open the file. In the file: change the stage, seriousness and follow-up date, write a note, run the AI seriousness score, and see orders, invoices and tickets.' },
  { roles: SALES, href: '/staff/customers', ar: 'إيقاف عميل أو إعادة تفعيله: افتح ملف العميل ثم «إيقاف العميل». لا يوجد حذف للعملاء.', en: 'Block or re-activate a customer: open the customer file and use the block button. Customers cannot be deleted.' },
  { roles: SALES, href: '/staff/customers?view=due', ar: 'العملاء الذين حان موعد متابعتهم.', en: 'Customers whose follow-up is due.' },
  { roles: ADMIN, href: '/staff/distribution', ar: 'توزيع العملاء على الموظفين: حدّد العملاء ثم اختر الموظف المسؤول.', en: 'Assign customers to employees: select customers, then choose the responsible employee.' },
  { roles: ADMIN, href: '/staff/neglect', ar: 'كشف الإهمال: عملاء بلا مسؤول، متابعات متأخرة، ومهام متأخرة. ومنه «أرسل ملخص اليوم لي الآن».', en: 'Neglect detection: customers without an owner, late follow-ups, late tasks. Also sends you today\'s summary.' },
  { roles: FIN, href: '/staff/accounts', ar: 'حسابات العملاء: رصيد كل عميل وكشف حسابه.', en: 'Customer accounts: each customer\'s balance and statement.' },
  { roles: OPS, href: '/staff/clients/new', ar: 'إضافة عميل جديد من لوحة الشحن: اكتب الاسم والدولة ورقم الجوال ثم «حفظ العميل وإضافة شحنة».', en: 'Add a customer from operations: enter the name, country and mobile number, then "Save and add a shipment".' },
  // ---- orders and quotes
  { roles: ANY, href: '/staff/orders', ar: 'عرض الطلبات والبحث عنها وتصفيتها حسب الحالة. اضغط على الطلب لفتحه.', en: 'See, search and filter orders by status. Click an order to open it.' },
  { roles: SALES, href: '/staff/orders/new', ar: 'طلب جديد نيابةً عن العميل: اختر العميل (أو «إضافة عميل جديد») ثم نوع الطلب وأكمل البيانات.', en: 'New order for a customer: choose the customer (or "Add a new customer"), then the order type, and fill in the details.' },
  { roles: SALES, href: '/staff/orders?queue=awaiting_pricing', ar: 'إرسال عرض سعر: افتح الطلب، أضف البنود والأسعار والعملة وتاريخ الصلاحية، ثم «إرسال العرض للعميل». الخصم ينتظر موافقة الإدارة أولاً.', en: 'Send a quote: open the order, add the lines, prices, currency and validity date, then "Send quote to customer". A discount waits for management\'s approval first.' },
  { roles: SALES, href: '/staff/orders?queue=quote_ready', ar: 'تسجيل رد العميل على العرض: افتح الطلب ثم من بطاقة «الرد نيابةً عن العميل» اختر «وافق العميل» أو «رفض العميل». الموافقة تنشئ فاتورة بانتظار اعتماد المحاسب أو الإدارة.', en: 'Record the customer\'s answer to a quote: open the order, then in "Answer for the customer" choose accepted or rejected. Acceptance creates an invoice pending finance or management approval.' },
  { roles: SALES, href: '/staff/orders', ar: 'تحويل طلب للعمليات: افتح الطلب ثم بطاقة «تحويل للعمليات»، اختر القسم والموظف ثم «تحويل».', en: 'Hand an order to operations: open the order, card "Hand over to operations", choose the department and employee, then "Hand over".' },
  { roles: SALES, href: '/staff/orders', ar: 'طلب بيع آجل: افتح الطلب ثم اكتب مدة السداد والسبب واضغط «طلب بيع آجل». توافق عليه الإدارة.', en: 'Ask for a credit sale: open the order, enter the payment days and the reason, then request it. Management approves it.' },
  { roles: DESK, href: '/staff/orders', ar: 'تغيير حالة الطلب أو إلغاؤه أو طلب معلومات من العميل: افتح الطلب ثم بطاقة «تحديث الحالة». الطلبات لا تُحذف، بل تُلغى.', en: 'Change an order\'s status, cancel it or ask the customer for information: open the order and use the status card. Orders are cancelled, never deleted.' },
  // ---- shipments, containers, warehouse
  { roles: ANY, href: '/staff/shipments', ar: 'تتبع الشحنات: ابحث برقم التتبع أو الحاوية أو العميل، أو صفِّ حسب المرحلة.', en: 'Track shipments: search by tracking number, container or customer, or filter by stage.' },
  { roles: ANY, href: '/staff/shipments/new', ar: 'إضافة شحنة جديدة: اختر العميل ثم طلبه ثم بيانات الشحنة.', en: 'Add a shipment: choose the customer, the order, then the shipment details.' },
  { roles: OPS, href: '/staff/shipments', ar: 'تحديث حالة شحنة: افتح الشحنة، اختر المرحلة والوقت والموقع ثم «حفظ التحديث». يصل إشعار للعميل.', en: 'Update a shipment: open it, choose the stage, time and place, then save the update. The customer is notified.' },
  { roles: STORE, href: '/staff/containers', ar: 'عرض الحاويات: الحالة والمواعيد ونسبة الامتلاء والمتأخرة.', en: 'See containers: status, dates, fill percentage and the late ones.' },
  { roles: OPS, href: '/staff/containers/new', ar: 'إضافة حاوية: أدخل الرقم والنوع والموانئ والمواعيد ثم «إنشاء». بعدها افتحها لربط الشحنات بها أو تحديث حالتها.', en: 'Add a container: enter the number, type, ports and dates, then create it. Then open it to link shipments or update its status.' },
  { roles: OPS, href: '/staff/containers', ar: 'حذف حاوية: افتح الحاوية ثم «حذف الحاوية». لا تُحذف حاوية غادرت.', en: 'Delete a container: open it, then delete. A container that has departed cannot be deleted.' },
  { roles: STORE, href: '/staff/warehouse', ar: 'مستودع الصين: البضائع الموجودة والمحجوزة والمشحونة.', en: 'China warehouse: goods in stock, reserved and shipped.' },
  { roles: OPS, href: '/staff/warehouse/new', ar: 'تسجيل بضاعة وصلت للمستودع: اختر العميل ثم أدخل المورد والكراتين والوزن والحجم والصور.', en: 'Record goods received: choose the customer, then enter the supplier, cartons, weight, volume and photos.' },
  { roles: OPS, href: '/staff/warehouse?tab=ready', ar: 'البضائع الجاهزة للشحن وتجميعها في شحنة واحدة.', en: 'Goods ready to ship, and consolidating them into one shipment.' },
  { roles: OPS, href: '/staff/warehouse?tab=incomplete', ar: 'البضائع الناقصة أو التالفة.', en: 'Incomplete or damaged goods.' },
  { roles: OPS, href: '/staff/acd', ar: 'شهادات ACD: عرضها وتحديث حالتها، وزر «شهادة جديدة» للإضافة.', en: 'ACD certificates: see them, update their status, and "New certificate" to add one.' },
  { roles: OPS, href: '/staff/orders', ar: 'الشراء بالنيابة: افتح طلب الشراء ثم بطاقة الشراء لتحديث المرحلة وبيانات المصنع.', en: 'Buying on behalf: open the purchase order and use the purchase card to update the stage and the factory.' },
  // ---- service
  { roles: DESK, href: '/staff/tickets', ar: 'تذاكر العملاء: افتح التذكرة للرد عليها أو إسنادها أو تغيير حالتها.', en: 'Customer tickets: open one to reply, assign it or change its status.' },
  { roles: DESK, href: '/staff/tickets/new', ar: 'فتح تذكرة جديدة نيابةً عن عميل.', en: 'Open a new ticket for a customer.' },
  { roles: ANY, href: '/staff/claims', ar: 'مطالبات التلف والفقدان: افتح المطالبة لمراجعتها واعتمادها أو رفضها.', en: 'Damage and loss claims: open one to review, approve or reject it.' },
  { roles: ANY, href: '/staff/claims/new', ar: 'تسجيل مطالبة جديدة: اختر العميل ثم الشحنة.', en: 'Record a new claim: choose the customer, then the shipment.' },
  { roles: ANY, href: '/staff/store/requests/new', ar: 'طلب عرض سعر لمنتج من المتجر نيابةً عن عميل.', en: 'Ask for a store product quote on behalf of a customer.' },
  { roles: ANY, href: '/staff/assistant', ar: 'المساعد الذكي في صفحة كاملة مع المحادثات السابقة.', en: 'The AI assistant on a full page, with previous chats.' },
  // ---- tasks and projects
  { roles: ANY, href: '/staff/tasks', ar: 'مهامي: اليوم والمتأخرة والقادمة. افتح المهمة لتغيير حالتها أو التعليق أو إرفاق ملف.', en: 'My tasks: today, overdue and upcoming. Open a task to change its status, comment or attach a file.' },
  { roles: ANY, href: '/staff/tasks/new', ar: 'إضافة مهمة: اكتب المهمة وتاريخ الاستحقاق والأولوية والموظف ثم «إنشاء».', en: 'Add a task: enter the task, due date, priority and employee, then "Create".' },
  { roles: ANY, href: '/staff/tasks', ar: 'حذف مهمة: افتح المهمة ثم احذفها (لمن أنشأها أو للإدارة فقط).', en: 'Delete a task: open it and delete it (only its creator or management).' },
  { roles: ANY, href: '/staff/tasks/projects', ar: 'المشاريع ونسبة إنجازها.', en: 'Projects and their progress.' },
  { roles: ANY, href: '/staff/tasks/projects/new', ar: 'إضافة مشروع: الاسم والمالك والأعضاء والتواريخ ثم «إنشاء».', en: 'Add a project: name, owner, members and dates, then "Create".' },
  { roles: ADMIN, href: '/staff/tasks/reports?r=late', ar: 'تقارير المهام: المتأخرة، تقرير المشاريع، المنجزة، المنتظرة، مع تصدير CSV.', en: 'Task reports: late, projects, completed, waiting, with CSV export.' },
  { roles: ADMIN, href: '/staff/tasks/team', ar: 'حِمل الفريق: مهام كل موظف المفتوحة والمتأخرة.', en: 'Team workload: each employee\'s open and late tasks.' },
  // ---- invoices and money
  { roles: ['finance'], href: '/staff/invoices/new', ar: 'إنشاء فاتورة: اكتب رقم الطلب وأضف البنود. فاتورة المحاسب أو الإدارة معتمدة مباشرة، ثم «إرسال للعميل» من صفحتها.', en: 'Create an invoice: enter the order number and the lines. The accountant\'s and management\'s are approved at once; then "Send to customer" on its page.' },
  { roles: FIN, href: '/staff/invoices', ar: 'عرض وتصفية الفواتير. قبل الإرسال للإدارة والمحاسبة «حذف الفاتورة» ثم «تأكيد الحذف» حتى بعد الاعتماد. بعد الإرسال يمكن «إلغاء الفاتورة» مع السبب فقط إذا كانت غير مسددة ولا توجد أي دفعة أو دفعات قيد المراجعة.', en: 'Filter invoices. Finance and admin may delete an unsent invoice even after approval via Delete invoice and Confirm delete. Once issued, void with a reason only if unpaid with no payments or pending reviews.' },
  { roles: ['support','ops'], href: '/staff/invoices', ar: 'لحذف فاتورة أنشأتها بنفسك قبل الاعتماد والإرسال، افتحها ثم «حذف الفاتورة» ثم «تأكيد الحذف». بعد الاعتماد يتوقف هذا الخيار للموظف.', en: 'Only your own unapproved, unsent drafts can be deleted. Open one and use Delete invoice then Confirm delete.' },
  { roles: ['finance'], href: '/staff/invoices?status=draft', ar: 'الموافقة على فاتورة: افتحها وراجعها ثم «اعتماد الفاتورة». كل فاتورة ينشئها موظف أو تأتي من عرض مقبول تحتاج موافقة المحاسب أو الإدارة قبل إرسالها.', en: 'Approve an invoice: open it, check it, then "Approve invoice". Every invoice made by an employee or from an accepted quote needs the accountant or management before it is sent.' },
  { roles: ['ops', 'support'], href: '/staff/invoices/new', ar: 'إنشاء فاتورة لعميل: اكتب رقم الطلب وأضف البنود ثم «إرسال للمحاسب للموافقة».', en: 'Create a customer invoice: enter the order number and the lines, then "Send to the accountant".' },
  { roles: ['ops', 'support', 'finance'], href: '/staff/invoices?status=approved', ar: 'إرسال فاتورة معتمدة للعميل ليدفعها: افتحها ثم «إرسال للعميل».', en: 'Send an approved invoice to the customer to pay: open it, then "Send to customer".' },
  { roles: ['ops', 'support'], href: '/staff/invoices', ar: 'فواتير العملاء وحالتها: بانتظار الموافقة، جاهزة للإرسال، غير مسددة، مسددة.', en: 'Customer invoices and their status: waiting for approval, ready to send, unpaid, paid.' },
  { roles: FIN, href: '/staff/invoices?overdue=1', ar: 'الفواتير المتأخرة.', en: 'Overdue invoices.' },
  { roles: FIN, href: '/staff/debts', ar: 'الديون المتأخرة لكل عميل وعمرها.', en: 'Overdue debts per customer, with their age.' },
  { roles: FIN, href: '/staff/payments/new', ar: 'تسجيل دفعة من عميل: اختر الفاتورة ثم أدخل المبلغ والتاريخ وطريقة السداد.', en: 'Record a customer payment: choose the invoice, then the amount, date and method.' },
  { roles: FIN, href: '/staff/payments?status=pending', ar: 'مراجعة إيصالات التحويل: افتح الدفعة ثم أكدها أو ارفضها.', en: 'Review transfer receipts: open the payment, then confirm or reject it.' },
  { roles: FIN, href: '/staff/finance/entries?new=expense', ar: 'إضافة مصروف: التصنيف والمبلغ والعملة والتاريخ. ينتظر اعتماد الإدارة.', en: 'Add an expense: category, amount, currency and date. It waits for management\'s approval.' },
  { roles: FIN, href: '/staff/finance/entries?new=revenue', ar: 'إضافة إيراد آخر.', en: 'Add another revenue.' },
  { roles: FIN, href: '/staff/finance/entries', ar: 'حذف أو إلغاء مصروف أو إيراد: افتح القيد. غير المعتمد يُحذف، والمعتمد يُلغى فقط.', en: 'Delete or cancel an expense or revenue: open the entry. One not approved yet is deleted; an approved one is only cancelled.' },
  { roles: FIN, href: '/staff/finance/costs?new=1', ar: 'إضافة تكلفة شحن أو تشغيل على حاوية أو طلب.', en: 'Add a shipping or operating cost on a container or an order.' },
  { roles: FIN, href: '/staff/finance/transfers?new=1', ar: 'تسجيل تحويل بين صناديق الشركة وبنوكها ومطابقته.', en: 'Record a transfer between the company\'s cash boxes and banks, and match it.' },
  { roles: FIN, href: '/staff/finance/rates', ar: 'إدخال أسعار الصرف اليومية.', en: 'Enter the daily exchange rates.' },
  { roles: FIN, href: '/staff/finance/profit', ar: 'ربح كل عملية.', en: 'Profit per operation.' },
  { roles: FIN, href: '/staff/finance/commissions', ar: 'عمولات الموظفين ونسبها.', en: 'Staff commissions and their rates.' },
  { roles: FIN, href: '/staff/reports', ar: 'التقارير المالية: يومي وأسبوعي وشهري وسنوي، مع Excel وPDF.', en: 'Financial reports: daily, weekly, monthly, yearly, with Excel and PDF.' },
  { roles: ['finance'], href: '/staff/accounting/accounts', ar: 'شجرة الحسابات، وزر «حساب جديد» للإضافة.', en: 'Chart of accounts; "New account" adds one.' },
  { roles: ['finance'], href: '/staff/accounting/journal/new', ar: 'قيد يومية يدوي جديد.', en: 'New manual journal entry.' },
  { roles: ['finance'], href: '/staff/accounting/ledger', ar: 'دفتر الأستاذ لأي حساب.', en: 'Ledger of any account.' },
  { roles: ['finance'], href: '/staff/accounting/trial-balance', ar: 'ميزان المراجعة.', en: 'Trial balance.' },
  { roles: ['finance'], href: '/staff/accounting/statements', ar: 'القوائم المالية: الدخل والمركز المالي.', en: 'Financial statements: income and balance sheet.' },
  { roles: ['finance'], href: '/staff/accounting/cash', ar: 'الصناديق والبنوك وأرصدتها.', en: 'Cash boxes and banks with their balances.' },
  { roles: ['finance'], href: '/staff/accounting/vouchers?new=receipt', ar: 'سند قبض جديد.', en: 'New receipt voucher.' },
  { roles: ['finance'], href: '/staff/accounting/vouchers?new=payment', ar: 'سند صرف جديد.', en: 'New payment voucher.' },
  { roles: ['finance'], href: '/staff/accounting/periods', ar: 'إقفال فترة محاسبية أو إعادة فتحها.', en: 'Close or reopen an accounting period.' },
  // ---- management
  { roles: ADMIN, href: '/staff/approvals', ar: 'الموافقات: الخصومات وتغيير السعر والمصروفات والبيع الآجل.', en: 'Approvals: discounts, price changes, expenses and credit sales.' },
  { roles: ADMIN, href: '/staff/team/new', ar: 'إضافة موظف: الاسم والبريد واسم المستخدم وكلمة المرور والصلاحية.', en: 'Add an employee: name, email, username, password and role.' },
  { roles: ADMIN, href: '/staff/team', ar: 'الموظفون: افتح الموظف لتغيير صلاحيته أو كلمة مروره أو «إيقاف» حسابه. الموظف يوقَف ولا يُحذف.', en: 'Employees: open one to change the role or password, or "Disable" the account. Employees are disabled, not deleted.' },
  { roles: ADMIN, href: '/staff/performance?tab=team', ar: 'أداء فريق المبيعات، واضغط على الموظف لتقييمه الشهري وتحليله.', en: 'Sales team performance; click an employee for the monthly evaluation and analysis.' },
  { roles: ADMIN, href: '/staff/performance?tab=ops', ar: 'مؤشرات فريق العمليات.', en: 'Operations team indicators.' },
  { roles: SALES, href: '/staff/performance', ar: 'أرقامي وعمولتي.', en: 'My figures and my commission.' },
  { roles: ['ops'], href: '/staff/performance', ar: 'مؤشرات أدائي.', en: 'My performance indicators.' },
  { roles: ADMIN, href: '/staff/pricing/new', ar: 'إضافة رحلة وسعر حاوية، أو «استيراد Excel» من لوحة التسعير.', en: 'Add a trip and its container price, or import Excel from the pricing page.' },
  { roles: ADMIN, href: '/staff/pricing', ar: 'أسعار الحاويات: تعديل أو تكرار أو إخفاء أو حذف رحلة.', en: 'Container prices: edit, duplicate, hide or delete a trip.' },
  { roles: ADMIN, href: '/staff/store', ar: 'منتجات المتجر: إضافة منتج، وافتح المنتج لتعديله أو إخفائه أو «حذف المنتج».', en: 'Store products: add one, or open a product to edit, hide or delete it.' },
  { roles: ADMIN, href: '/staff/store/categories', ar: 'فئات المتجر: إضافة وتعديل وحذف.', en: 'Store categories: add, edit, delete.' },
  { roles: ADMIN, href: '/staff/store/requests', ar: 'طلبات عروض أسعار المتجر والرد عليها.', en: 'Store quote requests and answering them.' },
  { roles: ADMIN, href: '/staff/stages', ar: 'تغيير أسماء مراحل العملاء.', en: 'Rename the customer stages.' },
  { roles: ADMIN, href: '/staff/shipment-statuses', ar: 'تغيير أسماء مراحل الشحن وإضافة حالات.', en: 'Rename the shipment stages and add statuses.' },
  { roles: ADMIN, href: '/staff/audit', ar: 'سجل النشاط: من فعل ماذا ومتى.', en: 'Activity log: who did what and when.' },
  { roles: ADMIN, href: '/staff/articles', ar: 'معلومات الشركة للمساعد: إضافة مقال أو تعديله أو حذفه.', en: 'Company information for the assistant: add, edit or delete an article.' },
  { roles: ANY, href: '/staff/settings', ar: 'حسابي: تغيير اسم المستخدم وكلمة المرور.', en: 'My account: change the username and password.' },
  { roles: ANY, href: '/staff/settings/mcp', ar: 'الإعدادات ← تبويب ربط MCP. انسخ البرومبت إلى Claude أو ChatGPT ثم اختر القراءة أو التنفيذ حسب صلاحياتك. أعد الربط لتفعيل التنفيذ في اتصال قديم.', en: 'Settings → Connect MCP. Copy the prompt to Claude or ChatGPT and authorize read or action access. Reconnect to upgrade an old grant.' },
  { roles: ANY, href: '/staff/notifications', ar: 'إشعاراتي.', en: 'My notifications.' },
];

/** The guide of a role, one line per action, for the system prompt. Management also does the accountant's bookkeeping. */
export function guideFor(role: string, locale: 'ar' | 'en'): string {
  const manual = new Set(GUIDE.map(e => e.href.split('?')[0]));
  const automatic = pages.filter(p=>!p.route.includes('[') && !manual.has(p.route) && p.access.includes(role))
    .map(p=>'- '+p[locale].slice(0,6).join(' | ')+' → '+p.route);
  const curated = GUIDE.filter((e) => e[locale] && hasPage(e.href,role) && ((e.roles as string[]).includes(role) || (role === 'admin' && e.roles.includes('finance'))))
    .map((e) => `- ${e[locale]} → ${e.href}`);
  return [...curated, ...automatic].join('\n');
}
