import 'server-only';
import type { Money, PortNames, PriceFeed } from '@/modules/tools/sailing-calc';
import { PRICE_PORTS } from './ports';
import { pricingRepo } from './repo';

const money = (amount: string | null, cur: string): Money | null => (amount == null || !(Number(amount) > 0) ? null : { amount: Number(amount), cur });
const KNOWN = new Map(PRICE_PORTS.map((p) => [p.code, { ar: p.ar, en: p.en, zh: p.zh }]));
const uniq = (a: string[]) => [...new Set(a)];

/** What the calculators may show: sailings that are not hidden and have not sailed yet. No staff names, notes or ids. */
export async function priceFeed(): Promise<PriceFeed> {
  const rows = await pricingRepo.list({ status: 'available' });
  const ports: PortNames = Object.fromEntries(KNOWN);
  for (const r of rows) for (const v of [r.destPort, r.loadPort]) ports[v] ??= KNOWN.get(v) ?? { ar: v, en: v, zh: v };
  return {
    ports,
    loads: uniq([...PRICE_PORTS.filter((p) => p.kind === 'load').map((p) => p.code), ...rows.map((r) => r.loadPort)]),
    dests: uniq([...PRICE_PORTS.filter((p) => p.kind === 'dest').map((p) => p.code), ...rows.map((r) => r.destPort)]),
    sailings: rows.map((r) => ({
      dest: r.destPort, load: r.loadPort, carrier: r.carrier, departOn: r.departOn, arriveOn: r.arriveOn,
      days: r.arriveOn ? Math.round((Date.parse(r.arriveOn) - Date.parse(r.departOn)) / 86_400_000) : null,
      p20: money(r.price20, r.price20Cur), p40: money(r.price40, r.price40Cur),
      acd: money(r.acdFee, r.acdCur), trucking: money(r.truckingFee, r.truckingCur), port: money(r.portFee, r.portCur),
    })),
  };
}
