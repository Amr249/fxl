import 'server-only';
import { BASE, ksaDay, round2 } from './fx';
import { financeRepo } from './repo';

// Net profit of an operation (an order), in dollars:
//   its invoices that are neither void nor draft, at the rate of each invoice's day
//   minus its costs = approved expenses tied to the order
//                   + its share (by CBM, weight when no CBM) of approved expenses tied to its container(s)
//                   + supplier payments recorded as paid, at the rate of their day.
// When none of these costs exist, the cost typed by hand on the order (orders.cost_total, in the invoice currency) is used.

export type Load = { orderId: string; orderNo: string; customerId: string; customer: string; accountCode: string; cbm: number; weightKg: number };
export type SplitBasis = 'cbm' | 'weight' | 'equal';

/**
 * Each order's share (0..1) of a shared container: by volume when any volume is recorded, else by weight,
 * else equally. An order with several shipments in the container is one row.
 */
export function splitByLoad(loads: Load[]): { basis: SplitBasis; rows: (Load & { share: number })[] } {
  const by = new Map<string, Load>();
  for (const l of loads) {
    const cur = by.get(l.orderId);
    if (cur) { cur.cbm += l.cbm; cur.weightKg += l.weightKg; } else by.set(l.orderId, { ...l });
  }
  const rows = [...by.values()];
  const cbm = rows.reduce((a, r) => a + r.cbm, 0);
  const kg = rows.reduce((a, r) => a + r.weightKg, 0);
  const basis: SplitBasis = cbm > 0 ? 'cbm' : kg > 0 ? 'weight' : 'equal';
  return { basis, rows: rows.map((r) => ({ ...r, share: basis === 'cbm' ? r.cbm / cbm : basis === 'weight' ? r.weightKg / kg : 1 / rows.length })) };
}

/** Every saved rate, resolved in memory: the rate of the day, else the latest earlier one, else null. */
async function rateTable() {
  const by = new Map<string, { day: string; rate: number }[]>();
  for (const r of await financeRepo.allRates()) {
    const list = by.get(r.currency) ?? [];
    list.push({ day: r.day, rate: Number(r.rateUsd) });
    by.set(r.currency, list);
  }
  return (currency: string, day: string): number | null => {
    if (currency === BASE) return 1;
    const list = by.get(currency) ?? [];
    for (let i = list.length - 1; i >= 0; i--) if (list[i].day <= day) return list[i].rate > 0 ? list[i].rate : null;
    return null;
  };
}

export type CostSource = 'direct' | 'shared' | 'supplier' | 'manual';
export type CostLine = { source: CostSource; label: string; costType: string | null; day: string | null; usd: number | null; entryId?: string; share?: number };
export type ProfitInvoice = { id: string; invoiceNo: string; total: number; currency: string; issuedAt: Date; rate: number | null; usd: number | null };
export type OrderProfit = {
  orderId: string; orderNo: string; type: string; customerId: string; customer: string; accountCode: string;
  /** When the order was completed, else when its first invoice was issued. */
  date: Date | null;
  revenueUsd: number;
  costs: Record<CostSource, number>;
  costUsd: number;
  netUsd: number;
  /** Net profit as % of revenue; null without revenue. */
  marginPct: number | null;
  /** False when nothing at all is recorded as a cost (the net then equals the revenue). */
  hasCosts: boolean;
  /** True when an amount was left out because its currency has no rate for its day. */
  missingRate: boolean;
  invoiceCurrency: string | null;
  invoices: ProfitInvoice[];
  costLines: CostLine[];
};

type Head = { orderId: string; orderNo: string; type: string; costTotal: string | null; customerId: string; customer: string; accountCode: string; date: string | Date | null };

