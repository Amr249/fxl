import 'server-only';
import { acdRepo } from '@/modules/acd/repo';
import { Alert, Card } from '@/ui';
import { lclOrder, missingDocs } from './docs-repo';
import { dict } from './i18n';
import { MissingDocs } from './missing-docs';
import { acdDocsFor, needsShipmentDocs, shipmentDocsFor, type RequiredDoc } from './required-docs';

const CLOSED = ['cancelled', 'rejected', 'completed'];
export type OrderDocsView = { missing: RequiredDoc[]; bl: boolean; card: boolean };

/**
 * What an order still lacks: the four shipment documents (`missing`) and, once it has an open ACD certificate, the bill of
 * lading (`bl`). `card` = its page shows the upload card: shipping orders and orders with a certificate.
 */
export async function orderDocsView(o: { id: string; type: string; status: string }): Promise<OrderDocsView> {
  const cert = await acdRepo.byOrder(o.id);
  const acd = !!cert && !cert.lockedAt;
  if (CLOSED.includes(o.status) || (!needsShipmentDocs(o.type) && !acd)) return { missing: [], bl: false, card: false };
  const lcl = o.type === 'shipping' && (await lclOrder(o.id)); // a shared container: the packing list only
  const all = await missingDocs(o.id, acdDocsFor(lcl));
  const pricing = o.type === 'shipping' && !acd && ['draft','awaiting_pricing','under_review','needs_action','quote_ready'].includes(o.status);
  const missing = all.filter((k) => !(pricing && k === 'origin') && (shipmentDocsFor(lcl) as readonly string[]).includes(k));
  const bl = acd && all.includes('bl');
  return { missing, bl, card: (o.type === 'shipping' || acd) && (missing.length > 0 || bl) };
}

/**
 * Upload card of the documents an order still lacks; nothing when it has them all. `packingByFxl` (customer's page): the customer
 * asked FXL to get the packing list from the supplier, so it is announced instead of asked for.
 */
export function RequiredDocsCard({ locale, orderId, view, packingByFxl }: { locale: string; orderId: string; view: OrderDocsView; packingByFxl?: boolean }) {
  if (!view.card) return null;
  const m = dict(locale).docs;
  const wait = !!packingByFxl && view.missing.includes('packing');
  return (
    <Card title={m.title}>
      <div className="flex flex-col gap-6">
        <MissingDocs locale={locale} orderId={orderId} missing={wait ? view.missing.filter((k) => k !== 'packing') : view.missing} />
        {wait && <Alert tone="info">{m.contactHint}</Alert>}
        {view.bl && <MissingDocs locale={locale} orderId={orderId} missing={['bl']} note={m.forAcd} />}
      </div>
    </Card>
  );
}
