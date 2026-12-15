import type { FileGroup } from './service';

const ids = (fd: FormData, name: string) => fd.getAll(name).map(String).filter((v) => /^[0-9a-f-]{36}$/i.test(v));

/** Files picked in <OrderDocs>, per document kind. */
export const docGroups = (fd: FormData): FileGroup[] => [
  { ids: ids(fd, 'docPurchase'), kind: 'purchase_invoice' }, { ids: ids(fd, 'docOrigin'), kind: 'origin' },
  { ids: ids(fd, 'docInvoice'), kind: 'supplier_invoice' }, { ids: ids(fd, 'docPacking'), kind: 'packing' },
  { ids: ids(fd, 'docBl'), kind: 'bl' }, { ids: ids(fd, 'docCert'), kind: 'certificate' }, { ids: ids(fd, 'docAcd'), kind: 'acd' },
];
