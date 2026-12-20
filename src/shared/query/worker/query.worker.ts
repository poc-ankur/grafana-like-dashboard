/// <reference lib="webworker" />

/**
 * The query Worker.
 *
 * Generation, aggregation and downsampling all happen here. The main thread
 * never receives raw cadence data — at most one point per horizontal pixel of
 * the panel that asked. That is the single biggest reason 24 live panels stay
 * inside a 16ms frame.
 */

import { getField, getStream } from "../../catalog/streams";
import { selectDevices, type Device } from "../../catalog/fleet";
import { aggregateSeries, deviceSeries, lastSeenAt, sampleEnum, sampleField } from "./generator";
import { lttb } from "./lttb";
import type {
  Freshness,
  Point,
  QueryRequest,
  QueryResponse,
  Series,
  SnapshotRow,
  WorkerRequestMessage,
  WorkerResponseMessage,
} from "../types";

function groupKey(device: Device, groupBy: QueryRequest["groupBy"]): string {
  switch (groupBy) {
    case "region":
      return device.region;
    case "model":
      return device.model;
    case "firmware":
      return device.firmware;
    case "device":
      return device.id;
    case "fleet":
    default:
      return device.fleetId;
  }
}

/** Exported so tests can call the Worker's request handling directly, with no
 *  `postMessage` round trip and no webworker environment required. */
