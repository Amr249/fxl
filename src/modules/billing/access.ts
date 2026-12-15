// Who does what with an invoice. Everyone here may make one and send it once approved; a sales employee only for their own customers.
// Plain rules, no data access: used by the pages and re-checked by every action.

/** The accountant and management approve invoices; what they make themselves needs no approval. */
export const approves = (role: string) => role === 'admin' || role === 'finance';

export const invoiceScope = (me: { id: string; role: string }): { ownerId?: string } => (me.role === 'support' ? { ownerId: me.id } : {});
