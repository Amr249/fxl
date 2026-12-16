export { generateMetadata } from '../layout';
import Link from '@/ui/link';
import { getDict, STAFF_LOCALES } from '@/lib/i18n';
import { acdDict } from '@/modules/acd/i18n';
import { acdOpenCount } from '@/modules/acd/repo';
import { dict as assistantDict } from '@/modules/assistant/i18n';
import { AssistantButton, AssistantWidget } from '@/modules/assistant/widget';
import { containersDict } from '@/modules/containers/i18n';
import { lateContainersCount } from '@/modules/containers/repo';
import { perfDict } from '@/modules/performance/i18n';
import { dict as quotesDict } from '@/modules/quotes/i18n';
import { pendingApprovalCount } from '@/modules/quotes/service';
import { pendingExpenseCount } from '@/modules/finance/service';
import { staffSignOutAction } from '@/modules/staff/actions';
import { staffBell } from '@/modules/notify/staff-inbox';
import { approves } from '@/modules/billing/access';
import { staffCounts } from '@/modules/staff/counts';
import { dict } from '@/modules/staff/i18n';
import { canSee, requireStaff, type StaffArea } from '@/modules/staff/session';
import { tasksDict } from '@/modules/tasks/i18n';
import { incompleteGoodsCount } from '@/modules/warehouse/counts';
import { Icon } from '@/ui';
import { StaffBell } from '@/modules/notify/staff-bell-button';
import { LangSwitch, SectionTabs, Sidebar, type NavGroup } from '@/ui/shell';
import { sidebarPrefs } from '@/ui/shell-prefs';

