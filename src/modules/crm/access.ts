// Who may open and edit a customer in the sales panel.
type Me = { id: string; role: string; teamLead: boolean };

/** The sales manager: a support employee marked as team lead. */
export const isLead = (me: Me) => me.role === 'support' && me.teamLead;
/** Management and the sales manager hand customers to employees and see the ones nobody owns. */
export const canAssign = (me: Me) => me.role === 'admin' || isLead(me);
/** Admin: every customer. Sales: their own. Sales manager: also the ones with no owner. */
export const canOpenCustomer = (me: Me, ownerId: string | null) =>
  me.role === 'admin' || ownerId === me.id || (ownerId === null && isLead(me));