async function compute(heads: Head[]): Promise<OrderProfit[]> {
  if (!heads.length) return [];
  const ids = heads.map((h) => h.orderId);
  const [rate, invoices, direct, links, supplier] = await Promise.all([
    rateTable(), financeRepo.invoicesFor(ids), financeRepo.approvedOrderCosts(ids), financeRepo.containersOfOrders(ids), financeRepo.supplierPaid(ids),
  ]);
  const containerIds = [...new Set(links.map((l) => l.containerId!))];
  const [shared, loads] = await Promise.all([financeRepo.approvedContainerCosts(containerIds), financeRepo.containerLoads(containerIds)]);
  const containerTotal = new Map<string, number>();
  for (const e of shared) containerTotal.set(e.containerId!, (containerTotal.get(e.containerId!) ?? 0) + Number(e.amountUsd));
  const shares = new Map<string, Map<string, number>>(); // container → order → share
  for (const c of containerIds) shares.set(c, new Map(splitByLoad(loads.filter((l) => l.containerId === c)).rows.map((r) => [r.orderId, r.share])));

  return heads.map((h) => {
    let missingRate = false;
    const inv: ProfitInvoice[] = invoices.filter((i) => i.orderId === h.orderId).map((i) => {
      const r = rate(i.currency, ksaDay(i.issuedAt));
      if (r === null) missingRate = true;
      return { id: i.id, invoiceNo: i.invoiceNo, total: Number(i.total), currency: i.currency, issuedAt: i.issuedAt, rate: r, usd: r === null ? null : round2(Number(i.total) * r) };
    });
    const lines: CostLine[] = [];
    for (const e of direct) if (e.orderId === h.orderId) lines.push({ source: 'direct', label: e.entryNo, costType: e.costType, day: e.day, usd: Number(e.amountUsd), entryId: e.id });
    for (const l of links) {
      if (l.orderId !== h.orderId || !containerTotal.has(l.containerId!)) continue;
      const share = shares.get(l.containerId!)?.get(h.orderId) ?? 0;
      lines.push({ source: 'shared', label: l.number, costType: null, day: null, usd: round2(containerTotal.get(l.containerId!)! * share), share });
    }
    for (const p of supplier) {
      if (p.orderId !== h.orderId) continue;
      const day = ksaDay(p.paidAt);
      const r = rate(p.currency, day);
      if (r === null) missingRate = true;
      lines.push({ source: 'supplier', label: p.reference || `#${p.id}`, costType: null, day, usd: r === null ? null : round2(Number(p.amount) * r) });
    }
    const first = inv[0];
    if (!lines.length && h.costTotal !== null && first) { // nothing recorded by the accountant: the cost typed on the order
      if (first.rate === null) missingRate = true;
      lines.push({ source: 'manual', label: h.orderNo, costType: null, day: ksaDay(first.issuedAt), usd: first.rate === null ? null : round2(Number(h.costTotal) * first.rate) });
    }
    const costs: Record<CostSource, number> = { direct: 0, shared: 0, supplier: 0, manual: 0 };
    for (const l of lines) costs[l.source] = round2(costs[l.source] + (l.usd ?? 0));
    const revenueUsd = round2(inv.reduce((a, i) => a + (i.usd ?? 0), 0));
    const costUsd = round2(costs.direct + costs.shared + costs.supplier + costs.manual);
    const netUsd = round2(revenueUsd - costUsd);
    return {
      orderId: h.orderId, orderNo: h.orderNo, type: h.type, customerId: h.customerId, customer: h.customer, accountCode: h.accountCode,
      date: h.date ? new Date(h.date) : null, revenueUsd, costs, costUsd, netUsd,
      marginPct: revenueUsd > 0 ? round2((netUsd / revenueUsd) * 100) : null,
      hasCosts: lines.length > 0, missingRate, invoiceCurrency: first?.currency ?? null, invoices: inv, costLines: lines,
    };
  });
}

/** Profit of one order in dollars, with its invoices and cost lines. Null when the order does not exist. */
export async function orderProfit(orderId: string): Promise<OrderProfit | null> {
  const [p] = await compute(await financeRepo.opOrdersByIds([orderId]));
  return p ?? null;
}

/**
 * Profit of every order that has an issued invoice and whose date (completed, else first invoice) falls in the range:
 * `from` included, `to` excluded. Newest first. Optional filters: order type, search on customer / account code / order number.
 */
export async function profitRows(range: { from: Date; to: Date }, opts: { type?: string; q?: string } = {}): Promise<OrderProfit[]> {
  return compute(await financeRepo.opOrders(range, opts));
}

export type ProfitTotals = { count: number; revenueUsd: number; costUsd: number; netUsd: number; marginPct: number | null; costs: Record<CostSource, number>; missingRate: boolean };
export function profitTotals(rows: OrderProfit[]): ProfitTotals {
  const t: ProfitTotals = { count: rows.length, revenueUsd: 0, costUsd: 0, netUsd: 0, marginPct: null, costs: { direct: 0, shared: 0, supplier: 0, manual: 0 }, missingRate: false };
  for (const r of rows) {
    t.revenueUsd = round2(t.revenueUsd + r.revenueUsd);
    t.costUsd = round2(t.costUsd + r.costUsd);
    for (const k of Object.keys(t.costs) as CostSource[]) t.costs[k] = round2(t.costs[k] + r.costs[k]);
    t.missingRate ||= r.missingRate;
  }
  t.netUsd = round2(t.revenueUsd - t.costUsd);
  t.marginPct = t.revenueUsd > 0 ? round2((t.netUsd / t.revenueUsd) * 100) : null;
  return t;
}

/**
 * For the sales commission: the costs the accountant recorded for each order (entries, container share, supplier payments),
 * converted to the given currency at the rate of the given Saudi day. An order is left out when it has no recorded cost
 * or when a rate is missing, so the caller keeps its own behaviour for it.
 */
export async function realCostsIn(items: { orderId: string; currency: string; day: string }[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!items.length) return out;
  const [rate, rows] = await Promise.all([rateTable(), compute(await financeRepo.opOrdersByIds([...new Set(items.map((i) => i.orderId))]))]);
  const by = new Map(rows.map((r) => [r.orderId, r]));
  for (const i of items) {
    const p = by.get(i.orderId);
    if (!p || p.missingRate || !p.costLines.some((l) => l.source !== 'manual')) continue;
    const r = rate(i.currency, i.day);
    if (r === null) continue;
    out.set(i.orderId, round2((p.costs.direct + p.costs.shared + p.costs.supplier) / r));
  }
  return out;
}
