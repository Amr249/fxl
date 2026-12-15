// Who may enter orders and shipments for which customer. Every console role may create; sales staff only for the
// customers they may open (their own; the sales manager also the ones nobody owns), exactly as in the customers pages.
import { canOpenCustomer, isLead } from '@/modules/crm/access';
import type { PickScope } from './repo';

type Me = { id: string; role: string; teamLead: boolean };

export const pickScope = (me: Me): PickScope => (me.role === 'support' ? { ownerId: me.id, unowned: isLead(me) } : null);
export const canPick = (me: Me, ownerId: string | null) => me.role !== 'support' || canOpenCustomer(me, ownerId);
/** Owner of a customer added inline: the sales employee (or manager) who added them; otherwise left for management to hand out. */
export const newCustomerOwner = (me: Me) => (me.role === 'support' || me.role === 'admin' ? me.id : null);
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
