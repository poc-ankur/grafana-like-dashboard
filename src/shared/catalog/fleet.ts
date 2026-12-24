/**
 * Seeded projects and devices.
 *
 * Modelled the way Bytebeam sees tenants: one platform, several *projects*
 * ("a logical grouping of everything related to one kind of device" —
 * docs/research/bytebeam.md §2.1), each with its own device class, metadata
 * and firmware line. The app still calls the type `Fleet` internally because
 * that is what the scope store, URLs and tests already key on; the UI says
 * "Project".
 *
 * The Pune pilot exists so that stale, degraded and dead devices are real
 * members of the data set rather than a demo toggle — the six panel states have
 * to be reachable by filtering, not by faking. The scripted stories (bad
 * rollout, dead zone, thermal excursion…) are likewise properties of specific,
 * deterministically chosen devices, not flags a viewer can flip.
 *
 * Project names are fictional on purpose. Real Bytebeam customers appear in its
 * public logo strips, but this data is invented, and invented telemetry must
 * never sit under a real company's name.
 */

import { hashString, mulberry32 } from "../query/worker/prng";
import { FREIGHT_FLEET_ID, FREIGHT_ROUTE_NAMES } from "./routes";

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
/** Share of each project's devices in each cohort. */
const COHORT_MIX: readonly [number, number, number, number] = [0.05, 0.25, 0.35, 0.35];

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

/** Streams the platform ingests, one worker per stream. Listed here rather
 *  than derived from the stream catalog because the catalog imports nothing
 *  from here and this module must not import the catalog back. */
export const INGESTED_STREAMS = [
  "device_shadow",
  "battery",
  "motor",
  "vehicle",
  "gps",
  "action_status",
  "j1939_engine",
  "ev_powertrain",
  "tpms",
  "haul_trip",
  "bess",
  "uplink_system_stats",
] as const;

/** Bytebeam's own infrastructure, as nodes of the internal project. */
export const PLATFORM_NODES: ReadonlyArray<Pick<Device, "id" | "deviceClass" | "model" | "ingestStream">> = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `MQTT-BROKER-${i + 1}`, deviceClass: "mqtt_broker" as const, model: "rumqttd" })),
  ...INGESTED_STREAMS.map((s) => ({
    id: `INGEST-${s.toUpperCase().replace(/_/g, "-")}`,
    deviceClass: "ingest_worker" as const,
    model: "ingest-worker",
    ingestStream: s,
  })),
  ...Array.from({ length: 3 }, (_, i) => ({ id: `ACTION-DISPATCH-${i + 1}`, deviceClass: "action_dispatcher" as const, model: "action-dispatcher" })),
];

export const FLEETS: readonly Fleet[] = [
  {
    id: "zypp-del",
    name: "Metro Delivery 2W",
    region: "Delhi NCR",
    operator: "Fictional last-mile delivery operator",
    size: 1200,
    kind: "two_wheeler",
    mix: [0.94, 0.04, 0.015, 0.005],
  },
  {
    id: "lectrix-blr",
    name: "City Commuter 2W",
    region: "Bengaluru",
    operator: "Fictional commuter-scooter OEM",
    size: 400,
    kind: "two_wheeler",
    mix: [0.88, 0.08, 0.03, 0.01],
  },
  {
    id: "pilot-pnq",
    name: "Pune pilot",
    region: "Pune",
    operator: "Internal",
    size: 40,
    kind: "two_wheeler",
    mix: [0.55, 0.2, 0.15, 0.1],
  },
  {
    id: "haul-trk",
    name: "Long-haul Trucks",
    region: "Mumbai–Pune",
    operator: "Assumed tenant · not a Bytebeam customer",
    size: 320,
    kind: "truck",
    mix: [0.9, 0.06, 0.03, 0.01],
    assumed: true,
  },
  {
    id: FREIGHT_FLEET_ID,
    name: "National Freight Trucks",
    region: "Delhi–Mumbai",
    operator: "Fictional national freight carrier",
    size: 300,
    kind: "truck",
    mix: [0.9, 0.05, 0.035, 0.015],
  },
  {
    id: "bess-grid",
    name: "Grid Battery Storage",
    region: "Bengaluru",
    operator: "Fictional energy-storage operator",
    size: 120,
    kind: "bess",
    mix: [0.95, 0.03, 0.015, 0.005],
  },
  {
    id: "platform",
    name: "Bytebeam platform",
    region: "ap-south-1",
    operator: "Bytebeam (internal)",
    size: PLATFORM_NODES.length,
    kind: "platform",
    mix: [1, 0, 0, 0],
    internal: true,
  },
] as const;

