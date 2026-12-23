'use client';
// The "thinking" line above an answer: while the assistant works it names what it is looking at and lists each look at
// the data on a rail; when the answer starts it folds into one line that can be opened again.
import { useEffect, useState } from 'react';
import { Icon, cx, type IconName } from '@/ui';
import { dict } from './i18n';
import type { Step } from './steps';

type Source = [ar: string, en: string, icon: IconName];
const S = {
  find_feature: ['دليل النظام', 'System guide', 'document'],
  customers: ['العملاء', 'Customers', 'user'], quotes: ['عروض الأسعار', 'Quotes', 'document'], tickets: ['تذاكر الدعم', 'Support tickets', 'chat'],
  orders: ['الطلبات', 'Orders', 'package'], shipments: ['الشحنات', 'Shipments', 'route'], tasks: ['المهام', 'Tasks', 'check'],
  containers: ['الحاويات', 'Containers', 'container'], warehouse: ['مستودع الصين', 'China warehouse', 'warehouse'], acd: ['شهادات ACD', 'ACD certificates', 'customs'],
  finance: ['التقارير المالية', 'Financial reports', 'calculator'], debts: ['الديون المتأخرة', 'Overdue debts', 'invoice'], invoices: ['الفواتير', 'Invoices', 'invoice'],
  payments: ['المدفوعات', 'Payments', 'cash'], accounts: ['الحسابات', 'Accounts', 'calculator'], profit: ['ربح الطلب', 'Order profit', 'percent'],
  sales: ['أداء المبيعات', 'Sales performance', 'team'], ops: ['أداء العمليات', 'Operations performance', 'team'], commissions: ['العمولات', 'Commissions', 'percent'],
  staff: ['الموظفون', 'Employees', 'team'], evaluation: ['تقييم الموظف', 'Employee evaluation', 'star'], activity: ['سجل النشاط', 'Activity log', 'clock'],
  attention: ['ما يحتاج انتباهك', 'What needs attention', 'warning'], articles: ['معلومات الشركة', 'Company information', 'info'], claims: ['المطالبات', 'Claims', 'warning'],
  projects: ['المشاريع', 'Projects', 'document'], store: ['المتجر', 'Store', 'store'], prices: ['أسعار الحاويات', 'Container prices', 'container'],
  inspections: ['الفحوصات', 'Inspections', 'inspection'], purchases: ['المشتريات', 'Purchases', 'factory'], rates: ['أسعار الصرف', 'Exchange rates', 'cash'],
  expenses: ['المصروفات والإيرادات', 'Expenses and revenues', 'cash'], suppliers: ['مدفوعات الموردين', 'Supplier payments', 'cash'], credit: ['طلبات الائتمان', 'Credit requests', 'card'],
  other: ['بيانات النظام', 'System data', 'search'],
} satisfies Record<string, Source>;
/** Tool names (tools.ts) and data areas (datasets.ts) whose name is not already a key of S. */
const ALIAS: Record<string, keyof typeof S> = {
  search_customers: 'customers', get_customer: 'customers', count_customers: 'customers', sales_actions: 'customers', list_quotes: 'quotes', list_tickets: 'tickets',
  list_orders: 'orders', get_order: 'orders', count_orders: 'orders', list_shipments: 'shipments', get_shipment: 'shipments', list_tasks: 'tasks', overdue_tasks: 'tasks',
  list_containers: 'containers', get_container: 'containers', containers_summary: 'containers', list_warehouse_receipts: 'warehouse', list_incomplete_goods: 'warehouse',
  list_consolidation_batches: 'warehouse', china_warehouse: 'warehouse', list_acd_certificates: 'acd', acd_certificates: 'acd', finance_report: 'finance', finance_home: 'finance',
  overdue_debts: 'debts', money_transfers: 'payments', trial_balance: 'accounts', account_balance: 'accounts', ledger: 'accounts', vouchers: 'accounts', order_profit: 'profit',
  my_sales_kpis: 'sales', team_sales_performance: 'sales', my_ops_indicators: 'ops', team_ops_performance: 'ops', staff_list: 'staff', employees: 'staff', employee_evaluation: 'evaluation',
  recent_activity: 'activity', what_needs_attention: 'attention', company_articles: 'articles', store_products: 'store', store_requests: 'store', container_prices: 'prices',
  exchange_rates: 'rates', expenses_and_revenues: 'expenses', supplier_payments: 'suppliers', credit_requests: 'credit',
};
const sourceOf = (k: string): Source => S[Object.hasOwn(ALIAS, k) ? ALIAS[k] : Object.hasOwn(S, k) ? (k as keyof typeof S) : 'other'];

