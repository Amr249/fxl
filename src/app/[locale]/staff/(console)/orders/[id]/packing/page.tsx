import { notFound } from 'next/navigation';
import { getDict } from '@/lib/i18n';
import { filesByIds, filesForOrder } from '@/modules/files/service';
import { dict } from '@/modules/orders/i18n';
import { PackingForm, type PackingCartonRow } from '@/modules/orders/packing-form';
import { ordersRepo } from '@/modules/orders/repo';
import { PACKING_EDITABLE } from '@/modules/orders/schema';
import { quotesRepo } from '@/modules/quotes/repo';
import { ownerScope } from '@/modules/quotes/service';
import { staffPackingAction } from '@/modules/staff-entry/actions';
import { requireStaff } from '@/modules/staff/session';
import { Alert, Card, PageHead, StatusBadge } from '@/ui';
import { FileList, FileUpload } from '@/ui/upload';

const str = (v: string | number | null | undefined) => (v == null ? '' : String(Number(v)));

/** The packing list tool of the customer portal, filled in by staff on the customer's behalf. */
export default async function StaffPackingPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const me = await requireStaff(locale);
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await quotesRepo.staffDetail(id, ownerScope(me)); // another sales employee's customer: not found
  if (!r || r.order.type !== 'shipping') notFound();
  const { order: o, customer: c } = r;
  const t = getDict(locale);
  const m = dict(locale);

  const [packing, orderFiles] = await Promise.all([ordersRepo.packing(id), filesForOrder(id)]);
  const imageIds = packing?.cartons.flatMap((x) => x.items.map((i) => i.imageFileId)).filter((x): x is string => !!x) ?? [];
  const images = new Map((await filesByIds(imageIds)).filter((f) => f.customerId === c.id).map((f) => [f.id, { id: f.id, name: f.name, size: f.size, mime: f.mime }]));
  const editable = PACKING_EDITABLE.includes(o.status);
  const imageSet = new Set(imageIds);
  const packingFiles = orderFiles.filter((f) => f.kind === 'packing' && !imageSet.has(f.id));

  const initial: PackingCartonRow[] = (packing?.cartons ?? []).map((x) => ({
    key: String(x.id), cartons: String(x.cartons), grossKg: str(x.grossKg), lCm: str(x.lCm), wCm: str(x.wCm), hCm: str(x.hCm),
    items: x.items.map((i) => ({ key: String(i.id), name: i.name, hsCode: i.hsCode ?? '', qty: String(i.qty), unitPriceCny: str(i.unitPriceCny), image: i.imageFileId ? images.get(i.imageFileId) : undefined })),
  }));
  const header = {
    invoiceNo: packing?.invoiceNo ?? '', invoiceDate: packing?.invoiceDate ? packing.invoiceDate.toISOString().slice(0, 10) : '',
    shipper: packing?.shipper ?? '', consignee: packing?.consignee ?? (c.companyName || c.fullName), consigneeVat: packing?.consigneeVat ?? '',
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <PageHead label={m.packing.title} title={o.orderNo} sub={c.fullName}
        back={{ href: `/${locale}/staff/orders/${o.id}`, label: t.orders.details }}
        action={<StatusBadge status={o.status} label={(t.orders.status as Record<string, string>)[o.status] ?? o.status} />} />
      {!editable && <Alert tone="info">{m.packing.readOnly}</Alert>}
      <PackingForm orderId={o.id} locale={locale} header={header} initial={initial} editable={editable} action={staffPackingAction} />
      <Card label={m.packing.template} title={m.packing.uploaded}>
        <div className="flex flex-col gap-4">
          {editable && <FileUpload name="_packingFile" kind="packing" orderId={o.id} locale={locale} accept=".csv,.xls,.xlsx,.pdf,.jpg,.jpeg,.png" />}
          <FileList locale={locale} empty={editable ? undefined : m.details.noFiles}
            files={packingFiles.map((f) => ({ id: f.id, name: f.name, size: f.size, mime: f.mime, kindLabel: m.kinds[f.kind] }))} />
        </div>
      </Card>
    </div>
  );
}
