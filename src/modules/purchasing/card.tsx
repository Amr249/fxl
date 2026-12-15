import 'server-only';
import { fmtDate } from '@/lib/format';
import { Alert, Badge, Card, cx, Icon, Timeline } from '@/ui';
import { canMovePurchase, canOverridePurchaseGate, canSeePurchasePrices, purchaseOrderActive } from './access';
import { PurchaseItemForm, PurchaseOverrideForm, PurchaseStageForm } from './forms';
import { PURCHASE_STAGES, purchasingDict } from './i18n';
import { purchasingRepo } from './repo';

/**
 * Purchase stages in the side column of the staff order page; renders nothing unless the order is a purchase order.
 * Until the order's invoice is paid and confirmed the card says so and the stage form is disabled (management may start anyway).
 * Prices appear only for management and the accountant: operations get no price data from this card at all.
 */
export async function PurchaseStaffCard({ locale, orderId, me }: { locale: string; orderId: string; me: { id: string; role: string } }) {
  const o = await purchasingRepo.order(orderId);
  if (!o || o.status === 'draft') return null;
  const d = purchasingDict(locale);
  const [paid, history, rows] = await Promise.all([purchasingRepo.invoicePaid(orderId), purchasingRepo.history(orderId), purchasingRepo.items(orderId)]);
  const move = canMovePurchase(me);
  const prices = canSeePurchasePrices(me);
  const active = purchaseOrderActive(o.status);
  const open = paid || !!o.gateOverrideAt;
  // strip the price columns before anything reaches a client component
  const items = rows.map((r) => (prices ? r : { id: r.id, name: r.name, qty: r.qty, productUrl: r.productUrl, factoryName: r.factoryName }));
  const cur = PURCHASE_STAGES.findIndex((s) => s === o.stage);
  const last = (stage: string) => [...history].reverse().find((h) => h.stage === stage);

  return (
    <Card label={d.label} title={d.title} action={<Badge tone={o.stage === 'received' ? 'success' : o.stage ? 'primary' : 'muted'}>{o.stage ? d.stages[o.stage] ?? o.stage : d.notStarted}</Badge>}>
      <div className="flex flex-col gap-5">
        {!open && active && <Alert tone="warning">{d.waiting}</Alert>}
        {!paid && o.gateOverrideAt && <p className="text-xs text-muted">{d.overridden} · {fmtDate(o.gateOverrideAt, locale)}</p>}
        {!open && active && canOverridePurchaseGate(me) && <PurchaseOverrideForm locale={locale} orderId={orderId} />}

        <Timeline items={PURCHASE_STAGES.map((s, i) => {
          const h = i <= cur ? last(s) : undefined;
          return {
            title: d.stages[s], current: i === cur, done: i > cur ? false : undefined,
            meta: h ? <>{fmtDate(h.at, locale, true)}{h.by ? ` · ${h.by}` : ` · ${d.auto}`}</> : undefined,
            note: h?.note ?? undefined,
          };
        })} />

        {move && active && <div className="border-t border-line pt-5"><PurchaseStageForm key={o.stage ?? ''} locale={locale} orderId={orderId} stage={o.stage} locked={!open} /></div>}

        {items.length > 0 && (move || prices) && (
          <div className="flex flex-col gap-2 border-t border-line pt-5">
            <p className="text-xs text-muted">{d.items}</p>
            {items.map((it) => (
              <details key={it.id} className="rounded-xs bg-bg">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm text-ink">
                  <span className="min-w-0 truncate"><bdi>{it.name}</bdi> <span className="text-muted" dir="ltr">× {it.qty}</span></span>
                  {it.factoryName && <span className="shrink-0 text-xs text-muted">{it.factoryName}</span>}
                </summary>
                <div className="px-4 pb-4"><PurchaseItemForm locale={locale} item={it} edit={move} prices={prices} /></div>
              </details>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

/**
 * Stage stepper on the customer's order page (purchase orders only): the five stages, the current one highlighted.
 * No prices, no factory names, no internal notes.
 */
export async function PurchaseStageCard({ locale, orderId }: { locale: string; orderId: string }) {
  const o = await purchasingRepo.order(orderId);
  if (!o || (!o.stage && !['accepted', 'processing', 'completed'].includes(o.status))) return null;
  const d = purchasingDict(locale);
  const cur = PURCHASE_STAGES.findIndex((s) => s === o.stage);
  const done = o.stage === 'received';
  return (
    <Card label={d.label} title={d.title}>
      <ol className="grid grid-cols-1 gap-3 sm:grid-cols-5 sm:gap-0">
        {PURCHASE_STAGES.map((s, i) => {
          const state = done || i < cur ? 'done' : i === cur ? 'current' : 'next';
          const reached = (k: number) => done || k <= cur;
          return (
            <li key={s} aria-current={state === 'current' ? 'step' : undefined} className="flex items-center gap-3 sm:flex-col sm:text-center">
              <div className="relative flex h-9 shrink-0 items-center justify-center sm:w-full">
                {i > 0 && <span className={cx('absolute start-0 top-1/2 hidden h-[3px] w-1/2 -translate-y-1/2 sm:block', reached(i) ? 'bg-primary' : 'bg-line')} />}
                {i < PURCHASE_STAGES.length - 1 && <span className={cx('absolute end-0 top-1/2 hidden h-[3px] w-1/2 -translate-y-1/2 sm:block', reached(i + 1) ? 'bg-primary' : 'bg-line')} />}
                <span className={cx('relative z-10 grid size-9 place-items-center rounded-full text-xs tabular-nums',
                  state === 'done' ? 'bg-primary text-white' : state === 'current' ? 'bg-accent text-white ring-4 ring-accent/20' : 'border-2 border-line bg-white text-muted')}>
                  {state === 'done' ? <Icon name="check" size={16} /> : <span dir="ltr">{i + 1}</span>}
                </span>
              </div>
              <span className={cx('text-sm leading-snug sm:px-1', state === 'current' ? 'text-ink' : state === 'done' ? 'text-body' : 'text-muted')}>{d.stages[s]}</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
