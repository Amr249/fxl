// Who may do what on a purchase-on-behalf order. Pure rules, used by the card and the actions.
type Me = { role: string };

/** Moving the stage and recording the factory and the link: management and operations. */
export const canMovePurchase = (me: Me) => me.role === 'admin' || me.role === 'ops';
/** Prices are money: management and the accountant. Operations never see them here. */
export const canSeePurchasePrices = (me: Me) => me.role === 'admin' || me.role === 'finance';
/** Starting before the invoice is paid: management only. */
export const canOverridePurchaseGate = (me: Me) => me.role === 'admin';
/** Orders that are not being worked on: no stage changes. */
export const purchaseOrderActive = (status: string) => !['draft', 'cancelled', 'rejected'].includes(status);
