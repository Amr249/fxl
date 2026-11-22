// Reference rows the new-request page already loads (ordersRepo.refData, addressesRepo.list).
import type { addressesRepo } from '@/modules/customers/repo';
import type { ordersRepo } from '@/modules/orders/repo';

type Ref = Awaited<ReturnType<typeof ordersRepo.refData>>;
export type RefCity = Ref['cities'][number];
export type RefPort = Ref['ports'][number];
export type AddressRow = Awaited<ReturnType<typeof addressesRepo.list>>[number];
