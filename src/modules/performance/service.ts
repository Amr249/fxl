import 'server-only';
import { ksaDay } from '@/modules/finance/fx';
import { realCostsIn } from '@/modules/finance/profit';
import { periodRange, type Range } from './period';
import { perfRepo } from './repo';

/** Amounts per currency: currencies are never added together. */
export type Sums = Record<string, number>;
export type Kpi = { newCustomers: number; replied: number; quotes: number; followUps: number; serious: number; confirmed: number; sales: Sums };
export const KPI_COUNTS = ['newCustomers', 'replied', 'quotes', 'followUps', 'serious', 'confirmed'] as const;

const round2 = (n: number) => Math.round(n * 100) / 100;
const emptyKpi = (): Kpi => ({ newCustomers: 0, replied: 0, quotes: 0, followUps: 0, serious: 0, confirmed: 0, sales: {} });
export const addSum = (to: Sums, currency: string, n: number) => { to[currency] = round2((to[currency] ?? 0) + n); };

/** Sales manager: management, or a sales employee marked as team lead. */
export const canSeeTeam = (me: { role: string; teamLead: boolean }) => me.role === 'admin' || (me.role === 'support' && me.teamLead);

/** The seven figures of each given employee for the period: four grouped queries, whatever the number of employees. */
export async function kpisFor(staffIds: string[], r: Range): Promise<Map<string, Kpi>> {
  const out = new Map(staffIds.map((id) => [id, emptyKpi()]));
  if (!staffIds.length) return out;
  const [created, events, sent, confirmed] = await Promise.all([
    perfRepo.newCustomers(r, staffIds), perfRepo.events(r, staffIds), perfRepo.quotesSent(r, staffIds), perfRepo.confirmed(r, staffIds),
  ]);
  const at = (id: string | null) => (id ? out.get(id) : undefined);
  for (const x of created) { const k = at(x.staffId); if (k) k.newCustomers = x.n; }
  for (const x of events) { const k = at(x.staffId); if (k) { k.replied = x.replied; k.followUps = x.followUps; k.serious = x.serious; } }
  for (const x of sent) { const k = at(x.staffId); if (k) k.quotes = x.n; }
  for (const x of confirmed) { const k = at(x.staffId); if (k) { k.confirmed += x.n; addSum(k.sales, x.currency, Number(x.total)); } }
  return out;
}

export async function myKpis(staffId: string, r: Range) {
  return (await kpisFor([staffId], r)).get(staffId)!;
}
export const todayKpis = (staffId: string) => myKpis(staffId, periodRange('today'));

export function sumKpis(list: Kpi[]): Kpi {
  const t = emptyKpi();
  for (const k of list) {
    for (const f of KPI_COUNTS) t[f] += k[f];
    for (const [c, n] of Object.entries(k.sales)) addSum(t.sales, c, n);
  }
  return t;
}

// ---------------------------------------------------------------- commission

export type CommissionRow = {
  orderId: string; orderNo: string; customer: string; ownerId: string; completedAt: Date;
  currency: string | null; invoiceTotal: number | null; paid: boolean;
  cost: number | null; // null = not recorded yet
  net: number | null; commission: number;
};
export type CommissionTotals = Record<string, { invoice: number; cost: number; net: number; commission: number }>;

/**
 * Commission = the employee's rate (% of net profit) on each completed order of their customers.
 * Net profit = invoice total − direct costs. No cost recorded yet, no invoice, or a loss: commission 0.
 */
export async function commissionFor(staff: { id: string; commissionRate: string }[], r: Range) {
  const rate = new Map(staff.map((u) => [u.id, Number(u.commissionRate)]));
  const found = staff.length ? await perfRepo.completedOrders(r, staff.map((u) => u.id)) : [];
  const byOrder = new Map<string, CommissionRow>();
  for (const x of found) {
    if (!x.ownerId) continue;
    const row = byOrder.get(x.orderId);
    if (row) { // a second invoice of the same order in the same currency
      if (x.invoiceTotal !== null && x.currency === row.currency) { row.invoiceTotal = round2((row.invoiceTotal ?? 0) + Number(x.invoiceTotal)); row.paid = row.paid && x.invoiceStatus === 'paid'; }
      continue;
    }
    byOrder.set(x.orderId, {
      orderId: x.orderId, orderNo: x.orderNo, customer: x.customer, ownerId: x.ownerId, completedAt: new Date(x.completedAt),
      currency: x.currency, invoiceTotal: x.invoiceTotal === null ? null : Number(x.invoiceTotal), paid: x.invoiceStatus === 'paid',
      cost: x.costTotal === null ? null : Number(x.costTotal), net: null, commission: 0,
    });
  }
  const rows = [...byOrder.values()];
  // No cost typed on the order: use what the accountant recorded for it (expenses, container share, supplier payments),
  // in the invoice currency. Nothing recorded or a rate missing: the cost stays empty and the commission 0, as before.
  const noCost = rows.filter((x) => x.cost === null && x.invoiceTotal !== null && x.currency);
  if (noCost.length) {
    const real = await realCostsIn(noCost.map((x) => ({ orderId: x.orderId, currency: x.currency!, day: ksaDay(x.completedAt) })))
      .catch((e) => { console.error('[performance] real costs', e); return new Map<string, number>(); });
    for (const x of noCost) { const c = real.get(x.orderId); if (c !== undefined) x.cost = c; }
  }
  const totals: CommissionTotals = {};
  const perStaff = new Map<string, Sums>(staff.map((u) => [u.id, {}]));
  for (const x of rows) {
    if (x.invoiceTotal === null || !x.currency) continue;
    const t = (totals[x.currency] ??= { invoice: 0, cost: 0, net: 0, commission: 0 });
    t.invoice = round2(t.invoice + x.invoiceTotal);
    if (x.cost === null) continue;
    x.net = round2(x.invoiceTotal - x.cost);
    x.commission = Math.max(0, round2((x.net * (rate.get(x.ownerId) ?? 0)) / 100));
    t.cost = round2(t.cost + x.cost);
    t.net = round2(t.net + x.net);
    t.commission = round2(t.commission + x.commission);
    addSum(perStaff.get(x.ownerId)!, x.currency, x.commission);
  }
  return { rows, totals, perStaff };
}

/** One row per active sales employee: the seven figures of the period and the commission of the month. */
export async function teamPerformance(period: Range, month: Range) {
  const staff = await perfRepo.salesStaff();
  const [kpis, com] = await Promise.all([kpisFor(staff.map((u) => u.id), period), commissionFor(staff, month)]);
  const rows = staff.map((u) => ({ id: u.id, name: u.name, kpi: kpis.get(u.id)!, commission: com.perStaff.get(u.id) ?? {} }));
  const commission: Sums = {};
  for (const x of rows) for (const [c, n] of Object.entries(x.commission)) addSum(commission, c, n);
  return { rows, total: { kpi: sumKpis(rows.map((x) => x.kpi)), commission } };
}
