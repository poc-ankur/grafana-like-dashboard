/**
 * The map's query: where each device was, and what it read, at a list of times.
 *
 * A device that is not reporting at a time keeps its last known position and
 * carries no value, so a silent truck can never be drawn as though it were
 * reading something now. "Not reporting" is judged against the time being
 * shown, not against the clock, which is what makes playback honest.
 */

import { selectDevices, type Device } from "../../../src/shared/catalog/fleet.js";
import { getField, getStream, sends } from "../../../src/shared/catalog/streams.js";
import type { QueryRequest, QueryResponse, TrackData, TrackDevice } from "../../../src/shared/query/types.js";
import { hasDataAt, makeSampler } from "./generator.js";
import { lastReadingBy } from "./reporting.js";

/** Most time steps one answer carries, whatever is asked. */
export const MAX_TRACK_STEPS = 600;

export function handleTrack(request: QueryRequest, took: () => number): QueryResponse {
  const bad = (message: string): QueryResponse => ({ status: "error", error: { code: "bad-request", message }, tookMs: took() });

  const gps = getStream("gps")!;
  const lat = getField("gps", "lat")!;
  const lon = getField("gps", "lon")!;

  const readings = [{ stream: request.stream, field: request.fields[0] ?? "" }, ...(request.size ? [request.size] : [])].map((r) => ({
    stream: getStream(r.stream),
    field: getField(r.stream, r.field),
    name: `${r.stream}.${r.field}`,
  }));
  for (const r of readings) {
    if (!r.stream || !r.field) return bad(`This panel uses data that doesn't exist: "${r.name}"`);
    if (r.field.kind === "text") return bad(`"${r.field.label}" is text, not a number, so it can't be charted.`);
  }

  const selected = selectDevices(request);
  if (selected.length === 0) return { status: "empty", reason: "no-devices", tookMs: took() };
  const located = selected.filter((d) => sends(d, gps, lat));
  if (located.length === 0) return { status: "empty", reason: "never-reported", tookMs: took() };
  const devices: readonly Device[] = request.cohort ? located.filter((d) => d.cohort === request.cohort) : located;
  if (devices.length === 0) return { status: "empty", reason: "no-devices", tookMs: took() };

  const now = Date.now();
  const cadenceMs = gps.cadenceSec * 1000;
  const to = Math.min(request.to, now);
  const wanted = Math.min(Math.max(request.maxPoints ?? 1, 1), MAX_TRACK_STEPS);
  // Never finer than the GPS cadence: there is no fix between two fixes.
  const steps = Math.min(wanted, Math.floor((to - request.from) / cadenceMs) + 1);
  const stepMs = steps > 1 ? (to - request.from) / (steps - 1) : 0;
  const times = Array.from({ length: steps }, (_, i) => (steps === 1 ? to : request.from + i * stepMs));

  const size = devices.length * steps;
  const data: TrackData = {
    times,
    devices: [],
    lat: new Float32Array(size),
    lon: new Float32Array(size),
    value: new Float32Array(size).fill(NaN),
    size: request.size ? new Float32Array(size).fill(NaN) : null,
    reporting: new Uint8Array(size),
  };

  let staleCount = 0;
  let newest = 0;
  devices.forEach((device, d) => {
    const at = makeSampler(device, "gps", lat, now);
    const on = makeSampler(device, "gps", lon, now);
    const samplers = readings.map((r) =>
      sends(device, r.stream!, r.field!) ? { stream: r.stream!, sample: makeSampler(device, r.stream!.name, r.field!, now) } : null,
    );
    const meta: TrackDevice = { id: device.id, region: device.region, health: device.health, lastAt: 0, sendsValue: samplers[0] !== null };

    times.forEach((t, s) => {
      const i = d * steps + s;
      const seen = lastReadingBy(device, t, now);
      const reporting = t - seen <= cadenceMs * 3;
      data.lat[i] = at(seen);
      data.lon[i] = on(seen);
      if (s === steps - 1) {
        meta.lastAt = seen;
        newest = Math.max(newest, seen);
        if (!reporting) staleCount++;
      }
      if (!reporting) return;
      data.reporting[i] = 1;
      samplers.forEach((entry, k) => {
        const into = k === 0 ? data.value : data.size;
        if (entry && into && hasDataAt(device, entry.stream, seen, now)) into[i] = entry.sample(seen);
      });
    });
    data.devices.push(meta);
  });

  return {
    status: "ok",
    series: [],
    rows: [],
    track: data,
    freshness: {
      lastAt: newest,
      expectedEverySec: gps.cadenceSec,
      stale: to - newest > cadenceMs * 3,
      staleCount,
      totalCount: devices.length,
    },
    tookMs: took(),
  };
}
