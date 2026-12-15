// Wires the FXL-specific request types into the shared pages. Each folder exports the pieces below.
import type { Dict } from '@/lib/i18n';
import type { RefCity, RefPort, AddressRow } from './types';
import { InspectionDetails, InspectionForm, InspectionStaffPanel } from './inspection';
import { SimpleDetails, SimpleForm, SIMPLE_TYPES } from './simple';
import { SupplierPaymentDetails, SupplierPaymentForm, SupplierPaymentStaffPanel } from './supplier-payment';

/** The employee looking at the staff order page: operations see no amounts and no money files (modules/files/access.ts). */
type Viewer = { id: string; role: string };

export const SERVICE_TYPES = [...SIMPLE_TYPES, 'inspection', 'supplier_payment'] as const;
export const isServiceType = (type: string) => (SERVICE_TYPES as readonly string[]).includes(type);

/** New-request form for a service type (orders/new/[type]). */
export function ServiceForm({ type, ...p }: { type: string; t: Dict; locale: string; cities: RefCity[]; ports: RefPort[]; addresses: AddressRow[] }) {
  if ((SIMPLE_TYPES as readonly string[]).includes(type)) return <SimpleForm type={type} {...p} />;
  if (type === 'inspection') return <InspectionForm {...p} />;
  if (type === 'supplier_payment') return <SupplierPaymentForm {...p} />;
  return null;
}

/**
 * Sections on the order page, for the customer and (staff = true) for the console.
 * Renders the answers of service types, inspection reports and supplier payments where they apply.
 */
export async function ServiceSections({ orderId, type, locale, staff = false, viewer }: { orderId: string; type: string; locale: string; staff?: boolean; viewer?: Viewer }) {
  return (
    <>
      {(SIMPLE_TYPES as readonly string[]).includes(type) && <SimpleDetails orderId={orderId} type={type} locale={locale} staff={staff} viewer={viewer} />}
      <InspectionDetails orderId={orderId} type={type} locale={locale} staff={staff} />
      <SupplierPaymentDetails orderId={orderId} type={type} locale={locale} staff={staff} viewer={viewer} />
    </>
  );
}

/** Staff-only tools on the console order page (write an inspection report, record a supplier payment). */
export async function StaffServicePanels({ orderId, type, locale, viewer }: { orderId: string; type: string; locale: string; viewer?: Viewer }) {
  return (
    <>
      <InspectionStaffPanel orderId={orderId} type={type} locale={locale} />
      <SupplierPaymentStaffPanel orderId={orderId} type={type} locale={locale} viewer={viewer} />
    </>
  );
}
