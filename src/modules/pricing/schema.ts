import { z } from 'zod';
import { CURRENCIES } from '@/modules/orders/schema';
import { IMPORT_MAX } from './parse';
import { portValue } from './ports';

// Server-side check of a trip, whatever the browser sent (the row editor or the import preview).
export const TRIP_STATUSES = ['all', 'available', 'expired', 'hidden'] as const;
export type TripFilterStatus = (typeof TRIP_STATUSES)[number];

/** A real calendar day ("YYYY-MM-DD", not 31 February) between 2020 and 2100. */
const day = z.string().regex(/^20\d{2}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v);
const amount = z.string().regex(/^\d{1,9}(\.\d{1,2})?$/).transform((v) => Number(v).toFixed(2)).nullable();
const cur = z.enum(CURRENCIES);
const port = z.string().trim().min(1).max(80).transform(portValue);

export const tripSchema = z.object({
  destPort: port, loadPort: port,
  carrier: z.string().trim().min(1).max(60).transform((v) => v.toUpperCase()),
  departOn: day, arriveOn: day.nullable(),
  price20: amount, price20Cur: cur, price40: amount, price40Cur: cur,
  acdFee: amount, acdCur: cur, truckingFee: amount, truckingCur: cur, portFee: amount, portCur: cur,
  note: z.string().trim().max(500).nullable().transform((v) => v || null),
}).superRefine((t, ctx) => {
  if (t.arriveOn && t.arriveOn < t.departOn) ctx.addIssue({ code: 'custom', message: 'arriveBefore', path: ['arriveOn'] });
  if (!(Number(t.price20) > 0) && !(Number(t.price40) > 0)) ctx.addIssue({ code: 'custom', message: 'price', path: ['price20'] });
});
export type TripValues = z.infer<typeof tripSchema>;
export const importSchema = z.object({ mode: z.enum(['add', 'replace']), rows: z.array(tripSchema).min(1).max(IMPORT_MAX) });
