import { z } from 'zod';
import { base, dateStr, id, needer, opt, short } from '@/modules/orders/schema';

export const INSPECTION_TYPES = ['pre_shipment', 'during_production', 'loading'] as const;
export const INSPECTION_CHECKS = ['quantity', 'appearance', 'specs', 'packaging', 'function'] as const;
export const INSPECTION_RESULTS = ['pass', 'fail', 'partial'] as const;
/** Order types that can carry inspection reports. */
export const REPORT_ORDER_TYPES = ['inspection', 'purchase', 'equipment'] as const;

/** Answers kept in orders.details for type `inspection`. */
export type InspectionDetailsData = {
  products?: string; quantity?: number; supplierName?: string; supplierContact?: string; supplierCityId?: number;
  poRef?: string; inspectionType?: (typeof INSPECTION_TYPES)[number]; checks: (typeof INSPECTION_CHECKS)[number][]; readyDate?: string;
};

const intOpt = (max: number) => z.coerce.number().int().min(0).max(max).optional();

/** Inspection request. `today` (YYYY-MM-DD, local business day) is passed in so the date check is testable. */
export const inspectionSchema = (today: string) => z
  .object({
    ...base,
    products: opt,
    quantity: z.coerce.number().int().min(1).max(10_000_000).optional(),
    supplierName: short,
    supplierContact: short,
    supplierCityId: id.optional(),
    poRef: z.string().trim().max(80).optional().transform((v) => v || undefined),
    inspectionType: z.enum(INSPECTION_TYPES).optional(),
    checks: z.array(z.enum(INSPECTION_CHECKS)).max(INSPECTION_CHECKS.length).default([]),
    readyDate: dateStr,
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    if (v.readyDate) need(v.readyDate >= today, 'readyDate', 'pastDate');
    if (v.intent === 'draft') return;
    need(v.prohibitedAck, 'prohibitedAck', 'prohibited');
    need(!!v.products, 'products', 'products');
    need(!!v.quantity, 'quantity', 'quantity');
    need(!!v.supplierName, 'supplierName', 'supplierName');
    need(!!v.supplierContact, 'supplierContact', 'supplierContact');
    need(!!v.supplierCityId, 'supplierCityId', 'supplierCity');
    need(!!v.inspectionType, 'inspectionType', 'inspectionType');
    need(v.checks.length > 0, 'checks', 'checks');
    need(!!v.readyDate, 'readyDate', 'readyDate');
  });
export type InspectionInput = z.infer<ReturnType<typeof inspectionSchema>>;

/** Staff writes an inspection report. */
export const reportSchema = (today: string) => z
  .object({
    orderId: z.string().uuid(),
    result: z.enum(INSPECTION_RESULTS, { message: 'result' }),
    summary: z.string({ message: 'summary' }).trim().min(5, 'summary').max(4000, 'summary'),
    checkedQty: intOpt(10_000_000),
    defectQty: intOpt(10_000_000),
    inspectedAt: z.string({ message: 'inspectedAt' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'inspectedAt'),
    photos: z.array(z.string().uuid()).max(40).default([]),
  })
  .superRefine((v, ctx) => {
    const need = needer(ctx);
    need(v.inspectedAt <= today, 'inspectedAt', 'futureDate');
    if (v.checkedQty != null && v.defectQty != null) need(v.defectQty <= v.checkedQty, 'defectQty', 'defectQty');
  });
export type ReportInput = z.infer<ReturnType<typeof reportSchema>>;
