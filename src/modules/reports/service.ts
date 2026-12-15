import 'server-only';
import { BASE, ksaDay, round2 } from '@/modules/finance/fx';
import { reportsRepo } from './repo';

// The accountant's reports. The books are in US dollars: every total is in dollars, converted with the rate of the
// document's own day, and also shown per currency. An amount whose currency has no rate yet is never dropped:
// it stays out of the dollar total and is listed as "not converted".

export const REPORT_KINDS = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const isReportKind = (v: unknown): v is ReportKind => (REPORT_KINDS as readonly unknown[]).includes(v);

export type CurrencyAmount = { currency: string; amount: number };
/** A total: dollars of what could be converted, every currency as it is, and what had no rate. */
export type Amount = { usd: number; byCurrency: CurrencyAmount[]; unconverted: CurrencyAmount[] };

// ---- days (Saudi calendar days as YYYY-MM-DD) ----
const DAY = 86_400_000;
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const dayStr = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => dayStr(ms(day) + n * DAY);
/** Saudi midnight that starts the day, as a real instant (UTC+3, no DST). */
const startOf = (day: string) => new Date(ms(day) - 3 * 3_600_000);

/** Reads the `day` query value: a day, a month (YYYY-MM) or a year (YYYY). Anything else is today in Saudi time. */
export function parseAnchor(v: unknown): string {
  const t = typeof v === 'string' ? v.trim() : '';
  const full = /^\d{4}$/.test(t) ? `${t}-01-01` : /^\d{4}-(0[1-9]|1[0-2])$/.test(t) ? `${t}-01` : t;
  return /^\d{4}-\d{2}-\d{2}$/.test(full) && !Number.isNaN(ms(full)) && dayStr(ms(full)) === full ? full : ksaDay();
}

/** First and last day (both included) of the period that holds `anchor`. Weeks start on Sunday. */
export function periodOf(kind: ReportKind, anchor: string): { from: string; to: string } {
  const [y, m] = [Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7))];
  if (kind === 'daily') return { from: anchor, to: anchor };
  if (kind === 'weekly') {
    const from = addDays(anchor, -new Date(ms(anchor)).getUTCDay());
    return { from, to: addDays(from, 6) };
  }
  if (kind === 'monthly') return { from: dayStr(Date.UTC(y, m - 1, 1)), to: dayStr(Date.UTC(y, m, 0)) };
  return { from: `${anchor.slice(0, 4)}-01-01`, to: `${anchor.slice(0, 4)}-12-31` };
}

function neighbours(kind: ReportKind, from: string) {
  const [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))];
  if (kind === 'daily') return { prev: addDays(from, -1), next: addDays(from, 1) };
  if (kind === 'weekly') return { prev: addDays(from, -7), next: addDays(from, 7) };
  if (kind === 'monthly') return { prev: dayStr(Date.UTC(y, m - 2, 1)), next: dayStr(Date.UTC(y, m, 1)) };
  return { prev: `${y - 1}-01-01`, next: `${y + 1}-01-01` };
}

/** The rows of the breakdown: days of a week, weeks of a month (cut at the month's edges), months of a year. */
function bucketsOf(kind: ReportKind, from: string, to: string): { from: string; to: string }[] {
  if (kind === 'daily') return [];
  if (kind === 'weekly') return Array.from({ length: 7 }, (_, i) => ({ from: addDays(from, i), to: addDays(from, i) }));
  if (kind === 'monthly') {
    const out: { from: string; to: string }[] = [];
    for (let d = from; d <= to;) {
      const sat = addDays(d, 6 - new Date(ms(d)).getUTCDay());
      const end = sat < to ? sat : to;
      out.push({ from: d, to: end });
      d = addDays(end, 1);
    }
    return out;
  }
  const y = Number(from.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => ({ from: dayStr(Date.UTC(y, i, 1)), to: dayStr(Date.UTC(y, i + 1, 0)) }));
}

// ---- conversion ----
type RateRow = { day: string; currency: string; rate: number };
/**
 * Same rule as `rateOn` in finance/fx.ts (the rate entered for the day, else the latest earlier one; null when none),
 * answered from one read of the rates table so a yearly report does not ask the database once per day.
 */
export function rateBook(rows: RateRow[]) {
  const by = new Map<string, RateRow[]>();
  for (const r of rows) (by.get(r.currency) ?? by.set(r.currency, []).get(r.currency)!).push(r);
  for (const list of by.values()) list.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return (currency: string, day: string): number | null => {
    if (currency === BASE) return 1;
    const list = by.get(currency);
    if (!list) return null;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].day <= day) return list[i].rate > 0 ? list[i].rate : null;
    return null;
  };
}
type Rate = ReturnType<typeof rateBook>;

/** Adds amounts of several currencies and days into one `Amount`. */
export function tally(rate: Rate) {
  let usd = 0;
  const all = new Map<string, number>();
  const lost = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  const list = (m: Map<string, number>) => [...m].map(([currency, amount]) => ({ currency, amount: round2(amount) })).sort((a, b) => a.currency.localeCompare(b.currency));
  return {
    add(currency: string, amount: number, day: string) {
      bump(all, currency, amount);
      const r = rate(currency, day);
      if (r === null) bump(lost, currency, amount);
      else usd += amount * r;
    },
    done: (): Amount => ({ usd: round2(usd), byCurrency: list(all), unconverted: list(lost) }),
  };
}

