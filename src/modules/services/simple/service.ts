import 'server-only';
import { err, type Result } from '@/lib/result';
import { ordersRepo } from '@/modules/orders/repo';
import { createOrder } from '@/modules/orders/service';
import type { FileKind } from '@/modules/files/service';
import { clearsCustoms, type CarInput, type EquipmentInput, type SimpleType, type SourcingInput, type VisitInput } from './schema';

type Customer = { id: string };
type Created = Result<{ id: string; orderNo: string }>;
type Inputs = { sourcing: SourcingInput; visit: VisitInput; car: CarInput; equipment: EquipmentInput };

/** Cities and ports must belong to the chosen country (and ports to the allowed kinds). */
async function placesOk(cities: [number | undefined, string][], port?: { id?: number; country: string; kinds: string[] }) {
  const ids = cities.map(([i]) => i).filter((x): x is number => !!x);
  const p = await ordersRepo.places(ids, port?.id ? [port.id] : []);
  for (const [i, c] of cities) if (i && p.cities.get(i) !== c) return false;
  if (port?.id) {
    const r = p.ports.get(port.id);
    if (!r || r.country !== port.country || !port.kinds.includes(r.kind)) return false;
  }
  return true;
}

/** File kind given to the uploads of each request type. */
const FILE_KIND: Record<SimpleType, FileKind> = { sourcing: 'product', visit: 'other', car: 'other', equipment: 'other' };

/**
 * Creates a sourcing / visit / car / equipment request. The answers go to orders.details; uploaded files are
 * linked through createOrder (attachToOrder only links the customer's own, still unlinked files).
 */
export async function createSimpleOrder(customer: Customer, type: SimpleType, v: Inputs[SimpleType], fileIds: string[]): Promise<Created> {
  const { intent, idempotencyKey, notes, prohibitedAck, ...rest } = v;
  const details: Record<string, unknown> = { ...rest };

  if (type === 'sourcing') {
    const s = v as SourcingInput;
    if (!(await placesOk([[s.destCityId, s.destCountry]]))) return err('place', undefined, 'destCityId');
    if (s.manufacturing !== 'custom') delete details.customisation;
  } else if (type === 'visit') {
    const s = v as VisitInput;
    if (!(await placesOk([[s.cnCityId, 'CN']]))) return err('place', undefined, 'cnCityId');
    if (s.purpose === 'factories') delete details.fairName;
  } else if (type === 'car') {
    const s = v as CarInput;
    if (!(await placesOk([], { id: s.portId, country: s.destCountry, kinds: ['sea'] }))) return err('place', undefined, 'portId');
    if (s.purchase !== 'bought') { delete details.sellerName; delete details.sellerContact; }
    if (!clearsCustoms(s.destCountry)) delete details.customs;
  } else {
    const s = v as EquipmentInput;
    if (s.deliverTo === 'port') delete details.destCityId;
    if (s.deliverTo === 'city') delete details.portId;
    const ok = await placesOk([[details.destCityId as number | undefined, s.destCountry]],
      { id: details.portId as number | undefined, country: s.destCountry, kinds: ['sea', 'dry'] });
    if (!ok) return err('place', undefined, s.deliverTo === 'port' ? 'portId' : 'destCityId');
    if (s.purchased !== 'yes') delete details.supplierName;
    if (!clearsCustoms(s.destCountry)) delete details.customs;
  }

  return createOrder(customer, { type, intent, idempotencyKey, notes, prohibitedAck, details }, async () => {},
    [{ ids: [...new Set(fileIds)].slice(0, 20), kind: FILE_KIND[type] }]);
}

/** Keys of required answers a saved draft still lacks (sending a draft from the order page). Mirrors the submit rules in schema.ts. */
export function simpleMissing(type: string, details: unknown): string[] {
  const d = (details ?? {}) as Record<string, unknown>;
  const miss: string[] = [];
  const need = (key: string, label = key) => { const v = d[key]; if (v == null || v === '' || (Array.isArray(v) && !v.length)) miss.push(label); };
  if (type === 'sourcing') {
    need('productName'); need('specs'); need('qty'); need('manufacturing'); need('samples');
    if (d.manufacturing === 'custom') need('customisation');
  } else if (type === 'visit') {
    need('purpose'); need('cnCityId', 'cnCity'); need('fromDate'); need('toDate'); need('travellers'); need('interests');
  } else if (type === 'car') {
    need('condition'); need('make'); need('model'); need('year'); need('qty'); need('purchase'); need('shipMethod', 'method'); need('portId', 'port');
    if (clearsCustoms(String(d.destCountry ?? ''))) need('customs');
  } else if (type === 'equipment') {
    need('description'); need('kind'); need('qty'); need('lengthM', 'dims'); need('widthM', 'dims'); need('heightM', 'dims'); need('weightT', 'weight');
    need('purchased'); need('inspection'); need('deliverTo');
    if (d.purchased === 'yes') need('supplierName', 'supplier');
    if (d.deliverTo === 'city') need('destCityId', 'destCity');
    if (d.deliverTo === 'port') need('portId', 'port');
    if (clearsCustoms(String(d.destCountry ?? ''))) need('customs');
  }
  return [...new Set(miss)];
}
