// Order status state machine: the only allowed moves, and who may make them.
export const ORDER_STATUSES = [
  'draft', 'awaiting_pricing', 'under_review', 'needs_action', 'quote_ready', 'accepted', 'processing', 'completed', 'rejected', 'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Actor = 'customer' | 'staff' | 'system';

const MOVES: Partial<Record<OrderStatus, Partial<Record<OrderStatus, Actor[]>>>> = {
  // staff send a draft, accept or reject a quote only on the customer's behalf (modules/quotes/service.ts, `by`), never from the generic move form
  draft: { awaiting_pricing: ['customer', 'staff'], cancelled: ['customer'] },
  awaiting_pricing: { under_review: ['staff'], needs_action: ['staff'], quote_ready: ['staff'], cancelled: ['customer', 'staff'] },
  under_review: { awaiting_pricing: ['staff'], needs_action: ['staff'], quote_ready: ['staff'], cancelled: ['customer', 'staff'] },
  needs_action: { awaiting_pricing: ['staff'], under_review: ['customer', 'staff'], cancelled: ['customer', 'staff'] },
  quote_ready: { accepted: ['customer', 'staff'], rejected: ['customer', 'staff'], cancelled: ['customer', 'staff'] },
  rejected: { quote_ready: ['staff'] }, // FXL sends a new quote version
  accepted: { processing: ['staff', 'system'] },
  processing: { completed: ['staff', 'system'] },
};

export function canMove(from: OrderStatus, to: OrderStatus, actor: Actor) {
  return MOVES[from]?.[to]?.includes(actor) ?? false;
}

/** Statuses counted on the dashboard cards. */
export const KPI = {
  drafts: ['draft'] as OrderStatus[],
  review: ['awaiting_pricing', 'under_review'] as OrderStatus[],
  action: ['needs_action', 'quote_ready'] as OrderStatus[],
};

/**
 * FXL's shipment stages (December 2026), in order. `awaiting` is before the first one: the shipment is open and the goods have not
 * reached the warehouse yet. The port and the customs steps are in China; `in_transit` means the goods left for the destination.
 */
export const SHIPMENT_STAGES = ['awaiting', 'warehouse', 'reserved', 'shipped', 'at_port', 'invoiced', 'clearing', 'customs_notice', 'in_transit', 'delivered'] as const;
