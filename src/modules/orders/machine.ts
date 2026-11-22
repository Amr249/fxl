// Order status state machine: the only allowed moves, and who may make them.
export const ORDER_STATUSES = [
  'draft', 'awaiting_pricing', 'under_review', 'needs_action', 'quote_ready', 'accepted', 'processing', 'completed', 'rejected', 'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type Actor = 'customer' | 'staff' | 'system';

const MOVES: Partial<Record<OrderStatus, Partial<Record<OrderStatus, Actor[]>>>> = {
  draft: { awaiting_pricing: ['customer'], cancelled: ['customer'] },
  awaiting_pricing: { under_review: ['staff'], needs_action: ['staff'], quote_ready: ['staff'], cancelled: ['customer', 'staff'] },
  under_review: { needs_action: ['staff'], quote_ready: ['staff'], cancelled: ['customer', 'staff'] },
  needs_action: { under_review: ['customer', 'staff'], cancelled: ['customer', 'staff'] },
  quote_ready: { accepted: ['customer'], rejected: ['customer'], cancelled: ['customer', 'staff'] },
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

export const SHIPMENT_STAGES = ['picked_up', 'warehouse', 'in_transit', 'customs', 'ready', 'delivered'] as const;
