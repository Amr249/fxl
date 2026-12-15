// The fields a sales employee fills in to enter an order for a customer, per request type.
// Only the layout lives here: every rule is checked by the request type's own zod schema (modules/orders, modules/services).
import { DEST_COUNTRIES, HOME_COUNTRIES, TRANSPORT_COUNTRIES } from '@/lib/countries';
import { CURRENCIES, VEHICLES, type OrderType } from '@/modules/orders/schema';
import { INSPECTION_CHECKS, INSPECTION_TYPES } from '@/modules/services/inspection/schema';
import { EQUIPMENT_KINDS, UNITS, VISIT_SERVICES } from '@/modules/services/simple/schema';
import { PAY_CURRENCIES, PAY_METHODS } from '@/modules/services/supplier-payment/schema';
import { leadsDict } from './i18n';

export type Cond = { field: string; in: string[] };
export type Opt = { value: string; label: string; when?: Cond };
export type FieldDef = {
  name: string; label: string;
  kind: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'city' | 'port' | 'address' | 'checks' | 'check' | 'items' | 'containers';
  options?: Opt[]; def?: string; req?: boolean; wide?: boolean; step?: string; ltr?: boolean;
  /** Shown only while every condition holds (on the current value of another field). */
  when?: Cond[];
  /** city / port / address: a fixed country, or the value of another field. */
  country?: string | { from: string };
  /** port: allowed kinds, fixed or by the value of another field (no entry = all kinds). */
  kinds?: string[] | { from: string; map: Record<string, string[]> };
};

const PORT_BY_MODE = { from: 'mode', map: { air: ['air'], sea: ['sea', 'dry'] } };