const TWO_WHEELER_MODELS = ["EV-2W-A1", "EV-2W-A2", "EV-2W-B1"] as const;
const TWO_WHEELER_FIRMWARES = ["2.4.1", "2.5.0", "2.5.1-rc2"] as const;
const TRUCK_FIRMWARES = ["T4.2.0", "T4.2.1"] as const;
const BESS_FIRMWARES = ["B1.8.2"] as const;
const TRUCK_CORRIDORS = ["Mumbai–Pune", "Delhi–Jaipur", "Bengaluru–Chennai"] as const;
const BESS_SITES = ["Bengaluru", "Pune"] as const;

function pickHealth(r: number, mix: Fleet["mix"]): HealthClass {
  const [live, degraded, stale] = mix;
  if (r < live) return "live";
  if (r < live + degraded) return "degraded";
  if (r < live + degraded + stale) return "stale";
  return "dead";
}

/**
 * How long a device has been silent, by class. A "live" device is inside its
 * stream cadence; a "stale" one is minutes behind; a "dead" one is hours behind.
 * The panel never decides this — it reads it.
 */
function silenceFor(health: HealthClass, r: number): number {
  switch (health) {
    case "live":
      return Math.round(2 + r * 8);
    case "degraded":
      return Math.round(20 + r * 40);
    case "stale":
      return Math.round(180 + r * 600);
    case "dead":
      return Math.round(7200 + r * 36000);
  }
}

function pickCohort(r: number): Cohort {
  let acc = 0;
  for (let i = 0; i < COHORTS.length; i++) {
    acc += COHORT_MIX[i]!;
    if (r < acc) return COHORTS[i]!;
  }
  return "D";
}

/* ----------------------------------------------------------- OTA rollouts */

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

export const ROLLOUTS: Record<Exclude<FleetKind, "platform">, Rollout> = {
  // The bad rollout: cohort B fails at ~18% and rolls back (story 1).
  two_wheeler: {
    actionName: "update_firmware",
    targetVersion: "2.6.0",
    phaseStartedHoursAgo: { A: 6, B: 5, C: 1, D: null },
    outcomeMix: {
      A: [0.96, 0.04, 0],
      B: [0.7, 0.18, 0.12],
      C: [0.45, 0.03, 0.46],
      D: [0, 0, 0],
    },
    rollbackShare: 0.6,
  },
  truck: {
    actionName: "update_firmware",
    targetVersion: "T4.3.0",
    phaseStartedHoursAgo: { A: 8, B: 6, C: 3, D: 0.5 },
    outcomeMix: {
      A: [0.98, 0.02, 0],
      B: [0.97, 0.03, 0],
      C: [0.96, 0.03, 0.01],
      D: [0.1, 0.01, 0.6],
    },
    rollbackShare: 0.5,
  },
  bess: {
    actionName: "update_firmware",
    targetVersion: "B1.9.0",
    phaseStartedHoursAgo: { A: 31, B: 30, C: 28, D: 26 },
    outcomeMix: {
      A: [1, 0, 0],
      B: [0.99, 0.01, 0],
      C: [0.99, 0.01, 0],
      D: [0.99, 0.01, 0],
    },
    rollbackShare: 1,
  },
};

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