export default async function StaffConsoleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const sb = await sidebarPrefs('staff');
  const t = getDict(locale);
  const d = dict(locale);
  const me = await requireStaff(locale);
  // a sales employee's badges count their own customers only
  // the bell: unread in-app notifications of this employee (the same query writes their due / overdue task reminders)
  const [counts, unread] = await Promise.all([staffCounts(me.role === 'support' ? me.id : undefined, me.id), staffBell(me.id)]);
  const n = d.nav;
  const admin = me.role === 'admin';
  const approvals = admin ? await pendingApprovalCount() : 0;

  const see = (a: StaffArea) => canSee(me.role, a);
  const opsSide = admin || me.role === 'ops';
  const [lateContainers, acdOpen, incompleteGoods] = opsSide ? await Promise.all([lateContainersCount(), acdOpenCount(), incompleteGoodsCount()]) : [0, 0, 0];
  // what waits for this role: approving for the accountant and management, sending for operations and sales
  const invoiceBadge = approves(me.role) ? counts.invoicesToApprove : counts.invoicesToSend;
  const work: (NavGroup['items'][number] & { area: StaffArea })[] = [
    { area: 'orders', href: 'staff/orders', label: n.orders, icon: 'package', badge: counts.awaitingPricing },
    { area: 'shipments', href: 'staff/shipments', label: n.shipments, icon: 'route' },
    { area: 'shipments', href: 'staff/containers', label: containersDict(locale).nav, icon: 'container', badge: lateContainers },
    { area: 'warehouse', href: 'staff/warehouse', label: n.warehouse, icon: 'warehouse', badge: incompleteGoods },
    { area: 'invoices', href: 'staff/invoices', label: n.invoices, icon: 'invoice', badge: invoiceBadge },
    { area: 'payments', href: 'staff/payments', label: n.payments, icon: 'cash', badge: counts.pendingTransfers },
    { area: 'tickets', href: 'staff/tickets', label: n.tickets, icon: 'chat', badge: counts.openTickets },
    { area: 'claims', href: 'staff/claims', label: n.claims, icon: 'warning' },
    { area: 'customers', href: 'staff/customers', label: n.customers, icon: 'user', badge: counts.dueFollowUps }, // follow-ups due today or earlier
  ];
  // the accountant's pages (accountant and management): add a line here for a new one
  const finSide = admin || me.role === 'finance';
  const pendingExpenses = finSide ? await pendingExpenseCount() : 0;
  const fl = (a: string, e: string) => (locale !== 'ar' ? e : a);
  const financeItems: NavGroup['items'] = [
    { href: 'staff/accounts', label: fl('حسابات العملاء', 'Customer accounts'), icon: 'user' },
    { href: 'staff/debts', label: fl('الديون المستحقة', 'Overdue debts'), icon: 'warning' },
    { href: 'staff/finance/entries', label: fl('الإيرادات والمصروفات', 'Revenues and expenses'), icon: 'cash', badge: pendingExpenses },
    { href: 'staff/finance/costs', label: fl('تكاليف الشحن', 'Shipping costs'), icon: 'container' },
    { href: 'staff/finance/profit', label: fl('ربح كل عملية', 'Profit per operation'), icon: 'calculator' },
    { href: 'staff/finance/transfers', label: fl('مطابقة التحويلات', 'Transfers'), icon: 'route' },
    { href: 'staff/finance/commissions', label: fl('عمولات الموظفين', 'Staff commissions'), icon: 'calculator' },
    { href: 'staff/finance/rates', label: fl('أسعار الصرف', 'Exchange rates'), icon: 'calculator' },
    { href: 'staff/reports', label: fl('التقارير', 'Reports'), icon: 'document' },
  ];
  const accountingItems: NavGroup['items'] = [
    { href: 'staff/accounting/accounts', label: fl('شجرة الحسابات', 'Chart of accounts'), icon: 'filter' },
    { href: 'staff/accounting/journal', label: fl('قيود اليومية', 'Journal'), icon: 'document' },
    { href: 'staff/accounting/ledger', label: fl('دفتر الأستاذ', 'Ledger'), icon: 'document' },
    { href: 'staff/accounting/trial-balance', label: fl('ميزان المراجعة', 'Trial balance'), icon: 'calculator' },
    { href: 'staff/accounting/statements', label: fl('القوائم المالية', 'Financial statements'), icon: 'invoice' },
    { href: 'staff/accounting/cash', label: fl('الصندوق والبنوك', 'Cash and banks'), icon: 'cash' },
    { href: 'staff/accounting/vouchers', label: fl('سندات القبض والصرف', 'Vouchers'), icon: 'invoice' },
    { href: 'staff/accounting/periods', label: fl('إقفال الفترات', 'Period closing'), icon: 'lock' },
  ];
  // management: the pages the owner uses. Related pages are tabs (`tabs`) of one sidebar page.
  // The accounting books stay with the accountant: management can still open them by address, but they are not listed.
  const adminGroups: NavGroup[] = [
    {
      key: 'top', label: '',
      items: [
        { href: 'staff', label: n.dashboard, icon: 'dashboard', exact: true },
        { href: 'staff/assistant', label: assistantDict(locale).name, icon: 'assistant' },
        { href: 'staff/tasks', label: tasksDict(locale).nav, icon: 'check', badge: counts.dueTasks },
        { href: 'staff/approvals', label: quotesDict(locale).approvals.title, icon: 'success', badge: approvals },
      ],
    },
    {
      key: 'ops', label: fl('العمليات', 'Operations'),
      items: [
        ...work.filter((i) => ['orders', 'shipments', 'warehouse'].includes(i.area)).map(({ area: _a, ...i }) => i),
        { href: 'staff/acd', label: acdDict(locale).nav, icon: 'customs', badge: acdOpen },
      ],
    },
    {
      key: 'customers', label: fl('العملاء', 'Customers'),
      items: [
        {
          href: 'staff/customers', label: n.customers, icon: 'user', badge: counts.dueFollowUps,
          tabs: [
            { href: 'staff/customers', label: fl('كل العملاء', 'All customers') },
            { href: 'staff/distribution', label: fl('توزيع العملاء', 'Customer distribution') },
            { href: 'staff/neglect', label: fl('كشف الإهمال', 'Neglect detection') },
            { href: 'staff/accounts', label: fl('حسابات العملاء', 'Customer accounts') },
          ],
        },
        { href: 'staff/tickets', label: n.tickets, icon: 'chat', badge: counts.openTickets },
        { href: 'staff/claims', label: n.claims, icon: 'warning' },
      ],
    },
    {
      key: 'money', label: fl('المالية', 'Money'),
      items: [
        { href: 'staff/invoices', label: n.invoices, icon: 'invoice', badge: invoiceBadge },
        {
          href: 'staff/payments', label: n.payments, icon: 'cash', badge: counts.pendingTransfers,
          tabs: [{ href: 'staff/payments', label: n.payments }, { href: 'staff/finance/transfers', label: fl('مطابقة التحويلات', 'Transfer matching') }],
        },
        { href: 'staff/debts', label: fl('الديون المستحقة', 'Overdue debts'), icon: 'clock' },
        {
          href: 'staff/finance/entries', label: fl('الإيرادات والمصروفات', 'Revenues and expenses'), icon: 'card', badge: pendingExpenses, also: ['staff/finance/categories'],
          tabs: [{ href: 'staff/finance/entries', label: fl('الإيرادات والمصروفات', 'Revenues and expenses') }, { href: 'staff/finance/costs', label: fl('تكاليف الشحن', 'Shipping costs') }],
        },
        {
          href: 'staff/reports', label: fl('التقارير والأرباح', 'Reports and profit'), icon: 'document',
          tabs: [{ href: 'staff/reports', label: fl('التقارير', 'Reports') }, { href: 'staff/finance/profit', label: fl('ربح كل عملية', 'Profit per operation') }],
        },
      ],
    },
    {
      key: 'store', label: fl('المتجر والأسعار', 'Store and prices'),
      items: [
        { href: 'staff/store', label: fl('المتجر', 'Store'), icon: 'store' },
        {
          href: 'staff/pricing', label: fl('لوحة التسعير', 'Pricing'), icon: 'calculator',
          tabs: [{ href: 'staff/pricing', label: fl('لوحة التسعير', 'Pricing') }, { href: 'staff/finance/rates', label: fl('أسعار الصرف', 'Exchange rates') }],
        },
      ],
    },
    {
      key: 'team', label: fl('الفريق', 'Team'),
      items: [
        { href: 'staff/team', label: fl('الموظفون', 'Employees'), icon: 'team' },
        {
          href: 'staff/performance', label: fl('الأداء والعمولات', 'Performance and commissions'), icon: 'percent',
          tabs: [{ href: 'staff/performance', label: fl('الأداء', 'Performance') }, { href: 'staff/finance/commissions', label: fl('عمولات الموظفين', 'Staff commissions') }],
        },
      ],
    },
  ];
  const groups: NavGroup[] = admin ? adminGroups : [
    {
      label: n.work,
      items: [
        { href: 'staff', label: n.dashboard, icon: 'warehouse', exact: true },
        ...(['support', 'ops', 'finance'].includes(me.role) ? [{ href: 'staff/assistant', label: assistantDict(locale).name, icon: 'assistant' as const }] : []), // the roles with assistantTips below
        { href: 'staff/tasks', label: tasksDict(locale).nav, icon: 'check' as const, badge: counts.dueTasks }, // my open tasks due today or earlier
        ...work.filter((i) => see(i.area) || (me.role === 'finance' && i.href === 'staff/orders')).map(({ area: _a, ...i }) => i),
        ...(me.role === 'ops' ? [{ href: 'staff/clients', label: n.customers, icon: 'user' as const }] : []), // operations: contact details and new shipments, not the sales file
        ...(opsSide ? [{ href: 'staff/acd', label: acdDict(locale).nav, icon: 'document' as const, badge: acdOpen }] : []),
        ...(me.role === 'support' ? [{ href: 'staff/performance', label: perfDict(locale).nav, icon: 'calculator' as const }] : []),
        ...(me.role === 'ops' ? [{ href: 'staff/performance', label: perfDict(locale).ops.nav, icon: 'calculator' as const }] : []), // operations: indicators only, no commission
      ],
    },
    ...(finSide ? [{ label: fl('المالية', 'Finance'), items: financeItems }, { label: fl('البرنامج المحاسبي', 'Accounting'), items: accountingItems }] : []),
  ];

  // AI assistant: sales, operations and management only; its answers are limited by role in modules/assistant/tools
  const ar = locale !== 'en';
  const salesTips = ar ? ['من عملائي يحتاج متابعة اليوم؟', 'ما عروض الأسعار التي لم يُرد عليها؟', 'ما مهامي المتأخرة؟', 'كيف أضيف طلباً لعميل؟'] : ['Which of my customers need a follow-up today?', 'Which quotes are still unanswered?', 'What are my overdue tasks?', 'How do I add an order for a customer?'];
  const opsTips = ar ? ['ما الحاويات المتأخرة؟', 'ما الطلبات المحوّلة لي؟', 'ما الشحنات المتأخرة؟', 'كيف أسجّل بضاعة وصلت للمستودع؟'] : ['Which containers are late?', 'Which orders were handed to me?', 'Which shipments are late?', 'How do I record goods received?'];
  const adminTips = ar ? ['كم مبيعات وأرباح هذا الشهر؟', 'من العملاء المتأخرون في السداد وكم المبلغ؟', 'ما الذي يحتاج انتباهي اليوم؟', 'من أقل موظف أداءً الشهر الماضي ولماذا؟'] : ['What are this month\'s sales and profit?', 'Which customers are overdue on payment, and how much?', 'What needs my attention today?', 'Who performed worst last month, and why?'];
  const finTips = ar ? ['كم المحصّل اليوم وكم فاتورة متأخرة؟', adminTips[0], adminTips[1], 'كيف أضيف فاتورة جديدة؟'] : ['How much was received today and how many invoices are overdue?', adminTips[0], adminTips[1], 'How do I add a new invoice?'];
  const assistantTips = me.role === 'support' ? salesTips : me.role === 'ops' ? opsTips : admin ? adminTips : me.role === 'finance' ? finTips : null;

  const initials = me.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  const role = d.roles[me.role] ?? me.role;
  const signOut = (
    <form action={staffSignOutAction} className="min-w-0 flex-1">
      <input type="hidden" name="locale" value={locale} />
      <button className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xs bg-bg px-3 text-sm text-ink hover:bg-danger-tint hover:text-accent-text">
        <Icon name="arrow-up-left" size={18} /><span className="group-data-[rail=true]/sb:sr-only">{t.common.signOut}</span>
      </button>
    </form>
  );

  // settings sit at the bottom of the sidebar, above sign-out
  const settingsLink = (
    <Link href={`/${locale}/staff/settings`} title={n.settings} className="inline-flex h-10 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xs bg-bg px-3 text-sm text-ink hover:bg-tint hover:text-primary">
      <Icon name="lock" size={18} /><span className="group-data-[rail=true]/sb:sr-only">{n.settings}</span>
    </Link>
  );

  return (
    <div className="min-h-dvh">
      <Sidebar
        locale={locale}
        groups={groups}
        brand={t.meta.brand}
        home="staff"
        tagline={d.tagline}
        labels={{ open: t.nav.openMenu, close: t.nav.closeMenu , collapse: t.nav.collapseMenu, expand: t.nav.expandMenu }}
        scope="staff"
        rail={sb.rail}
        closedGroups={sb.closedGroups}
        footer={<div className="flex flex-col gap-2">{settingsLink}<div className="flex items-center gap-2">{signOut}</div></div>}
      >
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-end gap-2 border-b border-line bg-white/90 px-4 backdrop-blur ps-16 sm:px-6 lg:ps-8 lg:pe-8">
          <LangSwitch locale={locale} locales={STAFF_LOCALES} className="shrink-0" />
          <StaffBell locale={locale} initial={unread} title={tasksDict(locale).bell.title} open={tasksDict(locale).bell.open} />
          {assistantTips && <AssistantButton locale={locale} />}
          <span className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xs bg-primary text-sm text-white">{initials}</span>
            <span className="hidden min-w-0 max-w-48 sm:block">
              <span className="block truncate text-sm text-ink">{me.name}</span>
              <span className="block text-xs text-accent-text">{role}</span>
            </span>
          </span>
        </header>
        <main className="mx-auto w-full max-w-[1360px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{admin && <SectionTabs locale={locale} groups={groups} />}{children}</main>
      </Sidebar>
      {assistantTips && <AssistantWidget locale={locale} suggestions={assistantTips} />}
    </div>
  );
}
