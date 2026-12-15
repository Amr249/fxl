// What the "new shipment" forms send, shared by the order page form and the staff "new shipment" flow.
import { z } from 'zod';
import type { NewShipment } from './service';
import { SHIPMENT_MODES, SHIPMENT_STAGES } from './stages';

const str = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const num = z.string().trim().optional().transform((v, ctx) => {
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) { ctx.addIssue({ code: 'custom', message: 'number' }); return z.NEVER; }
  return n;
});
/** Inputs are Riyadh time (UTC+3); dates without a time are taken at noon. */
export const riyadh = (v: string) => new Date(v.length === 10 ? `${v}T12:00:00+03:00` : `${v.slice(0, 16)}:00+03:00`);

/** The shipment's own fields; issue messages are keys of the shipments dictionary's `errors`. */
export const shipmentFields = {
  mode: z.enum(SHIPMENT_MODES, { message: 'mode' }),
  carrier: str(120), containerNo: str(40), blNo: str(60),
  eta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'eta' }).optional().or(z.literal('').transform(() => undefined)),
  cbm: num, weightKg: num,
  trackingUrl: z.string().trim().url({ message: 'url' }).max(500).refine((u) => /^https?:\/\//i.test(u), { message: 'url' }).optional().or(z.literal('').transform(() => undefined)),
  stage: z.enum(SHIPMENT_STAGES, { message: 'stage' }),
  location: str(160),
};
export const parsed = z.object(shipmentFields);

export function toNewShipment(v: z.infer<typeof parsed>): NewShipment {
  return {
    mode: v.mode, carrier: v.carrier, containerNo: v.containerNo?.toUpperCase() ?? null, blNo: v.blNo, eta: v.eta ? riyadh(v.eta) : null,
    cbm: v.cbm, weightKg: v.weightKg, trackingUrl: v.trackingUrl ?? null, stage: v.stage, location: v.location,
  };
}
