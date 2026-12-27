/**
 * Stream catalog.
 *
 * What data exists, as loaded from the database by `loadCatalog`. The panel
 * editor populates its dropdowns from here, the query engine generates values
 * from the field descriptors here, and the AI layer is handed this catalog as
 * context so it can only ever name a field that exists.
 */

import type { DeviceClass } from "./fleet.js";

export type FieldKind = "numeric" | "enum" | "text";

/**
 * How a value moves over time — what the generator draws, and what a reader
 * should expect to see. "diurnal" is the original behaviour every pre-existing
 * field keeps.
 */
export type FieldShape =
  | "diurnal" // busier mornings and evenings
  | "steady" // flat with gentle wander
  | "spiky" // flat with occasional short spikes
  | "bursty" // small integer counts, mostly zero
  | "monotonic" // only ever climbs (cycle counts, odometers)
  | "sawtooth" // drains then refills (fuel, a truck's traction pack)
  | "step"; // holds a level for hours, then jumps (payload)

/**
 * Where a value comes from. Most fields are a device's own signal; the rest are
 * computed from other data so the stories stay internally consistent — an
 * "over temperature" alert is raised exactly when the cell temperature it
 * watches is over its threshold, not on an independent coin flip.
 */
export type FieldSource = "signal" | "ota" | "alert" | "platform" | "connectivity";

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  unit?: string;
  /** One line a fleet operator or firmware engineer can read in the picker. */
  description?: string;
  /** Plausible operating range. The generator stays inside it; gauges use it as a scale. */
  min?: number;
  max?: number;
  /** Typical resting value — the centre the generator wanders around. */
  base?: number;
  /** For enum fields, the complete set of states. */
  values?: readonly string[];
  /** Default warning / critical thresholds, where the domain has an obvious one. */
  warnAbove?: number;
  critAbove?: number;
  shape?: FieldShape;
  source?: FieldSource;
  /** Whole numbers only (counts, 0/1 flags). */
  integer?: boolean;
  /** Narrower than the stream's own device classes, when only some devices
   *  that send the stream carry this column. */
  deviceClasses?: readonly DeviceClass[];
}

export interface StreamSpec {
  name: string;
  label: string;
  description: string;
  /** Expected reporting interval. Freshness is judged against this, not a guess. */
  cadenceSec: number;
  /** Which device classes send this stream. A device outside this list has
   *  never reported it — a different empty from "nothing in this window". */
  deviceClasses: readonly DeviceClass[];
  /** Only devices with a refrigerated body send this stream. */
  reeferOnly?: boolean;
  /** Computed by the platform from device heartbeats rather than sent by any
   *  device, so it is never stale and excludes nobody. */
  derived?: boolean;
  fields: readonly FieldSpec[];
}

export const STREAMS: StreamSpec[] = [];

const STREAM_INDEX = new Map<string, StreamSpec>();

/** Replace everything held here. Only `loadCatalog` calls this. */
export function loadStreams(streams: readonly StreamSpec[]): void {
  STREAMS.splice(0, STREAMS.length, ...streams);
  STREAM_INDEX.clear();
  for (const s of streams) STREAM_INDEX.set(s.name, s);
}

export function getStream(name: string): StreamSpec | undefined {
  return STREAM_INDEX.get(name);
}

export function getField(streamName: string, fieldKey: string): FieldSpec | undefined {
  return getStream(streamName)?.fields.find((f) => f.key === fieldKey);
}

/** Flat "stream.field" list — what the AI layer is given as its vocabulary. */
export function fieldPaths(): string[] {
  return STREAMS.flatMap((s) => s.fields.map((f) => `${s.name}.${f.key}`));
}

/** The MQTT topic uplink publishes this stream on (research §2.2). */
export function mqttTopic(streamName: string): string {
  return `/tenants/{tenant_id}/devices/{device_id}/events/${streamName}/jsonarray`;
}

/**
 * Does a device of this class (and reefer fit) send this stream and field?
 * The answer decides between "never reported" and an ordinary empty.
 */
export function sends(
  device: { deviceClass: DeviceClass; reefer?: boolean },
  stream: StreamSpec,
  field?: FieldSpec,
): boolean {
  if (!stream.deviceClasses.includes(device.deviceClass)) return false;
  if (stream.reeferOnly && !device.reefer) return false;
  if (field?.deviceClasses && !field.deviceClasses.includes(device.deviceClass)) return false;
  return true;
}

/** "Max cell temperature · °C" — the one way a field is named in legends and tooltips. */
export function fieldDisplayName(field: FieldSpec): string {
  return field.unit ? `${field.label} · ${field.unit}` : field.label;
}
