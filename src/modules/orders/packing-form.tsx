import 'server-only';
import { PackingEditor, type PackingCartonRow, type PackingHeader } from './packing-editor';
import type { FormState } from './actions';
import { packingRulesFor } from './service';

export type { PackingCartonRow, PackingHeader, PackingItemRow } from './packing-editor';

/** Packing list tool: loads the order's shipping mode / method (for FXL's packing rules) and renders the editor. */
export async function PackingForm(p: { orderId: string; locale: string; header: PackingHeader; initial: PackingCartonRow[]; editable: boolean; action?: (s: FormState, fd: FormData) => Promise<FormState> }) {
  const rules = await packingRulesFor(p.orderId);
  return <PackingEditor {...p} rules={rules} />;
}