function planOta(id: string, kind: FleetKind, cohort: Cohort, previousFirmware: string): OtaPlan {
  const untargeted: OtaPlan = {
    outcome: "untargeted",
    dispatchedAgoSec: null,
    durationSec: 0,
    failedAtPct: 0,
    rolledBack: false,
    previousFirmware,
  };
  if (kind === "platform") return untargeted;
  const rollout = ROLLOUTS[kind];
  const startedH = rollout.phaseStartedHoursAgo[cohort];
  const rand = mulberry32(hashString(`${id}|ota`));
  const r = rand();
  const offsetSec = Math.round(rand() * 20 * 60); // dispatched within 20 min of the phase
  const durationSec = Math.round(240 + rand() * 660); // 4–15 min download + install
  const failedAtPct = Math.round(25 + rand() * 65);
  const rolledBack = rand() < rollout.rollbackShare;
  if (startedH === null) {
    return { ...untargeted, outcome: "scheduled" };
  }
  const phaseAgoSec = startedH * 3600;
  const dispatchedAgoSec = Math.max(phaseAgoSec - offsetSec, 60);
  const [done, failed, running] = rollout.outcomeMix[cohort];
  if (r < done) {
    // Completed by now by construction: duration never exceeds time since dispatch.
    return { outcome: "completed", dispatchedAgoSec, durationSec: Math.min(durationSec, dispatchedAgoSec - 30), failedAtPct, rolledBack: false, previousFirmware };
  }
  if (r < done + failed) {
    return { outcome: "failed", dispatchedAgoSec, durationSec: Math.min(durationSec, dispatchedAgoSec - 30), failedAtPct, rolledBack, previousFirmware };
  }
  if (r < done + failed + running) {
    // Still Running at now: the install is slower than the time since dispatch.
    return { outcome: "running", dispatchedAgoSec, durationSec: dispatchedAgoSec + 600 + Math.round(rand() * 3600), failedAtPct, rolledBack: false, previousFirmware };
  }
  return { outcome: "scheduled", dispatchedAgoSec: null, durationSec, failedAtPct, rolledBack: false, previousFirmware };
}

const OTA = new Map<string, OtaPlan>();

/** This device's part in its project's current `update_firmware` rollout. */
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

/* --------------------------------------------------------------- building */

function buildDevices(): Device[] {
  const out: Device[] = [];
  for (const fleet of FLEETS) {
    if (fleet.kind === "platform") {
      for (const node of PLATFORM_NODES) {
        out.push({
          ...node,
          fleetId: fleet.id,
          region: fleet.region,
          firmware: "2026.12.1",
          health: "live",
          silentForSec: 3,
          cohort: "A",
        });
      }
      continue;
    }
    // The health / model / firmware / silence draws keep their original order
    // so the original three projects' devices are unchanged. Everything added
    // since (cohort, powertrain, story membership) draws from its own stream.
    const rand = mulberry32(hashString(fleet.id));
    for (let i = 1; i <= fleet.size; i++) {
      const health = pickHealth(rand(), fleet.mix);
      const id = `${fleet.id.toUpperCase()}-${String(i).padStart(4, "0")}`;
      const extra = mulberry32(hashString(`${id}|meta`));
      const modelR = rand();
      const firmwareR = rand();
      const silenceR = rand();
      const cohort = pickCohort(extra());

      let device: Device;
      if (fleet.kind === "two_wheeler") {
        device = {
          id,
          fleetId: fleet.id,
          region: fleet.region,
          model: TWO_WHEELER_MODELS[Math.floor(modelR * TWO_WHEELER_MODELS.length)]!,
          firmware: TWO_WHEELER_FIRMWARES[Math.floor(firmwareR * TWO_WHEELER_FIRMWARES.length)]!,
          health,
          silentForSec: silenceFor(health, silenceR),
          deviceClass: "two_wheeler",
          cohort,
        };
      } else if (fleet.kind === "truck") {
        const electric = extra() < 0.31; // ~100 of 320
        const lanes: readonly string[] = fleet.id === FREIGHT_FLEET_ID ? FREIGHT_ROUTE_NAMES : TRUCK_CORRIDORS;
        device = {
          id,
          fleetId: fleet.id,
          region: lanes[Math.floor(extra() * lanes.length)]!,
          model: electric ? "TRK-E-55T" : modelR < 0.5 ? "TRK-D-49T" : "TRK-D-37T",
          firmware: TRUCK_FIRMWARES[Math.floor(firmwareR * TRUCK_FIRMWARES.length)]!,
          health,
          silentForSec: silenceFor(health, silenceR),
          deviceClass: electric ? "truck_ev" : "truck_diesel",
          cohort,
          powertrain: electric ? "electric" : "diesel",
          reefer: extra() < 0.3,
        };
      } else {
        device = {
          id,
          fleetId: fleet.id,
          region: BESS_SITES[Math.floor(extra() * BESS_SITES.length)]!,
          model: modelR < 0.6 ? "BESS-250kWh" : "BESS-500kWh",
          firmware: BESS_FIRMWARES[0],
          health,
          silentForSec: silenceFor(health, silenceR),
          deviceClass: "bess",
          cohort,
        };
      }
      out.push(device);
    }
  }
  assignStories(out);
  for (const d of out) {
    const fleet = FLEETS.find((f) => f.id === d.fleetId)!;
    const plan = planOta(d.id, fleet.kind, d.cohort, d.firmware);
    OTA.set(d.id, plan);
    if (plan.outcome === "completed" && fleet.kind !== "platform") d.firmware = ROLLOUTS[fleet.kind].targetVersion;
  }
  return out;
}

