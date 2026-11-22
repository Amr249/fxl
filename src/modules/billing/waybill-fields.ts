// Shipment details printed on every FXL invoice. Source: FXL's own waybill form
// ("فاتورة لفكس", see Business Data/BUSINESS-LOGIC.md, invoice section). Shared by server and client code.

export const WAYBILL_GROUPS = {
  route: ['registrationName', 'origin', 'dest'],
  sender: ['senderName', 'senderArea', 'senderAddress', 'senderPhone'],
  recipient: ['recipientName', 'recipientArea', 'recipientAddress', 'recipientPhone'],
  cargo: ['shipmentType', 'serviceType', 'packages', 'weightKg', 'volWeightKg', 'items'],
  refs: ['reference', 'supplierInvoice', 'lengthCm', 'widthCm', 'heightCm'],
} as const;

export type WaybillGroup = keyof typeof WAYBILL_GROUPS;
export type WaybillField = (typeof WAYBILL_GROUPS)[WaybillGroup][number];
export const WAYBILL_FIELDS = Object.values(WAYBILL_GROUPS).flat() as WaybillField[];
export type Waybill = Partial<Record<WaybillField, string>>;

/** Keeps only known, non-empty, trimmed fields (staff corrections stored in invoices.waybill). */
export function cleanWaybill(v: unknown): Waybill {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const out: Waybill = {};
  for (const k of WAYBILL_FIELDS) {
    const x = typeof o[k] === 'string' ? (o[k] as string).trim().slice(0, 300) : '';
    if (x) out[k] = x;
  }
  return out;
}

/**
 * Removes shipment fields that repeat the bill-to customer, so each fact appears once on the invoice:
 * the registration name when it is the customer's own name, and the recipient name / phone when they are the customer's.
 */
export function dedupeWaybill(wb: Waybill, c: { fullName: string; companyName: string | null; phone: string }): Waybill {
  const own = new Set([c.fullName, c.companyName, c.companyName ? `${c.fullName} — ${c.companyName}` : null].filter(Boolean) as string[]);
  const out: Waybill = { ...wb };
  if (out.registrationName && own.has(out.registrationName)) delete out.registrationName;
  if (out.recipientName && own.has(out.recipientName)) delete out.recipientName;
  if (out.recipientPhone && out.recipientPhone.replace(/\s/g, '') === c.phone.replace(/\s/g, '')) delete out.recipientPhone;
  return out;
}
