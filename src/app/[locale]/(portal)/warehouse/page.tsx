import { requireCustomer } from '@/modules/auth/session';
import { ReceiptPicker } from '@/modules/warehouse/components';
import { dict } from '@/modules/warehouse/i18n';
import { warehouseRepo } from '@/modules/warehouse/repo';
import { RECEIPT_STATUSES } from '@/modules/warehouse/schema';
import { n3, ReceiptCard, receiptTotals } from '@/modules/warehouse/views';
import { Card, EmptyState, Frame, Icon, PageHead, Stat } from '@/ui';

export default async function WarehousePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = dict(locale);
  const c = await requireCustomer(locale);
  const rows = await warehouseRepo.forCustomer(c.id);
  const photos = await warehouseRepo.photos(rows.map((x) => x.r.id), { customerView: true });
  const photosOf = (id: string) => photos.filter((p) => p.refId === id);
  const group = (k: string) => rows.filter((x) => x.r.status === k);
  const inStock = group('in_stock');
  const tot = receiptTotals(inStock.map((x) => x.r));
  const code = <bdi dir="ltr">{c.accountCode}</bdi>;

  const howTo = (
    <Card label={t.howTitle} title={t.addressTitle}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <address className="rounded-xs bg-bg p-4 text-sm not-italic leading-relaxed text-ink" dir="ltr">
            {t.addressLines.map((l) => <span key={l} className="block text-start">{l}</span>)}
            <span className="mt-2 block text-start">Mark: {c.accountCode}</span>
          </address>
          <p className="text-xs leading-relaxed text-muted">{t.addressNote}</p>
        </div>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4 rounded-xs bg-primary p-4 text-white">
            <Icon name="package" size={22} />
            <div className="flex flex-col gap-1">
              <span className="text-sm text-white/85">{t.marking}</span>
              <span className="text-2xl">{code}</span>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted">{t.markingHint}</p>
          <ol className="flex flex-col gap-2 text-sm text-body">
            {t.how.map((s, i) => (
              <li key={s} className="flex gap-3"><span className="tabular-nums text-accent-text" dir="ltr">{String(i + 1).padStart(2, '0')}</span><span>{s}</span></li>
            ))}
          </ol>
        </div>
      </div>
    </Card>
  );

  if (!rows.length) {
    return (
      <>
        <PageHead label={t.label} title={t.title} sub={t.sub} />
        <div className="flex flex-col gap-5">
          <EmptyState icon="warehouse" title={t.emptyTitle} sub={t.emptySub} />
          {howTo}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead label={t.label} title={t.title} sub={t.sub} />
      <div className="flex flex-col gap-5">
        <Frame cols={4}>
          <Stat tone="primary" icon="warehouse" label={t.totals.receipts} value={<span dir="ltr">{inStock.length}</span>} />
          <Stat icon="package" label={t.totals.cartons} value={<span dir="ltr">{tot.cartons.toLocaleString('en-US')}</span>} />
          <Stat icon="weight" label={t.totals.kg} value={<span dir="ltr">{n3(tot.kg)}</span>} />
          <Stat icon="container" label={t.totals.cbm} value={<span dir="ltr">{n3(tot.cbm)}</span>} />
        </Frame>

        {RECEIPT_STATUSES.map((k) => {
          const list = group(k);
          if (!list.length) return null;
          if (k === 'in_stock') {
            return (
              <Card key={k} title={t.groups[k]}>
                <ReceiptPicker locale={locale} receipts={list.map((x) => ({
                  id: x.r.id, cartons: x.r.cartons, card: <ReceiptCard r={x.r} photos={photosOf(x.r.id)} locale={locale} />,
                }))} />
              </Card>
            );
          }
          return (
            <Card key={k} title={t.groups[k]}>
              <ul className="flex flex-col gap-3">
                {list.map((x) => (
                  <li key={x.r.id} className="rounded-xs bg-bg p-4">
                    <ReceiptCard r={x.r} photos={photosOf(x.r.id)} locale={locale} orderNo={x.orderNo} orderHref={x.r.orderId ? `/${locale}/orders/${x.r.orderId}` : undefined} />
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}

        {howTo}
      </div>
    </>
  );
}
