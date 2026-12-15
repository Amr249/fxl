/** Where each "pick a customer first" flow continues after the customer is chosen or added. */
export const FLOWS = { order: 'orders/new', shipment: 'shipments/new', ticket: 'tickets/new', claim: 'claims/new', request: 'store/requests/new', receipt: 'warehouse/new' } as const;
export type EntryFlow = keyof typeof FLOWS;