export function orderFields(type: OrderType, locale: string, countries: Record<string, string>, o: { hasAddresses: boolean; company?: string | null }): FieldDef[] {
  const d = leadsDict(locale);
  const label = (name: string) => d.f[`${type}.${name}`] ?? d.f[name] ?? name;
  const opt = (name: string, values: readonly string[]): Opt[] => values.map((v) => ({ value: v, label: d.o[`${name}.${v}`] ?? d.o[v] ?? countries[v] ?? v }));
  type Extra = Partial<Omit<FieldDef, 'name' | 'label' | 'kind'>>;
  const f = (kind: FieldDef['kind'], name: string, x: Extra = {}): FieldDef => ({ name, label: label(name), kind, ...x });
  const text = (name: string, x?: Extra) => f('text', name, x);
  const area = (name: string, x?: Extra) => f('textarea', name, { wide: true, ...x });
  const num = (name: string, x?: Extra) => f('number', name, x);
  const date = (name: string, x?: Extra) => f('date', name, x);
  const sel = (name: string, values: readonly string[], x?: Extra) => f('select', name, { options: opt(name, values), ...x });
  const yesNo = (name: string, x?: Extra) => sel(name, ['yes', 'no'], x);
  const destCountry = sel('destCountry', DEST_COUNTRIES, { def: 'SA' });
  const notes = area('notes');
  const home = [...HOME_COUNTRIES] as string[];

  switch (type) {
    case 'shipping': return [
      f('city', 'cnCityId', { country: 'CN', req: true }), destCountry, f('city', 'destCityId', { country: { from: 'destCountry' }, req: true }),
      sel('mode', ['sea', 'air'], { req: true }), sel('seaMethod', ['lcl', 'fcl'], { req: true, when: [{ field: 'mode', in: ['sea'] }] }),
      f('containers', 'containers', { wide: true, req: true, when: [{ field: 'mode', in: ['sea'] }, { field: 'seaMethod', in: ['fcl'] }] }),
      f('select', 'delivery', { req: true, options: [
        ...opt('delivery', ['door']),
        { ...opt('delivery', ['port'])[0], when: { field: 'mode', in: ['sea'] } },
        { ...opt('delivery', ['airport'])[0], when: { field: 'mode', in: ['air'] } },
      ] }),
      f('port', 'portId', { country: { from: 'destCountry' }, kinds: PORT_BY_MODE, req: true, when: [{ field: 'delivery', in: ['port', 'airport'] }] }),
      ...(o.hasAddresses ? [f('address', 'addressId', { country: { from: 'destCountry' }, when: [{ field: 'delivery', in: ['door'] }] })] : []),
      yesNo('isConsolidation', { def: 'no' }), num('supplierCount', { def: '2', when: [{ field: 'isConsolidation', in: ['yes'] }] }),
      area('cargoDescription'),
      sel('packingMethod', ['contact', 'manual', 'files', 'template'], { req: true }),
      text('supplierName', { req: true, when: [{ field: 'packingMethod', in: ['contact'] }] }),
      text('supplierPhone', { ltr: true, when: [{ field: 'packingMethod', in: ['contact'] }] }),
      area('supplierNotes', { when: [{ field: 'packingMethod', in: ['contact'] }] }),
      f('check', 'madeInChinaLabel'), f('check', 'reinforcedPacking'), notes,
    ];
    case 'customs': return [
      text('commercialName', { req: true, def: o.company ?? undefined }), text('crNumber', { req: true, ltr: true }), text('taxNumber', { ltr: true }),
      sel('exportCountry', ['CN', 'AE', 'OTHER'], { def: 'CN' }), sel('importCountry', HOME_COUNTRIES, { def: 'SA' }),
      sel('mode', ['sea', 'air', 'land'], { req: true }),
      f('port', 'portId', { country: { from: 'importCountry' }, kinds: PORT_BY_MODE, req: true, when: [{ field: 'mode', in: ['sea', 'air'] }] }),
      text('blNo', { ltr: true }), date('arrivalDate', { req: true }), area('goodsDescription', { req: true }),
      num('goodsValue', { req: true, step: '0.01' }), sel('currency', CURRENCIES, { def: 'USD' }),
      ...(o.hasAddresses ? [yesNo('needsDelivery', { def: 'no' }), f('address', 'addressId', { country: { from: 'importCountry' }, req: true, when: [{ field: 'needsDelivery', in: ['yes'] }] })] : []),
      notes,
    ];
    case 'purchase': return [
      f('items', 'items', { wide: true, req: true }), num('budget', { step: '0.01' }), sel('currency', CURRENCIES, { def: 'USD' }),
      destCountry, f('city', 'destCityId', { country: { from: 'destCountry' } }), f('check', 'needShipping'), f('check', 'inspection'), notes,
    ];
    case 'transport': return [
      sel('country', TRANSPORT_COUNTRIES, { def: 'SA' }), sel('vehicleType', VEHICLES, { req: true }),
      f('city', 'fromCityId', { country: { from: 'country' }, req: true }), f('city', 'toCityId', { country: { from: 'country' }, req: true }),
      area('pickupAddress', { req: true, wide: false }), area('dropoffText', { req: true, wide: false }), area('cargoDescription', { req: true }),
      num('pieces'), num('weightKg', { step: '0.1' }), num('cbm', { step: '0.001' }), date('pickupDate', { req: true }), notes,
    ];
    case 'sourcing': return [
      text('productName', { req: true }), num('qty', { req: true }), area('specs', { req: true }),
      sel('unit', UNITS, { def: 'piece' }), num('targetPrice', { step: '0.01' }), sel('currency', CURRENCIES, { def: 'USD' }),
      sel('manufacturing', ['ready', 'custom'], { req: true }), area('customisation', { req: true, when: [{ field: 'manufacturing', in: ['custom'] }] }),
      yesNo('samples', { req: true }), text('certificates'), area('links', { ltr: true }),
      destCountry, f('city', 'destCityId', { country: { from: 'destCountry' } }), date('neededBy'), notes,
    ];
    case 'visit': return [
      sel('purpose', ['factories', 'fair', 'both'], { req: true }), f('city', 'cnCityId', { country: 'CN', req: true }),
      text('fairName', { when: [{ field: 'purpose', in: ['fair', 'both'] }] }),
      date('fromDate', { req: true }), date('toDate', { req: true }), num('travellers', { req: true }),
      f('checks', 'services', { wide: true, options: opt('services', VISIT_SERVICES) }), area('interests', { req: true }), notes,
    ];
    case 'car': return [
      sel('condition', ['new', 'used'], { req: true }), text('make', { req: true }), text('model', { req: true }), num('year', { req: true }), num('qty', { req: true, def: '1' }),
      text('vin', { ltr: true }), sel('purchase', ['fxl', 'bought'], { req: true }),
      text('sellerName', { when: [{ field: 'purchase', in: ['bought'] }] }), text('sellerContact', { ltr: true, when: [{ field: 'purchase', in: ['bought'] }] }),
      sel('shipMethod', ['container', 'roro'], { req: true }), destCountry, f('port', 'portId', { country: { from: 'destCountry' }, kinds: ['sea'], req: true }),
      yesNo('customs', { req: true, when: [{ field: 'destCountry', in: home }] }), num('budget', { step: '0.01' }), sel('currency', CURRENCIES, { def: 'USD' }), notes,
    ];
    case 'equipment': return [
      area('description', { req: true }), sel('kind', EQUIPMENT_KINDS, { req: true }), num('qty', { req: true, def: '1' }),
      num('lengthM', { req: true, step: '0.01' }), num('widthM', { req: true, step: '0.01' }), num('heightM', { req: true, step: '0.01' }), num('weightT', { req: true, step: '0.001' }),
      yesNo('purchased', { req: true }), text('supplierName', { req: true, when: [{ field: 'purchased', in: ['yes'] }] }), yesNo('inspection', { req: true }), date('readyDate'),
      destCountry, sel('deliverTo', ['city', 'port'], { req: true }),
      f('city', 'destCityId', { country: { from: 'destCountry' }, req: true, when: [{ field: 'deliverTo', in: ['city'] }] }),
      f('port', 'portId', { country: { from: 'destCountry' }, kinds: ['sea', 'dry'], req: true, when: [{ field: 'deliverTo', in: ['port'] }] }),
      yesNo('customs', { req: true, when: [{ field: 'destCountry', in: home }] }), notes,
    ];
    case 'inspection': return [
      area('products', { req: true }), num('quantity', { req: true }), text('supplierName', { req: true }), text('supplierContact', { req: true, ltr: true }),
      f('city', 'supplierCityId', { country: 'CN', req: true }), text('poRef', { ltr: true }), sel('inspectionType', INSPECTION_TYPES, { req: true }), date('readyDate', { req: true }),
      f('checks', 'checks', { wide: true, req: true, options: opt('checks', INSPECTION_CHECKS) }), notes,
    ];
    case 'supplier_payment': {
      const bank: Cond[] = [{ field: 'method', in: ['bank'] }];
      return [
        text('beneficiary', { req: true }), sel('method', PAY_METHODS, { req: true }),
        text('bankName', { req: true, when: bank }), text('accountNo', { req: true, ltr: true, when: bank }), text('swift', { req: true, ltr: true, when: bank }), text('bankAddress', { when: bank }),
        text('walletId', { req: true, ltr: true, when: [{ field: 'method', in: ['alipay', 'wechat'] }] }),
        num('amount', { req: true, step: '0.01' }), sel('currency', PAY_CURRENCIES, { def: 'USD' }), date('dueDate'), area('purpose', { req: true }), notes,
      ];
    }
  }
}