/**
 * Pick the story devices deterministically. Each story is a property of real,
 * named devices, so a viewer can drill into one and see the same thing the
 * fleet aggregate shows.
 */
function assignStories(devices: Device[]): void {
  // Story 4 — battery thermal excursion: six live Delhi NCR delivery scooters
  // on hardware variant B1. A delivery fleet, because one that is parked
  // overnight would not be reporting while it overheats.
  let thermal = 0;
  for (const d of devices) {
    if (thermal >= 6) break;
    if (d.fleetId === "zypp-del" && d.model === "EV-2W-B1" && d.health === "live" && noise01(`${d.id}|thermal`) < 0.05) {
      d.story = { ...d.story, thermal: true };
      thermal++;
    }
  }
  // One storage rack too, milder.
  const rack = devices.find((d) => d.fleetId === "bess-grid" && d.health === "live" && d.id.endsWith("0042"));
  if (rack) rack.story = { ...rack.story, thermal: true };

  // Story 2 — regional connectivity dip: ~35% of Delhi NCR devices.
  for (const d of devices) {
    if (d.fleetId === "zypp-del" && noise01(`${d.id}|dip`) < 0.35) d.story = { ...d.story, regionalDip: true };
  }

  // Story 5 — truck dead zone: ~25 trucks on the Mumbai–Pune ghat section are
  // inside it right now, silent for 6–12 minutes. Their buffered data has not
  // arrived yet, so they read stale — never as a flat live line.
  let inZone = 0;
  for (const d of devices) {
    if (inZone >= 25) break;
    if (d.fleetId === "haul-trk" && d.region === "Mumbai–Pune" && d.health === "live" && noise01(`${d.id}|zone`) < 0.3) {
      d.story = { ...d.story, deadZone: true };
      d.health = "stale";
      d.silentForSec = Math.round(360 + noise01(`${d.id}|zone-age`) * 360);
      inZone++;
    }
  }
}

function noise01(key: string): number {
  return mulberry32(hashString(key))();
}

export const DEVICES: readonly Device[] = buildDevices();

const BY_FLEET = new Map<string, Device[]>();
const BY_ID = new Map<string, Device>();
for (const d of DEVICES) {
  BY_ID.set(d.id, d);
  const list = BY_FLEET.get(d.fleetId);
  if (list) list.push(d);
  else BY_FLEET.set(d.fleetId, [d]);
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
