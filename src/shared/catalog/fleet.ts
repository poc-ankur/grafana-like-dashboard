/**
 * Projects and devices, as loaded from the database.
 *
 * Modelled the way Bytebeam sees tenants: one platform, several *projects*
 * ("a logical grouping of everything related to one kind of device" —
 * docs/research/bytebeam.md §2.1), each with its own device class, metadata
 * and firmware line. The app still calls the type `Fleet` internally because
 * that is what the scope store, URLs and tests already key on; the UI says
 * "Project".
 *
 * The arrays here start empty and are filled once by `loadCatalog`
 * (snapshot.ts). They are filled in place, so every reader keeps the same
 * synchronous functions it always had.
 */


export type HealthClass = "live" | "degraded" | "stale" | "dead";

/**
 * What kind of hardware a device is. Streams declare which classes send them,
 * so a truck stream asked of a scooter project is "never reported", not zeros.
 */
export type DeviceClass =
  | "two_wheeler"
  | "truck_diesel"
  | "truck_ev"
  | "bess"
  | "mqtt_broker"
  | "ingest_worker"
  | "action_dispatcher";

export const DEVICE_CLASS_LABELS: Record<DeviceClass, string> = {
  two_wheeler: "Two-wheeler EV",
  truck_diesel: "Diesel truck",
  truck_ev: "Electric truck",
  bess: "Battery storage unit",
  mqtt_broker: "MQTT broker node",
  ingest_worker: "Ingest worker",
  action_dispatcher: "Action dispatcher",
};

/** Rollout cohorts — a device metadata tag. Bytebeam's own term for a rollout
 *  stage is an action *phase*; a cohort is the metadata-filtered device set a
 *  phase targets (research §2.4, inferred). */
export const COHORTS = ["A", "B", "C", "D"] as const;
export type Cohort = (typeof COHORTS)[number];
export const COHORT_LABELS: Record<Cohort, string> = {
  A: "Cohort A · test group",
  B: "Cohort B · phase 1",
  C: "Cohort C · phase 2",
  D: "Cohort D · phase 3",
};
export type FleetKind = "two_wheeler" | "truck" | "bess" | "platform";

export interface Fleet {
  id: string;
  name: string;
  /** Primary region — the one most of its devices sit in. */
  region: string;
  operator: string;
  size: number;
  kind: FleetKind;
  /** Weighted health mix: [live, degraded, stale, dead]. Must sum to 1. */
  mix: readonly [number, number, number, number];
  /** True for a tenant with no public Bytebeam source behind it. The UI labels
   *  it, and it must never be presented as a confirmed customer. */
  assumed?: boolean;
  /** True for Bytebeam's own infrastructure, as opposed to a customer project. */
  internal?: boolean;
}

export interface Device {
  id: string;
  fleetId: string;
  region: string;
  model: string;
  /** Current firmware — after any update_firmware this device has completed. */
  firmware: string;
  health: HealthClass;
  /** Seconds since this device last reported, as of "now". */
  silentForSec: number;
  deviceClass: DeviceClass;
  cohort: Cohort;
  /** Trucks only: which powertrain streams this device sends. */
  powertrain?: "diesel" | "electric";
  /** Trucks only: carries a refrigerated body and sends the `reefer` stream. */
  reefer?: boolean;
  /** Platform ingest workers only: the stream this worker ingests. */
  ingestStream?: string;
  /** Scripted story membership (docs/research/mock-data-plan.md §3). */
  story?: {
    thermal?: boolean;
    regionalDip?: boolean;
    deadZone?: boolean;
  };
}

export type PlatformNode = Pick<Device, "id" | "deviceClass" | "model" | "ingestStream">;

/**
 * One `update_firmware` rollout per project, phased by cohort. Times are hours
 * before "now", so the story always sits inside the default 6h window. `null`
 * means the phase has not been triggered yet.
 */
export interface Rollout {
  actionName: "update_firmware";
  targetVersion: string;
  /** Hours before now each cohort's phase was triggered. */
  phaseStartedHoursAgo: Record<Cohort, number | null>;
  /** Per cohort: [completed, failed, running] shares of dispatched devices. The
   *  remainder is still Scheduled (queued, not yet dispatched). */
  outcomeMix: Record<Cohort, readonly [number, number, number]>;
  /** Share of failed devices that were rolled back to their previous version. */
  rollbackShare: number;
}

export type OtaOutcome = "completed" | "failed" | "running" | "scheduled" | "untargeted";

