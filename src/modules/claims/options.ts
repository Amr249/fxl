import 'server-only';
import { fmtDate } from '@/lib/format';
import { fmtAmount } from '@/modules/notify/templates';
import type { ClaimShipmentOption } from './forms';
import { customerClaimOptions } from './service';

/** The customer's shipments as the claim form shows them. `money` false leaves out the shipping cost and the cap. */
export async function claimFormOptions(customerId: string, locale: string, money = true): Promise<ClaimShipmentOption[]> {
  return (await customerClaimOptions(customerId)).map((r) => ({
    id: r.id, trackingNo: r.trackingNo, orderNo: r.orderNo, state: r.state,
    etaText: r.eta ? fmtDate(r.eta, locale) : null, opensAtText: r.opensAt ? fmtDate(r.opensAt, locale) : null,
    openClaim: r.openClaim ? { id: r.openClaim.id, claimNo: r.openClaim.claimNo } : null,
    costText: money && r.cost ? fmtAmount(r.cost.amount, r.cost.currency) ?? null : null,
    capText: money && r.cap ? fmtAmount(r.cap.amount, r.cap.currency) ?? null : null,
    currency: r.cost?.currency ?? null,
  }));
}
