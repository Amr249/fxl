import 'server-only';
import { currentStaff } from '@/modules/staff/session';
import { Badge, Card, Stat } from '@/ui';
import { incompleteGoodsCount } from './counts';
import { opsDict } from './ops-i18n';
import { opsRepo, type OrderMatch } from './ops-repo';
import { cbmFull } from './repo';
import { n3 } from './views';

const num = (n: number) => n.toLocaleString('en-US');

export function MatchBadge({ complete, locale }: { complete: boolean | null; locale: string }) {
  const m = opsDict(locale).match;
  return complete == null ? null : <Badge tone={complete ? 'success' : 'accent'}>{complete ? m.complete : m.incomplete}</Badge>;
}

/** Expected vs received for one order: cartons, and item quantities where the order lists items. No money. */
export function GoodsMatch({ match, locale }: { match: OrderMatch; locale: string }) {
  const m = opsDict(locale).match;
  if (match.complete == null && match.expectedCbm == null) return <p className="text-sm text-muted">{m.none}</p>;
  const cell = 'px-3 py-2 text-start';
  const low = (got: number, want: number) => (got < want ? 'text-accent-text' : 'text-ink');
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th className={`${cell} font-normal`} /><th className={`${cell} font-normal`}>{m.expected}</th><th className={`${cell} font-normal`}>{m.received}</th>
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line [&>tr:last-child]:border-0">
          {match.expectedCartons != null && (
            <tr>
              <td className={cell}>{m.cartons}</td>
              <td className={`${cell} tabular-nums`} dir="ltr">{num(match.expectedCartons)}</td>
              <td className={`${cell} tabular-nums ${low(match.receivedCartons, match.expectedCartons)}`} dir="ltr">{num(match.receivedCartons)}</td>
            </tr>
          )}
          {match.expectedCbm != null && (
            <tr>
              <td className={cell}>CBM</td>
              <td className={`${cell} tabular-nums`} dir="ltr">{n3(match.expectedCbm)}</td>
              <td className={`${cell} tabular-nums ${cbmFull(match.receivedCbm, match.expectedCbm) ? 'text-ink' : 'text-accent-text'}`} dir="ltr">{n3(match.receivedCbm)}</td>
            </tr>
          )}
          {match.items.map((i) => (
            <tr key={i.id}>
              <td className={cell}><bdi>{i.name}</bdi>{i.flagged && <span className="ms-2 text-xs text-accent-text">!</span>}</td>
              <td className={`${cell} tabular-nums`} dir="ltr">{num(i.qty)}</td>
              <td className={`${cell} tabular-nums ${low(i.received, i.qty)}`} dir="ltr">{num(i.received)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Card for the staff order page: what the order expects against what the China warehouse received. Renders nothing when the order lists no goods and has no receipt, and for other roles. */
export async function OrderGoodsMatch({ orderId, locale }: { orderId: string; locale: string }) {
  const me = await currentStaff();
  if (me?.role !== 'admin' && me?.role !== 'ops') return null; // operations and management only
  const match = await opsRepo.orderMatch(orderId);
  if (!match || (match.complete == null && !match.receipts)) return null;
  const d = opsDict(locale);
  return (
    <Card title={d.match.title} action={<MatchBadge complete={match.complete} locale={locale} />}>
      <GoodsMatch match={match} locale={locale} />
    </Card>
  );
}

/** Dashboard card for operations: number of orders with incomplete goods, linking to the list. */
export async function IncompleteGoodsCard({ locale }: { locale: string }) {
  const d = opsDict(locale);
  const n = await incompleteGoodsCount();
  return <Stat tone={n ? 'accent' : 'plain'} icon="warehouse" label={d.card.title} value={<span dir="ltr">{n}</span>} href={`/${locale}/staff/warehouse?tab=incomplete`} />;
}
