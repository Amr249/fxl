// The documents FXL needs for every shipment (FXL's rule, December 2026) and for every ACD certificate. Pure, used by forms and services.

/** Required for every shipment: purchase invoice, commercial invoice, certificate of origin, packing list. */
export const SHIPMENT_DOCS = ['purchase_invoice', 'supplier_invoice', 'origin', 'packing'] as const;
/** An ACD certificate needs the same four and the bill of lading. */
export const ACD_DOCS = [...SHIPMENT_DOCS, 'bl'] as const;
export type RequiredDoc = (typeof ACD_DOCS)[number];

/** The form field each document is uploaded under (read by docs.ts; the same name is its error code in i18n). */
export const DOC_FIELD = { purchase_invoice: 'docPurchase', supplier_invoice: 'docInvoice', origin: 'docOrigin', packing: 'docPacking', bl: 'docBl' } as const satisfies Record<RequiredDoc, string>;

/**
 * Shared container (LCL, sea): FXL makes the certificate of origin, the bill of lading, the ACD certificate and the commercial
 * invoice itself after shipping, and the purchase invoice is not needed, so the customer gives the packing list only
 * (FXL's owner, December 2026). Full containers and every other shipment keep the full set.
 */
export const isLcl = (s?: { mode?: string | null; seaMethod?: string | null } | null) => s?.mode === 'sea' && s?.seaMethod === 'lcl';
type ShipmentDoc = (typeof SHIPMENT_DOCS)[number];
const LCL_DOCS = ['packing'] as const satisfies readonly ShipmentDoc[];
/** The documents the customer must give for a shipment. */
export const shipmentDocsFor = (lcl: boolean): readonly ShipmentDoc[] => (lcl ? LCL_DOCS : SHIPMENT_DOCS);
/** The documents an ACD certificate waits for. */
export const acdDocsFor = (lcl: boolean): readonly RequiredDoc[] => (lcl ? LCL_DOCS : ACD_DOCS);

/** Moving goods inside one country needs no export documents. */
export const needsShipmentDocs = (orderType: string) => orderType !== 'transport';

export const PACKING_METHODS = ['manual', 'files', 'template', 'contact'] as const;
/**
 * The documents a shipping request must carry when it is sent. With "manual" (filled in the portal's tool) or "contact" (FXL gets
 * it from the supplier) the packing list comes after sending; no shipment is created before it is there (shipments/service.ts).
 */
export const docsAtSend = (packingMethod?: string | null, lcl = false) => shipmentDocsFor(lcl).filter((k) => k !== 'packing' || (packingMethod !== 'manual' && packingMethod !== 'contact'));
