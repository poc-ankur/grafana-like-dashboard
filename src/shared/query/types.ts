/**
 * The query contract, shared by the Worker and the main thread.
 *
 * The important shape here is QueryResult: a discriminated union, not an array
 * plus a few booleans. Every panel state the UI can render corresponds to a
 * variant, so no panel can forget to handle one — the type checker will not let
 * it. "Empty" carries a reason, because "no devices match your filters" and
 * "this stream has never reported" need different wording and different actions.
 */

export type Aggregation = "avg" | "min" | "max" | "sum" | "count" | "last" | "p95";

/**
 * Two shapes of answer, because two families of visualization need different
 * data. A line chart wants a series over time; a table or a histogram wants one
 * row per device at the latest reading. Asking the Worker for the right shape
 * is far cheaper than shipping a series per device and reducing it on the main
 * thread.
 */
/** "track" is the map's: positions over time (worker/track.ts). */
export type QueryMode = "timeseries" | "snapshot" | "track";

export interface QueryRequest {
  mode?: QueryMode;
  stream: string;
  fields: string[];
  /** Device selection. Omit deviceId for fleet scope. */
  fleetId?: string;
  deviceId?: string;
  region?: string;
  model?: string;
  firmware?: string;
  /** Rollout cohort — a device metadata tag (A–D). */
  cohort?: string;
  /** Absolute window in epoch ms, already resolved from the relative picker. */
  from: number;
  to: number;
  /** Answer as it would have been answered at this moment, epoch ms. Which
   *  devices count as silent is judged from here, so an old answer recomputes to
   *  the figures it first gave. Omit for now. Not used by track mode. */
  asOf?: number;
  /** Fleet scope requires one; device scope ignores it. */
  aggregation?: Aggregation;
  /** Split a fleet query into one series per group. */
  groupBy?: "fleet" | "region" | "model" | "firmware" | "cohort" | "device";
  /** Downsample target. The Worker never sends more points than the panel has pixels. */
  maxPoints?: number;
  /** Cap on returned series (timeseries) or rows (snapshot). */
  seriesLimit?: number;
  /** Snapshot mode: which rows survive `seriesLimit`. Omit for device order;
   *  "stale-first" puts silent devices first, then the oldest reading. */
  rowOrder?: "stale-first";
  /** Track mode only: a second reading, drawn as marker size. */
  size?: { stream: string; field: string };
}

export interface TrackDevice {
  id: string;
  region: string;
  health: string;
  /** Last reading at or before the final step. */
  lastAt: number;
  /** False when this hardware never sends the colour reading. */
  sendsValue: boolean;
}

/** Parallel arrays indexed by `device * times.length + step`, so a thousand
 *  devices over a hundred steps cross the Worker boundary cheaply. */
export interface TrackData {
  times: number[];
  devices: TrackDevice[];
  lat: Float32Array;
  lon: Float32Array;
  /** NaN where there is nothing to show: not reporting, or never sent. */
  value: Float32Array;
  size: Float32Array | null;
  /** 1 when the device was reporting at that step. */
  reporting: Uint8Array;
}

/** One device's latest reading. Tables, histograms and per-device bars read these. */
export interface SnapshotRow {
  deviceId: string;
  value: number;
  /** One entry per `QueryRequest.fields` past the first, same order — what
   *  bubbleScatter and radar read for their second (and further)
   *  axis. Undefined when the request asked for one field, which is every
   *  type except those three (see ADR 0002). Not part of any persisted
   *  contract — `QueryResult` is regenerated every query, never stored — so
   *  this is additive with no migration to carry. */
  extraValues?: number[];
  lastAt: number;
  stale: boolean;
  health: string;
  model: string;
  firmware: string;
  region: string;
  cohort: string;
}

export type Point = readonly [t: number, v: number];

export interface Series {
  key: string;
  label: string;
  points: Point[];
  /** Last reading this series actually has, epoch ms. */
  lastAt: number;
  /** True when lastAt is older than the stream cadence allows. */
  stale: boolean;
  /** How many underlying devices this series aggregates. 1 under device scope. */
  deviceCount: number;
  /** Of those, how many are stale and therefore excluded from the aggregate. */
  staleCount: number;
}

export interface Freshness {
  /** Newest reading across all series, epoch ms. */
  lastAt: number;
  expectedEverySec: number;
  stale: boolean;
  /** Devices in scope that are not reporting. Shown as a badge, never hidden. */
  staleCount: number;
  totalCount: number;
}

/** "never-reported": the devices in scope exist but none of them sends this
 *  stream at all (a truck stream on a scooter project). */
export type EmptyReason = "no-devices" | "no-data-in-range" | "never-reported";

export interface QueryError {
  code: "server-fault" | "bad-request" | "aborted";
  /** A short name for it, when the request itself failed. */
  heading?: string;
  message: string;
}

/** What the Worker sends back. */
export type QueryResponse =
  | { status: "ok"; series: Series[]; rows: SnapshotRow[]; track?: TrackData; freshness: Freshness; tookMs: number }
  | { status: "empty"; reason: EmptyReason; tookMs: number }
  | { status: "error"; error: QueryError; tookMs: number };

/** What a panel actually renders against — the response plus the in-flight state. */
export type QueryResult =
  | { status: "loading" }
  | {
      status: "ok";
      series: Series[];
      rows: SnapshotRow[];
      track?: TrackData;
      freshness: Freshness;
      tookMs: number;
      /** The latest refresh failed, so this is what was last received. */
      refreshFailed?: { dataFrom: number; retry: () => void };
    }
  | { status: "empty"; reason: EmptyReason }
  | { status: "error"; error: QueryError; retry: () => void };
