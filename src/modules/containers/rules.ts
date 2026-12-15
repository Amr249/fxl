// Container rules shared by the server and the forms. Stages are the shipment stages: no separate list.
import { SHIPMENT_STAGES, STAGE_STEPS, stageIndex, type ShipmentStage } from '@/modules/shipments/stages';

export const CONTAINER_TYPES = ['20', '40', '40HC'] as const;
export type ContainerType = (typeof CONTAINER_TYPES)[number];
/** Usable volume per container type, in cubic metres. */
export const CAPACITY_CBM: Record<ContainerType, number> = { '20': 33, '40': 67, '40HC': 76 };
export const capacityOf = (type: string) => CAPACITY_CBM[type as ContainerType] ?? 0;
/** Volume still free, in cubic metres; negative when the loaded volume is over the capacity. */
export const spaceLeft = (type: string, loadedCbm: number) => Math.round((capacityOf(type) - loadedCbm) * 1000) / 1000;

export const CONTAINER_STAGES = STAGE_STEPS;
export const DEFAULT_STAGE: ShipmentStage = 'warehouse';
/** List filters: space = still in China with room left, in China = not departed yet, at sea = in transit, arrived = delivered. */
export const CONTAINER_FILTERS = ['all', 'space', 'china', 'sea', 'arrived', 'late'] as const;
export type ContainerFilter = (typeof CONTAINER_FILTERS)[number];
export const FILTER_STAGES: Record<'china' | 'sea' | 'arrived', ShipmentStage[]> = {
  china: SHIPMENT_STAGES.slice(0, stageIndex('in_transit')), sea: ['in_transit'], arrived: ['delivered'],
};

export const hasDeparted = (status: string) => stageIndex(status) >= stageIndex('in_transit');
/** Late: the preparation deadline (a Saudi calendar day) has passed and the container has not left yet. */
export const isLate = (c: { prepDeadlineOn: string | null; status: string }, today: string) =>
  !!c.prepDeadlineOn && c.prepDeadlineOn < today && !hasDeparted(c.status);

/** Stored upper-case without spaces: "msku 123456-7" → "MSKU1234567". */
export const cleanNumber = (v: string) => v.toUpperCase().replace(/[\s-]/g, '');
/** The customer's tracking number inside a shared container: container number + '-' + last four digits of their mobile. */
export const containerTrackingNo = (number: string, phone: string) => `${number}-${phone.replace(/\D/g, '').slice(-4)}`;

/** Each row's share of the total volume in %, one decimal; null for a row without a volume. */
export function shares(cbms: (number | null)[]) {
  const total = cbms.reduce<number>((a, v) => a + (v ?? 0), 0);
  return cbms.map((v) => (v == null || total <= 0 ? null : Math.round((v / total) * 1000) / 10));
}