export function handle(request: QueryRequest, fault: WorkerRequestMessage["fault"]): QueryResponse {
  const started = performance.now();
  const took = () => Math.round((performance.now() - started) * 10) / 10;

  if (fault === "error") {
    return { status: "error", error: { code: "worker-fault", message: "Injected fault (demo control)" }, tookMs: took() };
  }
  if (fault === "empty") {
    return { status: "empty", reason: "no-data-in-range", tookMs: took() };
  }

  const stream = getStream(request.stream);
  if (!stream) {
    return { status: "error", error: { code: "bad-request", message: `Unknown stream "${request.stream}"` }, tookMs: took() };
  }
  const fieldKey = request.fields[0];
  const field = fieldKey ? getField(request.stream, fieldKey) : undefined;
  if (!field) {
    return {
      status: "error",
      error: { code: "bad-request", message: `Unknown field "${fieldKey}" on ${request.stream}` },
      tookMs: took(),
    };
  }
  if (field.kind === "text") {
    // Series points and SnapshotRow.value are both numbers — no code path has
    // a textual value to put there. Fabricating one is exactly the kind of
    // misrepresentation this app exists to avoid, so this is refused outright
    // rather than silently coerced.
    return {
      status: "error",
      error: { code: "bad-request", message: `"${field.label}" is a text field and has no numeric value to chart.` },
      tookMs: took(),
    };
  }

  // bubbleScatter, radar and geoScatter ask for more than one field (ADR
  // 0002) — validated the same way as the primary field, so an unknown or
  // text extra field is refused rather than silently sampled as zero.
  const extraFieldKeys = request.fields.slice(1);
  const extraFields = extraFieldKeys.map((key) => getField(request.stream, key));
  for (let i = 0; i < extraFields.length; i++) {
    const extra = extraFields[i];
    if (!extra) {
      return { status: "error", error: { code: "bad-request", message: `Unknown field "${extraFieldKeys[i]}" on ${request.stream}` }, tookMs: took() };
    }
    if (extra.kind === "text") {
      return { status: "error", error: { code: "bad-request", message: `"${extra.label}" is a text field and has no numeric value to chart.` }, tookMs: took() };
    }
  }

  const devices = selectDevices({
    fleetId: request.fleetId,
    deviceId: request.deviceId,
    region: request.region,
    model: request.model,
    firmware: request.firmware,
  });

  // Three different empties, three different fixes. The UI needs to tell them apart.
  if (devices.length === 0) {
    return { status: "empty", reason: "no-devices", tookMs: took() };
  }

  const now = Date.now();
  const maxPoints = request.maxPoints ?? 400;
  const series: Series[] = [];
  const rows: SnapshotRow[] = [];
  let staleTotal = 0;

  if (request.mode === "snapshot") {
    // One row per device at its own last reading. A device that stopped
    // reporting still appears — flagged, with the age of its last value —
    // rather than vanishing from the table as though it never existed.
    const limit = request.seriesLimit ?? 200;

    // Staleness is counted over the whole matching fleet, not just the rows a
    // capped table actually renders — a 200-row limit on a 1,200-device fleet
    // must not make the "X not reporting" count look smaller than it is.
    for (const device of devices) {
      const seen = Math.min(lastSeenAt(device, now), request.to);
      if (now - seen > stream.cadenceSec * 3000) staleTotal++;
    }

    for (const device of devices.slice(0, limit)) {
      const seen = Math.min(lastSeenAt(device, now), request.to);
      const stale = now - seen > stream.cadenceSec * 3000;
      rows.push({
        deviceId: device.id,
        value:
          field.kind === "enum"
            ? sampleEnum(device, request.stream, field, seen)
            : sampleField(device, request.stream, field, seen, now),
        extraValues:
          extraFields.length > 0
            ? extraFields.map((extra) =>
                extra!.kind === "enum" ? sampleEnum(device, request.stream, extra!, seen) : sampleField(device, request.stream, extra!, seen, now),
              )
            : undefined,
        lastAt: seen,
        stale,
        health: device.health,
        model: device.model,
        firmware: device.firmware,
        region: device.region,
      });
    }
    if (rows.length === 0) {
      return { status: "empty", reason: "no-data-in-range", tookMs: took() };
    }
  } else if (request.deviceId) {
    // Device scope: raw cadence, then shape-preserving downsample.
    const device = devices[0]!;
    const raw = deviceSeries(device, request.stream, fieldKey, request.from, request.to, now);
    if (raw && raw.points.length > 0) {
      const silentFor = (now - lastSeenAt(device, now)) / 1000;
      const stale = silentFor > stream.cadenceSec * 3;
      if (stale) staleTotal = 1;
      series.push({
        key: device.id,
        label: device.id,
        points: lttb(raw.points as Point[], maxPoints) as Point[],
        lastAt: raw.lastAt,
        stale,
        deviceCount: 1,
        staleCount: stale ? 1 : 0,
      });
    }
  } else {
    // Fleet scope: aggregate, optionally split into groups.
    const aggregation = request.aggregation ?? "avg";

    // Staleness is a property of the whole matching fleet, not of however many
    // groups actually get drawn — capping the legend to the top N groups (or a
    // group being entirely silent and so producing no points) must not make
    // the fleet look healthier than it is.
    for (const device of devices) {
      if (now - lastSeenAt(device, now) > stream.cadenceSec * 3000) staleTotal++;
    }

    const groups = new Map<string, Device[]>();
    if (request.groupBy) {
      for (const d of devices) {
        const k = groupKey(d, request.groupBy);
        const list = groups.get(k);
        if (list) list.push(d);
        else groups.set(k, [d]);
      }
    } else {
      groups.set("all", devices as Device[]);
    }

    // Hard cap: a legend with 40 entries helps nobody, and the palette is
    // assigned in fixed order and never cycled.
    const ordered = [...groups.entries()]
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, request.seriesLimit ?? 6);

    for (const [key, members] of ordered) {
      const agg = aggregateSeries(members, request.stream, fieldKey, request.from, request.to, now, aggregation, maxPoints);
      if (!agg || agg.points.length === 0) continue;
      series.push({
        key,
        label: key === "all" ? `${aggregation} across ${members.length}` : key,
        points: agg.points as Point[],
        lastAt: agg.lastAt,
        // A group reads as stale only when every one of its members is —
        // partial silence is already visible via staleCount/deviceCount, and
        // drawing the whole line stale would hide the data that is still live.
        stale: agg.staleCount === members.length,
        deviceCount: members.length,
        staleCount: agg.staleCount,
      });
    }
  }

  if (series.length === 0 && rows.length === 0) {
    // Every selected device has a bounded reporting history in this generator
    // (even a "dead" device went silent at most ~12h ago — see fleet.ts's
    // silenceFor) — there is no device that has genuinely never reported.
    // A window this narrow finding nothing is always "not within this window",
    // never "never reported"; that reason is kept for a real backend that can
    // actually distinguish a device that has truly never phoned home.
    return { status: "empty", reason: "no-data-in-range", tookMs: took() };
  }

  // Freshness is a property of the devices, not of the chart's bucket size.
  // An aggregate bucket can legitimately end a minute before "now" on a 6h
  // window without anything being wrong — judging staleness on the last bucket
  // would flag every healthy fleet panel as stale.
  let newestReading = 0;
  for (const device of devices) {
    const seen = lastSeenAt(device, now);
    if (seen > newestReading) newestReading = seen;
  }
  const reportedAt = Math.min(newestReading, request.to);

  const freshness: Freshness = {
    lastAt: reportedAt,
    expectedEverySec: stream.cadenceSec,
    stale: now - reportedAt > stream.cadenceSec * 3000,
    staleCount: staleTotal,
    totalCount: devices.length,
  };

  return { status: "ok", series, rows, freshness, tookMs: took() };
}

// Guarded so this module can be imported directly in a plain Node test
// environment (no `self`) to exercise `handle` without a worker thread.
if (typeof self !== "undefined") {
  self.onmessage = (event: MessageEvent<WorkerRequestMessage>) => {
    const { id, request, fault } = event.data;
    const response = handle(request, fault);
    const message: WorkerResponseMessage = { id, response };
    (self as unknown as Worker).postMessage(message);
  };
}
