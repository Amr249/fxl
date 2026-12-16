import Link from '@/ui/link';
import type { ReactNode } from 'react';
import type { Dict } from '@/lib/i18n';
import { cityName, fmtDate } from '@/lib/format';
import { ButtonLink, EmptyState, Icon, StatusBadge, Table, type IconName } from '@/ui';
import { dict } from './i18n';

export type OrderRow = { id: string; orderNo: string; type: string; status: string; createdAt: Date; destAr: string | null; destEn: string | null; mode: string | null };

export const TYPE_ICON: Record<string, IconName> = {
  shipping: 'ship', customs: 'customs', purchase: 'card', transport: 'truck',
  sourcing: 'search', inspection: 'inspection', supplier_payment: 'cash', visit: 'calendar', car: 'car', equipment: 'factory',
};
const MODE_ICON: Record<string, IconName> = { sea: 'ship', air: 'plane', land: 'truck' };

/** Orders: design-system table on md+, cards on phones. `empty` replaces the default empty state (e.g. for filters). */
export function OrdersTable({ rows, t, locale, empty }: { rows: OrderRow[]; t: Dict; locale: string; empty?: ReactNode }) {
  if (!rows.length)
    return empty ?? <EmptyState title={t.dash.noOrders} action={<ButtonLink href={`/${locale}/orders/new/shipping`} variant="accent">{t.dash.newShipping}</ButtonLink>} />;
  const m = dict(locale);
  const st = (s: string) => (t.orders.status as Record<string, string>)[s] ?? s;
  const type = (k: string) => (t.orders.tabs as Record<string, string>)[k] ?? k;
  const mode = (v: string | null) => (v ? (m.common as Record<string, string>)[v] ?? '' : '');
  const dest = (r: OrderRow) => (r.destAr || r.destEn ? cityName({ nameAr: r.destAr, nameEn: r.destEn }, locale) : '—');
  const href = (r: OrderRow) => `/${locale}/orders/${r.id}`;

  return (
    <>
      <Table className="hidden md:block" head={[m.list.colOrder, m.list.colType, m.list.colDest, m.list.colStatus, m.list.colDate, '']}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="whitespace-nowrap"><Link href={href(r)} className="text-ink hover:text-primary"><bdi dir="ltr">{r.orderNo}</bdi></Link></td>
            <td className="whitespace-nowrap">
              <span className="flex items-center gap-2 text-body">
                <Icon name={TYPE_ICON[r.type] ?? 'package'} size={16} className="shrink-0 text-primary" />
                {type(r.type)}
                {mode(r.mode) && <span className="flex items-center gap-1 text-xs text-muted">· <Icon name={MODE_ICON[r.mode!] ?? 'route'} size={14} />{mode(r.mode)}</span>}
              </span>
            </td>
            <td className="text-body">{dest(r)}</td>
            <td><StatusBadge status={r.status} label={st(r.status)} /></td>
            <td className="whitespace-nowrap text-body">{fmtDate(r.createdAt, locale)}</td>
            <td className="text-end">
              <Link href={href(r)} aria-label={`${m.list.view} ${r.orderNo}`} className="inline-flex size-9 items-center justify-center rounded-xs bg-bg text-primary hover:bg-tint">
                <Icon name="arrow-up-left" size={16} className="ltr:hidden" /><Icon name="arrow-up-right" size={16} className="rtl:hidden" />
              </Link>
            </td>
          </tr>
        ))}
      </Table>
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={href(r)} className="flex flex-col gap-3 rounded-xs bg-bg p-4 transition-colors hover:bg-tint">
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-ink"><Icon name={TYPE_ICON[r.type] ?? 'package'} size={16} className="text-primary" /><bdi dir="ltr">{r.orderNo}</bdi></span>
                <StatusBadge status={r.status} label={st(r.status)} />
              </span>
              <span className="text-sm text-body">{type(r.type)}{mode(r.mode) && ` · ${mode(r.mode)}`} · {dest(r)}</span>
              <span className="text-xs text-muted">{fmtDate(r.createdAt, locale)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
