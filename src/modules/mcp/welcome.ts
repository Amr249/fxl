import type { Staff } from '@/modules/staff/session';

type Examples = { title:string; scope:string; query:[string,string][]; action:[string,string][] };
const roles:Record<string,Examples> = {
  admin:{
    title:'الإدارة', scope:'إدارة الفريق والعملاء والطلبات والشحنات والحسابات والتقارير',
    query:[['team_sales_performance','قارن أداء فريق المبيعات هذا الشهر.'],['count_orders','كم طلبًا ينتظر التسعير؟'],['finance_home','لخّص الوضع المالي اليوم.']],
    action:[['tasks.taskSave','أنشئ مهمة لمتابعة الطلبات المتأخرة وأسندها للموظف الذي أختاره.'],['billing.approveDraft','راجع معي مسودة الفاتورة ثم اعتمدها بعد تأكيدي.']],
  },
  support:{
    title:'المبيعات وخدمة العملاء', scope:'عملاؤك وطلباتهم وعروض الأسعار والتذاكر ومهام المتابعة. اعتماد الفواتير من صلاحيات الإدارة والمحاسبة',
    query:[['search_customers','من العملاء الذين حان موعد متابعتهم اليوم؟'],['list_quotes','اعرض عروض الأسعار التي لم يرد عليها عملائي.'],['my_sales_kpis','لخّص أداء مبيعاتي هذا الشهر.']],
    action:[['staff-entry.addCustomer','أضف عميلًا جديدًا واسألني عن البيانات الناقصة.'],['billing.newInvoice','جهّز فاتورة لأحد طلبات عميلي وارفعها للاعتماد.']],
  },
  ops:{
    title:'العمليات والشحن', scope:'الطلبات والشحنات والمستودعات والحاويات ومتابعة البضائع. اعتماد الفواتير من صلاحيات الإدارة والمحاسبة',
    query:[['list_shipments','اعرض الشحنات التي ما زالت في الطريق.'],['list_warehouse_receipts','اعرض البضائع غير المطابقة في المستودع.'],['list_containers','ما الحاويات التي ستصل قريبًا؟']],
    action:[['shipments.createShipment','أنشئ شحنة لطلب جاهز وتحقق من المستندات الناقصة.'],['warehouse.receiptCheck','سجّل نقصًا في حجم البضاعة وأضف ملاحظة للعميل.']],
  },
  finance:{
    title:'المحاسبة والمالية', scope:'الفواتير والمدفوعات والقيود والتقارير المالية ومتابعة المديونيات',
    query:[['overdue_debts','اعرض الفواتير المتأخرة عن السداد.'],['finance_report','لخّص التقرير المالي لهذا الشهر.'],['trial_balance','اعرض ميزان المراجعة.']],
    action:[['billing.recordPayment','سجّل دفعة على فاتورة بعد مراجعة المبلغ والتاريخ معي.'],['billing.newInvoice','أنشئ فاتورة لطلب محدد واعرض بنودها قبل الحفظ.']],
  },
  pricing:{
    title:'التسعير', scope:'رحلات النقل وأسعارها ومواعيدها في لوحة التسعير',
    query:[['available_trips','ما أقرب الرحلات المتاحة؟'],['fxl_trips','اعرض الرحلات المخفية.'],['fxl_trips','قارن أسعار الرحلات من ميناء أحدده لك.']],
    action:[['pricing.tripSave','أضف رحلة جديدة واسألني عن الموانئ والأسعار والمواعيد.'],['pricing.importTrips','جهّز استيراد جدول أسعار الرحلات للمراجعة.']],
  },
};

export function welcome(me:Pick<Staff,'name'|'role'|'teamLead'>,write:boolean,tools:string[],actions:string[]) {
  const profile=Object.hasOwn(roles,me.role)?roles[me.role]:undefined;
  const lead=me.role==='support'&&me.teamLead;
  const readOnly=!write||!actions.length;
  const examples=profile ? [
    ...profile.query.filter(([key])=>tools.includes(key)).slice(0,readOnly?3:1),
    ...(!readOnly?profile.action.filter(([key])=>actions.includes(key)):[]),
  ].map(([,text])=>text) : [];
  return {
    connected:true, name:me.name.trim(), role:me.role, readOnly,
    roleLabel:lead?'مسؤول فريق المبيعات':profile?.title??me.role,
    scope:(profile?.scope??'')+(lead?'، ويمكنك أيضًا فتح ملفات العملاء غير المسندين':''),
    executableAreas:readOnly?[]:Array.from(new Set(actions.map(a=>a.split('.')[0]))),
    examples,
  };
}
