import { notFound } from 'next/navigation';
import { DEST_COUNTRIES } from '@/lib/countries';
import { fmtDate } from '@/lib/format';
import { getDict } from '@/lib/i18n';
import { lclOrders, missingDocsOf } from '@/modules/orders/docs-repo';
import { needsShipmentDocs, SHIPMENT_DOCS, shipmentDocsFor } from '@/modules/orders/required-docs';
import { canMessage } from '@/modules/notify';
import { dict as shipDict } from '@/modules/shipments/i18n';
import { stageLabels } from '@/modules/shipments/statuses';
import { canPick, isUuid } from '@/modules/staff-entry/access';
import { StaffShipmentForm } from '@/modules/staff-entry/components';
import { entryDict } from '@/modules/staff-entry/i18n';
import { CustomerPicker, pageOf, PickedCustomer, PICK_SIZE } from '@/modules/staff-entry/picker';
import { entryRepo } from '@/modules/staff-entry/repo';
import { dict as staffDict } from '@/modules/staff/i18n';
import { requireStaff } from '@/modules/staff/session';
import { Pager } from '@/modules/staff/ui';
import { Alert, Card, PageHead } from '@/ui';

const QUICK_TYPES = ['shipping', 'customs', 'purchase', 'transport'] as const;

/** New shipment entered by staff (every console role): customer → one of their orders or a quick order → shipment details. */
export default async function StaffNewShipmentPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ customer?: string; order?: string; q?: string; page?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const me = await requireStaff(locale);
  const d = entryDict(locale);
  const base = `/${locale}/staff/shipments/new`;
  const head = <PageHead title={d.newShipment} back={{ href: `/${locale}/staff/shipments`, label: d.shipments }} />;
  const page = pageOf(sp.page);

  if (!sp.customer) return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <CustomerPicker locale={locale} me={me} base={base} flow="shipment" q={(sp.q ?? '').trim().slice(0, 80)} page={page} />
    </div>
  );

  const c = isUuid(sp.customer) ? await entryRepo.customer(sp.customer) : null;
  if (!c || !canPick(me, c.ownerId)) notFound();
  const t = getDict(locale);
  const [{ rows, total }, stageNames] = await Promise.all([entryRepo.shippable(c.id, page, PICK_SIZE), stageLabels(locale)]);
  const docIds = rows.filter((o) => needsShipmentDocs(o.type)).map((o) => o.id);
  const [lackingAll, lcl] = await Promise.all([missingDocsOf(docIds, SHIPMENT_DOCS), lclOrders(docIds)]);
  // a shared-container (LCL) order needs the packing list only
  const lacking = Object.fromEntries(Object.entries(lackingAll).map(([id, ks]) => [id, ks.filter((k) => (shipmentDocsFor(lcl.has(id)) as readonly string[]).includes(k))]));
  const tabs = t.orders.tabs as Record<string, string>;
  const st = t.orders.status as Record<string, string>;
  const countries = t.countries as Record<string, string>;
  const here = `${base}?customer=${c.id}`;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col">
      {head}
      <div className="flex flex-col gap-5">
        <PickedCustomer locale={locale} base={base} c={c} />
        {!canMessage(c) && <Alert tone="warning">{shipDict(locale).staff.noEmail}</Alert>}
        <Card label={`02 · ${d.stepShipment}`} pad={false}>
          <div className="p-5 sm:p-6">
            <StaffShipmentForm key={page} d={d} locale={locale} customerId={c.id} cancelHref={`/${locale}/staff/shipments`} stageNames={stageNames}
              orderId={isUuid(sp.order) ? sp.order : undefined}
              orders={rows.map((o) => ({ value: o.id, label: o.orderNo, missing: lacking[o.id] ?? [], meta: `${tabs[o.type] ?? o.type} · ${st[o.status] ?? o.status} · ${fmtDate(o.createdAt, locale)}` }))}
              quickTypes={QUICK_TYPES.map((x) => ({ value: x, label: tabs[x] ?? x }))}
              countries={DEST_COUNTRIES.map((x) => ({ value: x, label: countries[x] ?? x }))} />
          </div>
          {/* the customer's orders that can take a shipment, 20 per page */}
          {total > PICK_SIZE && <Pager d={staffDict(locale)} page={page} total={total} size={PICK_SIZE} href={(p) => `${here}${p > 1 ? `&page=${p}` : ''}`} />}
        </Card>
      </div>
    </div>
  );
}
