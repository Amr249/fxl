import { fill, getDict, pick } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { Alert, ButtonLink, Card, cx, Icon, Money, StatusBadge, Timeline, TextLink } from '@/ui';
import { QuoteResponse } from './forms';
import { dict } from './i18n';
import type { QuoteWithLines } from './repo';
import { quoteState, unpackReason } from './service';

/** Validity dates are end-of-day in Saudi time, so they are always shown in that timezone. */
export function fmtValid(d: Date | null | undefined, locale: string) {
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale !== 'ar' ? 'en-GB' : 'ar-u-nu-latn-ca-gregory', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Riyadh' }).format(d);
}

const STEPS = ['draft', 'awaiting_pricing', 'under_review', 'quote_ready', 'accepted', 'processing', 'completed'] as const;
/** Where an order status sits on the 7-step strip. */
const STEP_OF: Record<string, number> = { draft: 0, awaiting_pricing: 1, under_review: 2, needs_action: 2, quote_ready: 3, rejected: 3, accepted: 4, processing: 5, completed: 6 };

/**
 * Order progress as a line of points that runs in the reading direction (right to left in Arabic):
 * finished steps purple with a check and a purple line to the next, the current step orange, later steps grey.
 * Phones see the current step + a bar.
 */
export function ProgressStrip({ status, locale }: { status: string; locale: string }) {
  const t = dict(locale);
  const cur = STEP_OF[status] ?? -1;
  const p = (n: number) => String(n).padStart(2, '0');
  const done = status === 'completed';
  const reached = (i: number) => done || i <= cur;
  return (
    <div className="rounded-xs bg-white p-[5px]" aria-label={t.progress}>
      <ol className="hidden grid-cols-7 px-2 pt-6 pb-5 md:grid">
        {STEPS.map((k, i) => {
          const state = done || i < cur ? 'done' : i === cur ? 'current' : 'next';
          return (
            <li key={k} aria-current={state === 'current' ? 'step' : undefined} className="flex flex-col items-center gap-3 text-center">
              <div className="relative flex h-9 w-full items-center justify-center">
                {/* the line: half towards the previous step, half towards the next one */}
                {i > 0 && <span className={cx('absolute start-0 top-1/2 h-[3px] w-1/2 -translate-y-1/2', reached(i) ? 'bg-primary' : 'bg-line')} />}
                {i < STEPS.length - 1 && <span className={cx('absolute end-0 top-1/2 h-[3px] w-1/2 -translate-y-1/2', reached(i + 1) ? 'bg-primary' : 'bg-line')} />}
                <span className={cx('relative z-10 grid size-9 place-items-center rounded-full text-xs tabular-nums',
                  state === 'done' ? 'bg-primary text-white'
                    : state === 'current' ? 'bg-accent text-white ring-4 ring-accent/20'
                      : 'border-2 border-line bg-white text-muted')}>
                  {state === 'done' ? <Icon name="check" size={16} /> : <span dir="ltr">{i + 1}</span>}
                </span>
              </div>
              <span className={cx('px-1 text-sm leading-snug', state === 'current' ? 'text-ink' : state === 'done' ? 'text-body' : 'text-muted')}>{t.steps[k]}</span>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-col gap-3 p-3 md:hidden">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] text-ink">{cur >= 0 ? t.steps[STEPS[cur]] : ''}</span>
          {cur >= 0 && <span className="text-lg" dir="ltr"><span className="text-accent">{p(cur + 1)}</span><span className="text-muted"> / {p(STEPS.length)}</span></span>}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {STEPS.map((k, i) => <span key={k} className={cx('h-1.5 rounded-xs', done || i < cur ? 'bg-primary' : i === cur ? 'bg-accent' : 'bg-bg')} />)}
        </div>
      </div>
    </div>
  );
}

type HistoryRow = { id: number; toStatus: string; actor: string; note: string | null; createdAt: Date };

export function StatusHistory({ rows, locale, staff }: { rows: HistoryRow[]; locale: string; staff?: boolean }) {
  const g = getDict(locale);
  const t = dict(locale);
  if (!rows.length) return <p className="text-sm text-muted">{t.noHistory}</p>;
  const st = g.orders.status as Record<string, string>;
  const actor = staff
    ? ({ customer: pick(locale, 'العميل', 'Customer', '客户'), staff: pick(locale, 'فريق فليكس', 'FXL team', 'FXL 团队'), system: g.orders.actor.system } as Record<string, string>)
    : (g.orders.actor as Record<string, string>);
  const reasons = t.reasons as Record<string, string>;
  const noteOf = (h: HistoryRow) => {
    if (!h.note) return undefined;
    if (h.toStatus !== 'rejected') return h.note;
    const r = unpackReason(h.note);
    return r?.code ? [reasons[r.code], r.text].filter(Boolean).join(' — ') : h.note;
  };
  const list = [...rows].reverse();
  return (
    <Timeline items={list.map((h, i) => ({
      title: st[h.toStatus] ?? h.toStatus,
      meta: `${actor[h.actor] ?? h.actor} · ${fmtDate(h.createdAt, locale, true)}`,
      note: noteOf(h),
      current: i === 0,
    }))} />
  );
}

export function QuoteLines({ q, locale }: { q: QuoteWithLines; locale: string }) {
  const t = dict(locale);
  const label = (l: QuoteWithLines['lines'][number]) => (locale !== 'ar' ? l.labelEn : l.labelAr);
  return (
    <div className="flex flex-col gap-4">
      {q.lines.length ? (
        <>
          <table className="hidden w-full text-sm sm:table">
            <thead>
              <tr className="border-b border-line text-xs text-muted">
                <th className="py-3 pe-4 text-start font-normal">{t.item}</th>
                <th className="px-4 py-3 text-end font-normal">{t.qty}</th>
                <th className="px-4 py-3 text-end font-normal">{t.unitPrice}</th>
                <th className="ps-4 py-3 text-end font-normal">{t.amount}</th>
              </tr>
            </thead>
            <tbody>
              {q.lines.map((l) => (
                <tr key={l.id} className="border-b border-line">
                  <td className="py-3.5 pe-4 text-ink">{label(l)}</td>
                  <td className="px-4 py-3.5 text-end text-body tabular-nums" dir="ltr">{Number(l.qty).toLocaleString('en-US', { maximumFractionDigits: 3 })}</td>
                  <td className="px-4 py-3.5 text-end text-body"><Money amount={l.unitPrice} currency={q.currency} /></td>
                  <td className="ps-4 py-3.5 text-end text-ink"><Money amount={l.amount} currency={q.currency} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="flex flex-col gap-1.5 sm:hidden">
            {q.lines.map((l) => (
              <li key={l.id} className="flex items-start justify-between gap-3 rounded-xs bg-bg px-3 py-2.5">
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm text-ink">{label(l)}</span>
                  <span className="text-xs text-muted" dir="ltr">{Number(l.qty).toLocaleString('en-US', { maximumFractionDigits: 3 })} × {Number(l.unitPrice).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
                </span>
                <Money amount={l.amount} currency={q.currency} className="text-sm text-ink" />
              </li>
            ))}
          </ul>
        </>
      ) : <p className="text-sm text-muted">{t.noLines}</p>}
      <div className="flex flex-wrap items-baseline justify-between gap-3 border-t border-line pt-4">
        <span className="text-sm text-body">{t.total}</span>
        <Money amount={q.total} currency={q.currency} className="text-[28px] leading-none text-accent" />
      </div>
      <p className="text-xs text-muted">{t.totalNote}</p>
    </div>
  );
}

/**
 * Customer quote panel: latest version with lines, total, validity and notes; accept / reject while it is open;
 * "ask for a new quote" when it expired; earlier versions folded away.
 */
export function QuotePanel({ quotes, orderId, orderStatus, locale, invoice }: {
  quotes: QuoteWithLines[]; orderId: string; orderStatus: string; locale: string; invoice?: { id: string; invoiceNo: string } | null;
}) {
  if (!quotes.length) return null;
  const t = dict(locale);
  const [q, ...older] = quotes;
  const state = quoteState(q);
  const open = state === 'sent' && orderStatus === 'quote_ready';
  const reason = unpackReason(q.rejectReason);
  const reasons = t.reasons as Record<string, string>;

  return (
    <Card label={t.quote} title={fill(t.quoteNo, { v: q.version })} action={<StatusBadge status={state} label={t.quoteStatus[state]} />}>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <span className="text-muted">{t.quoteSent} <span className="text-ink">{fmtDate(q.createdAt, locale)}</span></span>
          <span className="text-muted">{t.validUntil} <span className={cx(state === 'expired' ? 'text-accent-text' : 'text-ink')}>{q.validUntil ? fmtValid(q.validUntil, locale) : t.noValidity}</span></span>
        </div>
        <QuoteLines q={q} locale={locale} />
        {q.notes && (
          <div className="flex flex-col gap-1.5 rounded-xs bg-tint p-4">
            <p className="text-xs text-primary">{t.quoteNotes}</p>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{q.notes}</p>
          </div>
        )}
        {state === 'rejected' && reason && (
          <p className="text-sm text-body"><span className="text-muted">{t.rejectReason}: </span>{[reason.code && reasons[reason.code], reason.text].filter(Boolean).join(' — ')}</p>
        )}
        {open && <QuoteResponse locale={locale} orderId={orderId} quoteId={q.id} />}
        {state === 'expired' && orderStatus === 'quote_ready' && (
          <div className="flex flex-col gap-4">
            <Alert tone="warning" title={t.expiredTitle}>{fill(t.expiredSub, { d: fmtValid(q.validUntil, locale) })}</Alert>
            <div><ButtonLink href={`/${locale}/support/new?order=${orderId}&topic=quote`} variant="accent" icon="chat">{t.askNew}</ButtonLink></div>
          </div>
        )}
        {state === 'accepted' && invoice && (
          <div><TextLink href={`/${locale}/invoices/${invoice.id}`}>{t.invoiceLink} · <bdi dir="ltr">{invoice.invoiceNo}</bdi></TextLink></div>
        )}
        {!!older.length && (
          <details className="group rounded-xs bg-bg">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm text-ink">
              {fill(t.olderVersions, { n: older.length })}
              <Icon name="chevron-down" size={16} className="text-muted transition-transform group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-5 px-4 pb-4">
              {older.map((o) => {
                const s = quoteState(o);
                const r = unpackReason(o.rejectReason);
                return (
                  <div key={o.id} className="flex flex-col gap-3 rounded-xs bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[15px] text-ink">{fill(t.quoteNo, { v: o.version })} · <span className="text-sm text-muted">{fmtDate(o.createdAt, locale)}</span></span>
                      <StatusBadge status={s} label={t.quoteStatus[s]} />
                    </div>
                    <QuoteLines q={o} locale={locale} />
                    {r && <p className="text-xs text-body"><span className="text-muted">{t.rejectReason}: </span>{[r.code && reasons[r.code], r.text].filter(Boolean).join(' — ')}</p>}
                  </div>
                );
              })}
            </div>
          </details>
        )}
      </div>
    </Card>
  );
}
