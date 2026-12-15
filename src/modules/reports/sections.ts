import { fmtDate } from '@/lib/format';
import { monthLabel } from '@/modules/performance/period';
import { dict } from './i18n';
import type { Amount, FinanceReport } from './service';

// One description of a report as headline numbers and tables, read by the page, the print view and the Excel export.

export type Cell = string | number | null;
export type Section = { key: string; title: string; cols: { label: string; type: 'text' | 'money' | 'int' }[]; rows: Cell[][] };
export type Headline = { key: string; label: string; usd: number; amount?: Amount; note?: string };

const weekday = (day: string, locale: string) =>
  new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** "الخميس، 10 ديسمبر 2026", "6 ديسمبر 2026 – 12 ديسمبر 2026", "ديسمبر 2026" or "2026". */
export function periodLabel(r: Pick<FinanceReport, 'kind' | 'from' | 'to'>, locale: string) {
  if (r.kind === 'daily') return `${weekday(r.from, locale)}${locale === 'en' ? ', ' : '، '}${fmtDate(r.from, locale)}`;
  if (r.kind === 'weekly') return `${fmtDate(r.from, locale)} – ${fmtDate(r.to, locale)}`;
  if (r.kind === 'monthly') return monthLabel(r.from.slice(0, 7), locale);
  return r.from.slice(0, 4);
}

/** The numbers each report leads with. */
export function headlines(r: FinanceReport, locale: string): Headline[] {
  const d = dict(locale);
  const t = r.totals;
  const revenues: Headline = { key: 'revenues', label: d.revenues, usd: t.revenues, amount: t.sales, note: t.otherRevenue ? `${d.otherRevenue}: ${money(t.otherRevenue)}` : undefined };
  const expenses: Headline = { key: 'expenses', label: d.expenses, usd: t.expenses };
  if (r.kind === 'daily') return [
    revenues, expenses,
    { key: 'received', label: d.received, usd: t.received.usd, amount: t.received },
    { key: 'remaining', label: d.remaining, usd: t.remaining.usd, amount: t.remaining },
  ];
  if (r.kind === 'weekly') return [
    { key: 'sales', label: d.sales, usd: t.sales.usd, amount: t.sales, note: `${t.salesCount} ${d.invoicesCount}` },
    { ...expenses, label: d.totalExpenses },
    { key: 'profit', label: d.profit, usd: t.profit },
    { key: 'overdue', label: d.overdue, usd: t.overdue.usd, amount: t.overdue, note: `${t.overdueCount} ${d.invoicesCount}` },
  ];
  return [revenues, expenses, { key: 'profit', label: d.netProfit, usd: t.profit }];
}

export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "SAR 1,500.00 · CNY 200.00" for the currencies other than the dollar; the ones without a rate are marked. */
export function currencyNote(a: Amount | undefined, locale: string) {
  if (!a) return '';
  const d = dict(locale);
  const lost = new Set(a.unconverted.map((u) => u.currency));
  return a.byCurrency.filter((c) => c.currency !== 'USD' || lost.size > 0)
    .map((c) => `${c.currency} ${money(c.amount)}${lost.has(c.currency) ? ` (${d.notConverted})` : ''}`).join(' · ');
}

