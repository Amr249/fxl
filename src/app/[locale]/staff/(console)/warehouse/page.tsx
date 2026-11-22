import Link from 'next/link';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { ReceiptForm } from '@/modules/warehouse/components';
import { dict } from '@/modules/warehouse/i18n';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { RECEIPT_STATUSES } from '@/modules/warehouse/schema';
import { setReceiptStatusAction } from '@/modules/warehouse/staff-actions';
import { n3, PhotoStrip, ReceiptStatus } from '@/modules/warehouse/views';
import { Card, EmptyState, Icon, Input, PageHead, TabLinks, Table } from '@/ui';

const SIZE = 25;
const isId = (v?: string) => !!v && /^[0-9a-f-]{36}$/i.test(v);

export default async function StaffWarehousePage({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string; page?: string; find?: string; for?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  await requireStaff(locale);
  const t = dict(locale);
  const s = t.staff;
  const sd = staffDict(locale);
  const countries = getDict(locale).countries as Record<string, string>;
  const status = (RECEIPT_STATUSES as readonly string[]).includes(sp.status ?? '') ? sp.status : undefined;
  const q = sp.q?.trim().slice(0, 80) || undefined;
  const find = sp.find?.trim().slice(0, 80) || undefined;
  const page = Math.max(1, Math.min(10_000, Number.parseInt(sp.page ?? '1', 10) || 1));

  const [{ rows, total }, counts, chosen, found] = await Promise.all([
    warehouseRepo.staffList({ status, q, page, size: SIZE }),
    warehouseRepo.statusCounts(),
    isId(sp.for) ? warehouseRepo.customer(sp.for!) : Promise.resolve(null),
    find ? warehouseRepo.findCustomers(find) : Promise.resolve([]),
  ]);
  const photos = await warehouseRepo.photos(rows.map((x) => x.r.id));
  const base = `/${locale}/staff/warehouse`;
  const href = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams(Object.entries({ status, q, for: chosen?.id, ...p })
      .filter(([k, v]) => v !== undefined && v !== '' && !(k === 'page' && String(v) === '1')).map(([k, v]) => [k, String(v)]));
    const x = u.toString();
    return x ? `${base}?${x}` : base;
  };
  const n = (k?: string) => counts.filter((c) => !k || c.status === k).reduce((a, c) => a + c.n, 0);
  const searchBtn = 'inline-flex h-10 items-center justify-center gap-2 rounded-xs bg-primary px-5 text-sm text-white hover:bg-primary-deep';

  return (
    <>
      <PageHead label={s.title} title={s.title} sub={s.sub} />
      <div className="flex flex-col gap-5">
        <Card label={s.record} title={chosen ? <>{chosen.fullName} · <bdi dir="ltr">{chosen.accountCode}</bdi></> : s.find}
          action={chosen ? <Link href={href({ for: undefined, page: undefined })} className="text-sm text-primary hover:text-accent-text">{s.change}</Link> : null}>
          {chosen ? (
            <div className="flex flex-col gap-5">
              <p className="text-sm text-body">
                {chosen.companyName && <><bdi>{chosen.companyName}</bdi> · </>}
                <bdi dir="ltr">{chosen.phone}</bdi> · {countries[chosen.country] ?? chosen.country}
              </p>
              <ReceiptForm key={chosen.id} locale={locale} customerId={chosen.id} />
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-body">{s.recordSub}</p>
              <form className="flex flex-col gap-2 sm:flex-row" action={base}>
                {status && <input type="hidden" name="status" value={status} />}
                {q && <input type="hidden" name="q" value={q} />}
                <Input name="find" defaultValue={find} placeholder={s.findPh} aria-label={s.find} className="h-10 text-sm sm:flex-1" />
                <button className={searchBtn}><Icon name="search" size={16} />{s.findBtn}</button>
              </form>
              {find && (found.length ? (
                <ul className="flex flex-col">
                  {found.map((c) => (
                    <li key={c.id} className="border-b border-line last:border-0">
                      <Link href={href({ for: c.id, page: undefined })} className="flex items-center gap-3 px-1 py-3 hover:bg-bg">
                        <span className="grid size-9 shrink-0 place-items-center rounded-xs bg-bg text-primary"><Icon name="user" size={18} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] text-ink">{c.fullName}{c.companyName && <> · <bdi>{c.companyName}</bdi></>}</span>
                          <span className="block truncate text-xs text-muted"><bdi dir="ltr">{c.accountCode}</bdi> · <bdi dir="ltr">{c.phone}</bdi></span>
                        </span>
                        <span className="shrink-0 text-sm text-primary">{s.pick}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">{s.noCustomers}</p>)}
            </div>
          )}
        </Card>

        <TabLinks tabs={[
          { href: href({ status: undefined, page: undefined }), label: s.all, active: !status, count: n() },
          ...RECEIPT_STATUSES.map((k) => ({ href: href({ status: k, page: undefined }), label: t.status[k], active: status === k, count: n(k) })),
        ]} />

        <Card pad={false}>
          <form className="flex flex-col gap-2 p-5 sm:flex-row sm:p-6" action={base}>
            {status && <input type="hidden" name="status" value={status} />}
            {chosen && <input type="hidden" name="for" value={chosen.id} />}
            <Input name="q" defaultValue={q} placeholder={s.search} aria-label={s.search} className="h-10 text-sm sm:flex-1" />
            <button className={searchBtn}><Icon name="search" size={16} />{s.filter}</button>
          </form>
          {rows.length ? (
            <Table head={[s.colReceipt, s.colCustomer, s.colGoods, s.colSize, s.colStatus, s.colOrder, '']}>
              {rows.map(({ r, accountCode, fullName, companyName, orderNo }) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">
                    <span className="block text-ink"><bdi dir="ltr">{r.receiptNo}</bdi></span>
                    <span className="block text-xs text-muted">{fmtDate(r.receivedAt, locale)}</span>
                  </td>
                  <td className="min-w-40">
                    <Link href={`/${locale}/staff/customers/${r.customerId}`} className="block text-ink hover:text-primary">{fullName}</Link>
                    <span className="block text-xs text-muted"><bdi dir="ltr">{accountCode}</bdi>{companyName && <> · <bdi>{companyName}</bdi></>}</span>
                  </td>
                  <td className="min-w-48">
                    <span className="block text-ink">{r.supplierName ? <bdi>{r.supplierName}</bdi> : '—'}</span>
                    {r.description && <span className="block max-w-xs truncate text-xs text-muted">{r.description}</span>}
                    {r.condition !== 'ok' && <span className="block text-xs text-accent-text">{t.condition[r.condition]}</span>}
                    <div className="mt-2"><PhotoStrip photos={photos.filter((p) => p.refId === r.id).slice(0, 4)} /></div>
                  </td>
                  <td className="whitespace-nowrap tabular-nums" dir="ltr">{r.cartons} · {n3(r.weightKg)} kg · {n3(r.cbm)} m³</td>
                  <td><ReceiptStatus status={r.status} locale={locale} /></td>
                  <td className="whitespace-nowrap">
                    {r.orderId && orderNo ? <Link href={`/${locale}/staff/orders/${r.orderId}`} className="text-primary hover:text-accent-text"><bdi dir="ltr">{orderNo}</bdi></Link> : '—'}
                  </td>
                  <td className="whitespace-nowrap">
                    {r.status === 'reserved' && (
                      <div className="flex gap-2">
                        {(['shipped', 'in_stock'] as const).map((to) => (
                          <form key={to} action={setReceiptStatusAction}>
                            <input type="hidden" name="locale" value={locale} />
                            <input type="hidden" name="id" value={r.id} />
                            <input type="hidden" name="to" value={to} />
                            <button className="rounded-xs bg-bg px-3 py-1.5 text-xs text-primary hover:bg-tint">{to === 'shipped' ? s.markShipped : s.release}</button>
                          </form>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : <div className="px-5 pb-5 sm:px-6 sm:pb-6"><EmptyState icon="warehouse" title={s.empty} sub={s.emptySub} /></div>}
          {total > SIZE && <Pager d={sd} page={page} total={total} size={SIZE} href={(p) => href({ page: p })} />}
        </Card>
      </div>
    </>
  );
}