// ---- the report ----
export type ReportBucket = { from: string; to: string; sales: number; otherRevenue: number; revenues: number; expenses: number; profit: number; received: number };
export type CategoryLine = { id: number | null; nameAr: string; nameEn: string; usd: number };
export type FinanceReport = {
  kind: ReportKind; anchor: string; from: string; to: string; prev: string; next: string;
  totals: {
    sales: Amount; salesCount: number;
    otherRevenue: number; // approved revenue entries, dollars
    revenues: number; expenses: number; profit: number; // dollars
    received: Amount; receivedCount: number;
    remaining: Amount; remainingCount: number; // open invoices at the end of the period
    overdue: Amount; overdueCount: number; // the part of it past its due date
  };
  /** Currencies that had no rate for at least one document of the report. */
  missingRates: string[];
  buckets: ReportBucket[];
  salesByKind: { kind: string; count: number; amount: Amount }[];
  revenueCategories: CategoryLine[];
  expenseCategories: CategoryLine[];
  /** Daily report only. `usd` is null when the currency had no rate that day. */
  invoices: { id: string; invoiceNo: string; customer: string; kind: string; status: string; currency: string; total: number; usd: number | null }[];
  payments: { id: string; invoiceNo: string; customer: string; method: string; currency: string; amount: number; usd: number | null }[];
  entries: { id: string; entryNo: string; kind: string; category: { nameAr: string; nameEn: string } | null; description: string; party: string | null; currency: string; amount: number; usd: number }[];
};

export async function financeReport(kind: ReportKind, anchorDay: string): Promise<FinanceReport> {
  const anchor = parseAnchor(anchorDay);
  const { from, to } = periodOf(kind, anchor);
  const [start, end, now] = [startOf(from), startOf(addDays(to, 1)), new Date()];
  const daily = kind === 'daily';
  const [rates, sales, received, entries, cats, open, invoices, payments, entryRows] = await Promise.all([
    reportsRepo.rates(), reportsRepo.sales(start, end), reportsRepo.received(start, end), reportsRepo.entries(from, to), reportsRepo.categories(),
    reportsRepo.openBalances(end, end < now ? end : now), // a period still running: overdue as of this moment
    daily ? reportsRepo.invoiceList(start, end) : [], daily ? reportsRepo.paymentList(start, end) : [], daily ? reportsRepo.entryList(from, to) : [],
  ]);
  const rate = rateBook(rates);
  const usdOf = (currency: string, amount: number, day: string) => { const r = rate(currency, day); return r === null ? null : round2(amount * r); };
  const sum = (rows: { usd: number }[]) => round2(rows.reduce((a, r) => a + r.usd, 0));
  const within = (b: { from: string; to: string }) => (r: { day: string }) => r.day >= b.from && r.day <= b.to;
  const amountOf = (rows: { currency: string; amount: number; day: string }[]) => { const t = tally(rate); rows.forEach((r) => t.add(r.currency, r.amount, r.day)); return t.done(); };
  const count = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0);

  const revenueEntries = entries.filter((e) => e.kind === 'revenue');
  const expenseEntries = entries.filter((e) => e.kind === 'expense');
  const salesTotal = amountOf(sales);
  const otherRevenue = sum(revenueEntries);
  const revenues = round2(salesTotal.usd + otherRevenue);
  const expenses = sum(expenseEntries);
  const receivedTotal = amountOf(received);
  const remaining = amountOf(open);
  const overdueRows = open.filter((r) => r.overdue);
  const overdue = amountOf(overdueRows);

  const catName = new Map(cats.map((c) => [c.id, c]));
  const byCategory = (rows: typeof entries): CategoryLine[] => {
    const m = new Map<number | null, number>();
    for (const r of rows) m.set(r.categoryId, (m.get(r.categoryId) ?? 0) + r.usd);
    return [...m].map(([id, usd]) => {
      const c = id === null ? undefined : catName.get(id);
      return { id, nameAr: c?.nameAr ?? '', nameEn: c?.nameEn ?? '', usd: round2(usd) };
    }).sort((a, b) => b.usd - a.usd);
  };

  const buckets = bucketsOf(kind, from, to).map((b): ReportBucket => {
    const [s, o, x, r] = [amountOf(sales.filter(within(b))).usd, sum(revenueEntries.filter(within(b))), sum(expenseEntries.filter(within(b))), amountOf(received.filter(within(b))).usd];
    return { ...b, sales: s, otherRevenue: o, revenues: round2(s + o), expenses: x, profit: round2(s + o - x), received: r };
  });

  const missing = new Set([salesTotal, receivedTotal, remaining].flatMap((a) => a.unconverted.map((u) => u.currency)));
  return {
    kind, anchor, from, to, ...neighbours(kind, from),
    totals: {
      sales: salesTotal, salesCount: count(sales), otherRevenue, revenues, expenses, profit: round2(revenues - expenses),
      received: receivedTotal, receivedCount: count(received),
      remaining, remainingCount: count(open), overdue, overdueCount: count(overdueRows),
    },
    missingRates: [...missing].sort(),
    buckets,
    salesByKind: [...new Set(sales.map((r) => r.kind))].sort().map((k) => {
      const rows = sales.filter((r) => r.kind === k);
      return { kind: k, count: count(rows), amount: amountOf(rows) };
    }),
    revenueCategories: byCategory(revenueEntries),
    expenseCategories: byCategory(expenseEntries),
    invoices: invoices.map((i) => ({ id: i.id, invoiceNo: i.invoiceNo, customer: i.customer, kind: i.kind, status: i.status, currency: i.currency, total: i.total, usd: usdOf(i.currency, i.total, from) })),
    payments: payments.map((p) => ({ ...p, usd: usdOf(p.currency, p.amount, from) })),
    entries: entryRows.map((e) => {
      const c = e.categoryId === null ? undefined : catName.get(e.categoryId);
      return { id: e.id, entryNo: e.entryNo, kind: e.kind, category: c ? { nameAr: c.nameAr, nameEn: c.nameEn } : null, description: e.description, party: e.party, currency: e.currency, amount: e.amount, usd: e.usd };
    }),
  };
}