/** One device's part in its project's rollout, all offsets relative to now. */
export interface OtaPlan {
  outcome: OtaOutcome;
  /** Seconds before now the device was dispatched; null if not yet. */
  dispatchedAgoSec: number | null;
  /** Seconds from dispatch to Completed / Failed (or, while Running, how long
   *  it will take — beyond now). */
  durationSec: number;
  /** Progress at which a failed update stopped, 0–100. */
  failedAtPct: number;
  rolledBack: boolean;
  previousFirmware: string;
}

export const FLEETS: Fleet[] = [];
export const DEVICES: Device[] = [];
/** Bytebeam's own infrastructure, as nodes of the internal project. */
export const PLATFORM_NODES: PlatformNode[] = [];
export const ROLLOUTS = {} as Record<Exclude<FleetKind, "platform">, Rollout>;

let generation = 0;
/** Changes on every load, so values derived from the catalog know to rebuild. */
export const catalogGeneration = (): number => generation;

const OTA = new Map<string, OtaPlan>();
const BY_FLEET = new Map<string, Device[]>();
const BY_ID = new Map<string, Device>();

/** Replace everything held here. Only `loadCatalog` calls this. */
export function loadFleets(
  fleets: readonly Fleet[],
  devices: ReadonlyArray<Device & { ota?: OtaPlan }>,
  rollouts: Partial<Record<Exclude<FleetKind, "platform">, Rollout>>,
): void {
  generation += 1;
  FLEETS.splice(0, FLEETS.length, ...fleets);
  DEVICES.length = 0;
  PLATFORM_NODES.length = 0;
  OTA.clear();
  BY_FLEET.clear();
  BY_ID.clear();
  for (const key of Object.keys(ROLLOUTS)) delete ROLLOUTS[key as keyof typeof ROLLOUTS];
  Object.assign(ROLLOUTS, rollouts);
  for (const { ota, ...device } of devices) {
    DEVICES.push(device);
    if (ota) OTA.set(device.id, ota);
    BY_ID.set(device.id, device);
    const list = BY_FLEET.get(device.fleetId);
    if (list) list.push(device);
    else BY_FLEET.set(device.fleetId, [device]);
    if (device.deviceClass === "mqtt_broker" || device.deviceClass === "ingest_worker" || device.deviceClass === "action_dispatcher") {
      PLATFORM_NODES.push({ id: device.id, deviceClass: device.deviceClass, model: device.model, ingestStream: device.ingestStream });
    }
  }
}

/** This device's part in its project's current `update_firmware` rollout. Only
 *  the server is sent these; in the browser every device reads as untargeted. */
export function otaPlanFor(device: Device): OtaPlan {
  return (
    OTA.get(device.id) ?? {
      outcome: "untargeted",
      dispatchedAgoSec: null,
      durationSec: 0,
      failedAtPct: 0,
      rolledBack: false,
      previousFirmware: device.firmware,
    }
  );
}

export function devicesIn(fleetId: string): readonly Device[] {
  return BY_FLEET.get(fleetId) ?? [];
}

export function getFleet(fleetId: string): Fleet | undefined {
  return FLEETS.find((f) => f.id === fleetId);
}

export function getDevice(deviceId: string): Device | undefined {
  return BY_ID.get(deviceId);
}

/** Region names this catalog has since renamed, so links shared before the
 *  rename still land on the devices they meant. */
const RENAMED_REGIONS: Record<string, string> = { Bangalore: "Bengaluru" };

export function canonicalRegion(name: string): string {
  return RENAMED_REGIONS[name] ?? name;
}

export interface DeviceFilter {
  fleetId?: string;
  deviceId?: string;
  region?: string;
  model?: string;
  firmware?: string;
  cohort?: string;
}

export function selectDevices(filter: DeviceFilter): readonly Device[] {
  if (filter.deviceId) {
    const one = getDevice(filter.deviceId);
    return one ? [one] : [];
  }
  let pool: readonly Device[] = filter.fleetId ? devicesIn(filter.fleetId) : DEVICES;
  if (filter.region) pool = pool.filter((d) => d.region === filter.region);
  if (filter.model) pool = pool.filter((d) => d.model === filter.model);
  if (filter.firmware) pool = pool.filter((d) => d.firmware === filter.firmware);
  if (filter.cohort) pool = pool.filter((d) => d.cohort === filter.cohort);
  return pool;
}
