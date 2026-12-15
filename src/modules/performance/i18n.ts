const ar = {
  searchPh: { employee: 'ابحث باسم الموظف', orders: 'ابحث برقم الطلب أو العميل' },
  nav: 'الأداء والعمولات', title: 'الأداء',
  tabs: { mine: 'أرقامي', commission: 'عمولتي', team: 'أداء الفريق' } as Record<string, string>,
  period: 'الفترة', periods: { today: 'اليوم', week: 'هذا الأسبوع', month: 'هذا الشهر' } as Record<string, string>,
  month: 'الشهر', commissionMonth: 'شهر العمولة', employee: 'الموظف',
  kpi: {
    newCustomers: 'عملاء جدد', replied: 'تم الرد', quotes: 'عروض أسعار مرسلة', followUps: 'متابعات',
    serious: 'عملاء جادون', confirmed: 'طلبات مؤكدة', sales: 'قيمة المبيعات',
  },
  today: 'أرقام اليوم', details: 'التفاصيل',
  commission: 'العمولة', rate: 'نسبة العمولة',
  col: { order: 'الطلب', customer: 'العميل', completed: 'تاريخ الإكمال', invoice: 'إجمالي الفاتورة', cost: 'التكاليف', net: 'صافي الربح' },
  noCost: 'التكلفة غير مسجلة', noInvoice: 'لا توجد فاتورة', unpaid: 'غير مدفوعة', total: 'الإجمالي',
  emptyCommission: 'لا توجد طلبات مكتملة في هذا الشهر', emptyTeam: 'لا يوجد موظفو مبيعات',
  cost: { title: 'التكاليف المباشرة', label: 'إجمالي التكاليف', save: 'حفظ', saved: 'تم الحفظ.', invalid: 'اكتب مبلغاً صحيحاً.', error: 'تعذّر الحفظ، حاول مرة أخرى.' },
  ops: {
    nav: 'مؤشراتي', title: 'مؤشراتي', tab: 'مؤشرات التشغيل', today: 'مؤشرات اليوم', emptyTeam: 'لا يوجد موظفو تشغيل',
    kpi: { received: 'شحنات مستلمة', prepared: 'شحنات مجهزة', consolidated: 'طلبات مجمّعة', errors: 'نسبة أخطاء البيانات', onTime: 'الالتزام بتجهيز الحاويات' },
  },
  staff: { teamLead: 'مدير المبيعات', rate: 'نسبة العمولة %', save: 'حفظ', saved: 'تم الحفظ.', badRate: 'النسبة من 0 إلى 100 بخانتين عشريتين على الأكثر.' },
  emp: {
    back: 'الأداء', indicators: 'المؤشرات', indicator: 'المؤشر', change: 'التغيّر', points: 'نقطة',
    tasksDone: 'مهام منجزة', tasksOnTime: 'إنجاز المهام في موعدها',
    now: 'الوضع الحالي', tasksOverdue: 'مهام متأخرة', customers: 'عملاء في عهدته', followUpsOverdue: 'متابعات متأخرة',
    trend: 'آخر 6 أشهر', compare: 'مقارنة بالزملاء', rank: 'الترتيب', average: 'متوسط الفريق', of: 'من',
    active: 'مفعّل', disabled: 'موقوف',
    roles: { admin: 'الإدارة', ops: 'العمليات والشحن', finance: 'المحاسب', support: 'المبيعات وخدمة العملاء' } as Record<string, string>,
  },
  ai: {
    title: 'تحليل الأداء بالذكاء الاصطناعي', note: 'توصيات غير ملزمة', run: 'حلّل الأداء', rerun: 'أعد التحليل', running: 'جارٍ التحليل…',
    hint: 'تُرسل الأرقام فقط، بلا اسم الموظف أو أي بيانات شخصية.',
    strengths: 'نقاط القوة', weaknesses: 'نقاط الضعف', suggestions: 'التوصيات', generatedAt: 'تاريخ التحليل',
    done: 'تم التحليل.', error: 'تعذّر التحليل الآن، حاول مرة أخرى بعد قليل.', cooldown: 'تم التحليل قبل قليل، انتظر دقيقة ثم أعد المحاولة.',
  },
};

const en: typeof ar = {
  searchPh: { employee: 'Search employee name', orders: 'Search order no. or customer' },
  nav: 'Performance', title: 'Performance',
  tabs: { mine: 'My figures', commission: 'My commission', team: 'Team performance' },
  period: 'Period', periods: { today: 'Today', week: 'This week', month: 'This month' },
  month: 'Month', commissionMonth: 'Commission month', employee: 'Employee',
  kpi: {
    newCustomers: 'New customers', replied: 'Replied', quotes: 'Quotes sent', followUps: 'Follow-ups',
    serious: 'Serious customers', confirmed: 'Confirmed orders', sales: 'Sales value',
  },
  today: 'Today', details: 'Details',
  commission: 'Commission', rate: 'Commission rate',
  col: { order: 'Order', customer: 'Customer', completed: 'Completed', invoice: 'Invoice total', cost: 'Costs', net: 'Net profit' },
  noCost: 'Cost not recorded', noInvoice: 'No invoice', unpaid: 'Unpaid', total: 'Total',
  emptyCommission: 'No completed orders in this month', emptyTeam: 'No sales employees',
  cost: { title: 'Direct costs', label: 'Total costs', save: 'Save', saved: 'Saved.', invalid: 'Enter a valid amount.', error: 'Could not save, please try again.' },
  ops: {
    nav: 'My indicators', title: 'My indicators', tab: 'Operations', today: 'Today', emptyTeam: 'No operations employees',
    kpi: { received: 'Goods received', prepared: 'Goods prepared', consolidated: 'Consolidated', errors: 'Data error rate', onTime: 'Containers ready on time' },
  },
  staff: { teamLead: 'Sales manager', rate: 'Commission rate %', save: 'Save', saved: 'Saved.', badRate: 'The rate is 0 to 100 with at most 2 decimals.' },
  emp: {
    back: 'Performance', indicators: 'Indicators', indicator: 'Indicator', change: 'Change', points: 'pts',
    tasksDone: 'Tasks completed', tasksOnTime: 'Tasks completed on time',
    now: 'Right now', tasksOverdue: 'Overdue tasks', customers: 'Customers owned', followUpsOverdue: 'Overdue follow-ups',
    trend: 'Last 6 months', compare: 'Compared with colleagues', rank: 'Rank', average: 'Team average', of: 'of',
    active: 'Active', disabled: 'Disabled',
    roles: { admin: 'Management', ops: 'Operations & shipping', finance: 'Accountant', support: 'Sales & customer service' },
  },
  ai: {
    title: 'AI performance analysis', note: 'Non-binding recommendations', run: 'Analyse performance', rerun: 'Analyse again', running: 'Analysing…',
    hint: 'Only numbers are sent: no employee name or personal data.',
    strengths: 'Strengths', weaknesses: 'Weaknesses', suggestions: 'Recommendations', generatedAt: 'Generated',
    done: 'Analysis ready.', error: 'Could not analyse now, please try again shortly.', cooldown: 'Analysed a moment ago: wait a minute and try again.',
  },
};

export const perfDict = (locale: string) => (locale === 'en' ? en : ar);
export type PerfDict = typeof ar;
