import 'server-only';
import type { ShipmentStage } from './stages';

/**
 * Tracking adapter. Today every event is typed by staff (ManualProvider). A tracking API (ShipsGo, track-trace, a
 * carrier's own API) plugs in by implementing this interface and being returned from getTrackingProvider() when
 * TRACKING_API_KEY is set. Events it returns are stored with source = 'api' by shipments/service.syncShipment.
 */
export type TrackingEvent = { stage: ShipmentStage; location: string | null; note: string | null; occurredAt: Date };

export type TrackableShipment = {
  id: number; trackingNo: string; mode: string | null; containerNo: string | null; blNo: string | null; carrier: string | null; providerRef: string | null;
};

export interface TrackingProvider {
  readonly id: 'manual' | (string & {});
  /** Whether events come in automatically (the staff page then shows the source and a sync button). */
  readonly automatic: boolean;
  /** Registers the shipment with the provider (container / B/L / AWB) and returns the provider's reference, if any. */
  register(s: TrackableShipment): Promise<string | null>;
  /** Events the provider knows about, oldest first. The caller stores only new ones. */
  fetchEvents(s: TrackableShipment): Promise<TrackingEvent[]>;
}

/** Events are entered by FXL staff in the console; nothing to fetch. */
export const ManualProvider: TrackingProvider = {
  id: 'manual',
  automatic: false,
  async register() { return null; },
  async fetchEvents() { return []; },
};

/**
 * The provider in use. When an API adapter is written, return it here when process.env.TRACKING_API_KEY is set, e.g.
 *   if (process.env.TRACKING_API_KEY) return shipsGoProvider(process.env.TRACKING_API_KEY);
 * Until then the key is ignored and tracking stays manual (no external calls are made).
 */
export function getTrackingProvider(): TrackingProvider {
  return ManualProvider;
}
