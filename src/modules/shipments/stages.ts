import type { IconName } from '@/ui';
import { SHIPMENT_STAGES } from '@/modules/orders/machine';

export { SHIPMENT_STAGES };
export type ShipmentStage = (typeof SHIPMENT_STAGES)[number];
export const SHIPMENT_MODES = ['sea', 'air', 'land'] as const;
export type ShipmentMode = (typeof SHIPMENT_MODES)[number];

export const isStage = (v: unknown): v is ShipmentStage => (SHIPMENT_STAGES as readonly unknown[]).includes(v);
/** Stage codes before December 2026. Old tracking events keep them (and their names); anything that reads a current stage maps them. */
const OLD_STAGE: Record<string, ShipmentStage> = { picked_up: 'awaiting', customs: 'in_transit', ready: 'in_transit' };
export const stageNow = (v: string) => OLD_STAGE[v] ?? v;
/** The stages shown as numbered steps: all but `awaiting`. */
export const STAGE_STEPS = SHIPMENT_STAGES.slice(1);
export const isMode = (v: unknown): v is ShipmentMode => (SHIPMENT_MODES as readonly unknown[]).includes(v);
export const stageIndex = (v: string) => (SHIPMENT_STAGES as readonly string[]).indexOf(v);

export const MODE_ICON: Record<string, IconName> = { sea: 'ship', air: 'plane', land: 'truck' };
export const STAGE_ICON: Record<ShipmentStage, IconName> = {
  awaiting: 'clock', warehouse: 'warehouse', reserved: 'lock', shipped: 'truck', at_port: 'container', invoiced: 'invoice', clearing: 'customs',
  customs_notice: 'document', in_transit: 'ship', delivered: 'success',
};

/** "YYYY-MM-DDTHH:mm" in Riyadh time (UTC+3) for datetime-local inputs. */
export const riyadhInput = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 16);
/** "YYYY-MM-DD" in Riyadh time. */
export const riyadhDate = (d: Date) => riyadhInput(d).slice(0, 10);
/** Riyadh date `days` from now ("YYYY-MM-DD"), e.g. a default quote validity. */
export const riyadhDateIn = (days: number) => riyadhDate(new Date(Date.now() + days * 86_400_000));
