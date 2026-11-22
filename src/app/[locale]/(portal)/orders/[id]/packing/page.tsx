import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { requireCustomer } from '@/modules/auth/session';
import { filesByIds, filesForOrder } from '@/modules/files/service';
import { dict } from '@/modules/orders/i18n';
import { PackingForm, type PackingCartonRow } from '@/modules/orders/packing-form';
import { ordersRepo } from '@/modules/orders/repo';
import { PACKING_EDITABLE } from '@/modules/orders/schema';
import { Alert, Card, Icon, PageHead, StatusBadge } from '@/ui';
import { FileList, FileUpload } from '@/ui/upload';

const str = (v: string | number | null | undefined) => (v == null ? '' : String(Number(v)));

export default async function PackingPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = getDict(locale);
  const m = dict(locale);
  const c = await requireCustomer(locale);
  const o = await ordersRepo.brief(id, c.id);
  if (!o) notFound();

  const [packing, orderFiles] = await Promise.all([ordersRepo.packing(id), filesForOrder(id, { customerView: true })]);
  const imageIds = packing?.cartons.flatMap((r) => r.items.map((i) => i.imageFileId)).filter((x): x is string => !!x) ?? [];
  const images = new Map((await filesByIds(imageIds)).filter((f) => f.customerId === c.id).map((f) => [f.id, { id: f.id, name: f.name, size: f.size, mime: f.mime }]));
  const editable = PACKING_EDITABLE.includes(o.status);
  const imageSet = new Set(imageIds);
  const packingFiles = orderFiles.filter((f) => f.kind === 'packing' && !imageSet.has(f.id));

  const initial: PackingCartonRow[] = (packing?.cartons ?? []).map((r) => ({
    key: String(r.id), cartons: String(r.cartons), grossKg: str(r.grossKg), lCm: str(r.lCm), wCm: str(r.wCm), hCm: str(r.hCm),
    items: r.items.map((i) => ({ key: String(i.id), name: i.name, hsCode: i.hsCode ?? '', qty: String(i.qty), unitPriceCny: str(i.unitPriceCny), image: i.imageFileId ? images.get(i.imageFileId) : undefined })),
  }));
  const header = {
    invoiceNo: packing?.invoiceNo ?? '', invoiceDate: packing?.invoiceDate ? packing.invoiceDate.toISOString().slice(0, 10) : '',
    shipper: packing?.shipper ?? '', consignee: packing?.consignee ?? (c.companyName || c.fullName), consigneeVat: packing?.consigneeVat ?? '',
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <PageHead label={m.packing.title} title={o.orderNo} sub={m.packing.sub}
        back={{ href: `/${locale}/orders/${o.id}`, label: t.orders.details }}
        action={<StatusBadge status={o.status} label={(t.orders.status as Record<string, string>)[o.status] ?? o.status} />} />
      {!editable && <Alert tone="info">{m.packing.readOnly}</Alert>}

      <PackingForm orderId={o.id} locale={locale} header={header} initial={initial} editable={editable} />

      <Card label={m.packing.template} title={m.packing.uploaded}>
        <div className="flex flex-col gap-4">
          {editable && (
            <div className="flex flex-col gap-3 rounded-xs bg-bg p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-xl text-sm leading-relaxed text-body">{m.packing.templateSub}</p>
                <a href={`/templates/fxl-packing-list.xlsx`} download="FXL-packing-list.xlsx" className="inline-flex items-center gap-1.5 border-b border-primary pb-0.5 text-sm text-primary hover:text-accent-text">
                  <Icon name="download" size={14} />{m.packing.download}
                </a>
              </div>
              <FileUpload name="_packingFile" kind="packing" orderId={o.id} locale={locale} accept=".csv,.xls,.xlsx,.pdf,.jpg,.jpeg,.png" />
            </div>
          )}
          <FileList locale={locale} empty={editable ? undefined : m.details.noFiles}
            files={packingFiles.map((f) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, kindLabel: m.kinds[f.kind] }))} />
        </div>
      </Card>
    </div>
  );
}