const CSS = `
.fxl-shimmer { color: transparent; background: linear-gradient(100deg, var(--color-muted) 40%, var(--color-accent) 50%, var(--color-muted) 60%) 0 0 / 220% 100%; -webkit-background-clip: text; background-clip: text; animation: fxl-shimmer 2.6s linear infinite; }
.fxl-step { animation: fxl-step .32s cubic-bezier(.16,1,.3,1) both; }
@keyframes fxl-shimmer { from { background-position: 200% 0; } to { background-position: -20% 0; } }
@keyframes fxl-step { from { opacity: 0; transform: translateY(5px); } }
@media (prefers-reduced-motion: reduce) { .fxl-shimmer { animation: none; color: var(--color-muted); background: none; } .fxl-step { animation: none; } }
`;

/** `startedAt` is when the question was sent; `ms` is how long it took until the answer began (empty while working). */
export function Thinking({ locale, steps, working, startedAt, ms }: { locale: string; steps: Step[]; working: boolean; startedAt?: number; ms?: number }) {
  const t = dict(locale);
  const name = (k: string) => sourceOf(k)[locale !== 'ar' ? 1 : 0];
  const [toggled, setToggled] = useState<boolean | null>(null);
  const [live, setLive] = useState(0);
  useEffect(() => {
    if (!working || !startedAt) return;
    const id = setInterval(() => setLive(Date.now() - startedAt), 1000);
    return () => clearInterval(id);
  }, [working, startedAt]);
  if (!working && !steps.length) return null;

  const open = toggled ?? working;
  const now = steps.findLast((s) => s.s === 'run');
  const names = [...new Set(steps.filter((s) => s.s !== 'fail').map((s) => name(s.k)))];
  const title = working ? (now ? t.checking(name(now.k)) : t.thinking) : names.length ? t.checked(names.slice(0, 3), names.length - 3) : t.thought;
  const secs = Math.floor((working ? live : ms ?? 0) / 1000);

  return (
    <div className="w-full">
      <style href="fxl-assistant-thinking" precedence="medium">{CSS}</style>
      <button type="button" disabled={!steps.length} aria-expanded={steps.length ? open : undefined} onClick={() => setToggled(!open)}
        className="flex min-h-8 max-w-full items-center gap-2 rounded-xs text-start text-sm text-muted transition-colors enabled:hover:text-primary">
        <span role="status" className={cx('min-w-0 truncate', working && 'fxl-shimmer')}>{title}</span>
        {secs > 0 && <span className="shrink-0 text-xs tabular-nums">{t.seconds(secs)}</span>}
        {steps.length > 0 && <Icon name="chevron-down" size={14} className={cx('shrink-0 transition-transform duration-150', !open && 'rotate-90 rtl:-rotate-90')} />}
      </button>
      {steps.length > 0 && (
        <div className={cx('grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0')}>
          <ul className="min-h-0 overflow-hidden">
            {steps.map((s, i) => (
              <li key={s.i} className="fxl-step relative flex h-9 items-center gap-2 ps-8 text-sm">
                {/* the rail: one line down, a bend to each step */}
                <svg aria-hidden="true" width="24" height="36" viewBox="0 0 24 36" fill="none" className="absolute start-0 top-0 stroke-line rtl:-scale-x-100" strokeWidth="1.5">
                  <path d={`M8 0V12Q8 18 14 18H24${i < steps.length - 1 ? 'M8 11V36' : ''}`} />
                </svg>
                {working && s.s === 'run'
                  ? <span aria-hidden="true" className="mx-px size-3.5 shrink-0 animate-spin rounded-full border-2 border-line border-t-accent" />
                  : <Icon name={sourceOf(s.k)[2]} size={16} className="shrink-0 text-primary" />}
                <span className="shrink-0 text-ink">{name(s.k)}</span>
                {s.q && <bdi className="min-w-0 truncate rounded-xs bg-tint px-2 py-0.5 text-xs text-primary">{s.q}</bdi>}
                {s.s === 'fail' ? <span className="shrink-0 text-xs text-muted">{t.stepFailed}</span> : s.n !== undefined && <span className="shrink-0 text-xs text-muted">{t.found(s.n)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
