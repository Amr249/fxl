import { z } from 'zod';

// FXL rule (BUSINESS-LOGIC.md §5 "Liability and claims"):
// - compensation for total loss or damage is up to 2 × the shipping cost (air and sea);
// - a claim can be opened only after 3 full months from the original expected delivery date (shipment ETA).
export const COMPENSATION_MULTIPLIER = 2;
export const CLAIM_WAIT_MONTHS = 3;

export const CLAIM_KINDS = ['damage', 'loss'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];
export const CLAIM_STATUSES = ['submitted', 'under_review', 'approved', 'rejected', 'paid'] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];
/** A shipment can have only one claim in these statuses at a time. */
export const OPEN_CLAIM_STATUSES: ClaimStatus[] = ['submitted', 'under_review', 'approved'];
export const CLAIM_CURRENCIES = ['SAR', 'USD', 'CNY', 'SDG', 'AED', 'KWD', 'OMR'] as const;

/** Staff workflow: submitted → under_review → approved / rejected → paid. Rejected and paid are final. */
export const CLAIM_FLOW: Record<ClaimStatus, ClaimStatus[]> = {
  submitted: ['under_review', 'rejected'],
  under_review: ['approved', 'rejected'],
  approved: ['paid'],
  rejected: [],
  paid: [],
};
export const canMoveClaim = (from: string, to: string) => from === to || (CLAIM_FLOW[from as ClaimStatus] ?? []).includes(to as ClaimStatus);

/** The first moment a claim may be opened: ETA + 3 calendar months. Null when the shipment has no ETA. */
export function claimOpensAt(eta: Date | string | null | undefined): Date | null {
  if (!eta) return null;
  const d = new Date(eta);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + CLAIM_WAIT_MONTHS);
  if (d.getUTCDate() < day) d.setUTCDate(0); // 30 Nov + 3 months → end of Feb, not early March
  return d;
}
export const claimOpenNow = (eta: Date | string | null | undefined, now = new Date()) => {
  const at = claimOpensAt(eta);
  return !!at && now.getTime() >= at.getTime();
};

/** Empty fields arrive as undefined (the action drops blanks and thousands separators). */
const money = z.coerce.number({ message: 'amount' }).positive('amount').max(1e11, 'amount').optional();
const fileIds = z.array(z.string().uuid()).max(15).default([]);

export const newClaimSchema = z.object({
  shipmentId: z.coerce.number({ message: 'shipment' }).int('shipment').positive('shipment'),
  kind: z.enum(CLAIM_KINDS, { message: 'kind' }),
  description: z.string().trim().min(20, 'description').max(5000, 'description'),
  claimedAmount: money,
  currency: z.enum(CLAIM_CURRENCIES, { message: 'currency' }).default('SAR'),
  files: fileIds,
});
export type NewClaimInput = z.infer<typeof newClaimSchema>;

export const staffClaimSchema = z.object({
  claimId: z.string().uuid('notFound'),
  status: z.enum(CLAIM_STATUSES, { message: 'status' }),
  decidedAmount: money,
  currency: z.enum(CLAIM_CURRENCIES, { message: 'currency' }),
  note: z.string().trim().max(2000, 'note').default(''),
});
export type StaffClaimInput = z.infer<typeof staffClaimSchema>;