export function reportSections(r: FinanceReport, locale: string): Section[] {
  const d = dict(locale);
  const t = r.totals;
  const en = locale === 'en';
  const name = (c: { nameAr: string; nameEn: string } | null) => (c && (en ? c.nameEn : c.nameAr)) || d.noCategory;
  const usdOr = (v: number | null): Cell => v ?? d.notConverted;
  const text = (label: string) => ({ label, type: 'text' as const });
  const usd = (label: string) => ({ label, type: 'money' as const });
  const out: Section[] = [];

  out.push({
    key: 'summary', title: d.sections.summary, cols: [text(d.col.item), usd(d.col.amountUsd)],
    rows: [
      [d.sales, t.sales.usd], [d.otherRevenue, t.otherRevenue], [d.revenues, t.revenues], [d.expenses, t.expenses],
      [r.kind === 'monthly' || r.kind === 'yearly' ? d.netProfit : d.profit, t.profit],
      [d.received, t.received.usd], [d.remaining, t.remaining.usd], [d.overdue, t.overdue.usd],
    ],
  });

  const perCurrency = ([[d.sales, t.sales], [d.received, t.received], [d.remaining, t.remaining], [d.overdue, t.overdue]] as [string, Amount][])
    .flatMap(([label, a]) => {
      const lost = new Map(a.unconverted.map((u) => [u.currency, u.amount]));
      // A currency that had a rate on some days only: the unconverted part gets its own line.
      return a.byCurrency.flatMap((c): Cell[][] => {
        const miss = lost.get(c.currency) ?? 0;
        const okPart = Math.round((c.amount - miss) * 100) / 100;
        return [...(okPart > 0 || !miss ? [[label, c.currency, okPart, d.converted]] : []), ...(miss ? [[label, c.currency, miss, d.notConverted]] : [])];
      });
    });
  if (perCurrency.length) out.push({ key: 'currencies', title: d.sections.currencies, cols: [text(d.col.item), text(d.col.currency), usd(d.col.amount), text(d.col.state)], rows: perCurrency });

  if (r.buckets.length) {
    const label = (b: { from: string; to: string }) =>
      r.kind === 'weekly' ? `${weekday(b.from, locale)} ${fmtDate(b.from, locale)}`
        : r.kind === 'monthly' ? (b.from === b.to ? fmtDate(b.from, locale) : `${fmtDate(b.from, locale)} – ${fmtDate(b.to, locale)}`)
          : monthLabel(b.from.slice(0, 7), locale);
    out.push({
      key: 'breakdown', title: r.kind === 'weekly' ? d.sections.byDay : r.kind === 'monthly' ? d.sections.byWeek : d.sections.byMonth,
      cols: [text(d.col.period), usd(d.sales), usd(d.otherRevenue), usd(d.revenues), usd(d.expenses), usd(r.kind === 'weekly' ? d.profit : d.netProfit), usd(d.received)],
      rows: r.buckets.map((b) => [label(b), b.sales, b.otherRevenue, b.revenues, b.expenses, b.profit, b.received]),
    });
  }

  if (r.expenseCategories.length) out.push({
    key: 'expenseCats', title: d.sections.expenseCats, cols: [text(d.col.category), usd(d.col.amountUsd)],
    rows: r.expenseCategories.map((c) => [name(c.id === null ? null : c), c.usd]),
  });

  if (r.salesByKind.length || r.revenueCategories.length) out.push({
    key: 'revenueSources', title: d.sections.revenueSources, cols: [text(d.col.source), { label: d.col.count, type: 'int' }, usd(d.col.amountUsd)],
    rows: [
      ...r.salesByKind.map((k): Cell[] => [d.invoiceKind[k.kind] ?? k.kind, k.count, k.amount.usd]),
      ...r.revenueCategories.map((c): Cell[] => [name(c.id === null ? null : c), null, c.usd]),
    ],
  });

  if (r.kind === 'daily') {
    out.push({
      key: 'invoices', title: d.sections.invoices,
      cols: [text(d.col.invoiceNo), text(d.col.customer), text(d.col.kind), text(d.col.status), text(d.col.currency), usd(d.col.amount), usd(d.col.amountUsd)],
      rows: r.invoices.map((i) => [i.invoiceNo, i.customer, d.invoiceKind[i.kind] ?? i.kind, d.invoiceStatus[i.status] ?? i.status, i.currency, i.total, usdOr(i.usd)]),
    });
    out.push({
      key: 'payments', title: d.sections.payments,
      cols: [text(d.col.invoiceNo), text(d.col.customer), text(d.col.method), text(d.col.currency), usd(d.col.amount), usd(d.col.amountUsd)],
      rows: r.payments.map((p) => [p.invoiceNo, p.customer, d.method[p.method] ?? p.method, p.currency, p.amount, usdOr(p.usd)]),
    });
    out.push({
      key: 'entries', title: d.sections.entries,
      cols: [text(d.col.entryNo), text(d.col.kind), text(d.col.category), text(d.col.description), text(d.col.party), text(d.col.currency), usd(d.col.amount), usd(d.col.amountUsd)],
      rows: r.entries.map((e) => [e.entryNo, d.entryKind[e.kind] ?? e.kind, name(e.category), e.description, e.party, e.currency, e.amount, e.usd]),
    });
  }
  return out;
}
