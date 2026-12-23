/**
 * Bytebeam platform metrics — the internal project's view of itself.
 *
 * Bytebeam publishes no SRE metrics, so these are inferred (research §4). What
 * keeps them honest is that they are derived from the same device data every
 * customer panel reads: MQTT connections are a real count of connected
 * devices per broker; actions in flight are a real count of `update_firmware`
 * updates still Running; the ingest spike is the actual backlog the regional
 * dip left behind, flushing. Only latency and error rates are free-standing
 * curves, and even they move with the same story windows.
 */

import { DEVICES, otaPlanFor, PLATFORM_NODES, type Device } from "../../catalog/fleet";
import { getStream, sends } from "../../catalog/streams";
import { fbm, hashString, noiseAt } from "./prng";
import { disconnectedSince, dipWindow, overnightStart, REGIONAL_DIP } from "./reporting";

const MIN_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** How long the dip's backlog takes to drain once devices reconnect. */
export const FLUSH_MS = 6 * MIN_MS;

const FIELD_DEVICES = DEVICES.filter((d) => d.fleetId !== "platform");

/** Which broker node a device's MQTT connection lands on. Stable per device. */
const BROKERS = PLATFORM_NODES.filter((n) => n.deviceClass === "mqtt_broker").map((n) => n.id);
const BY_BROKER = new Map<string, Device[]>(BROKERS.map((b) => [b, []]));
for (const d of FIELD_DEVICES) BY_BROKER.get(BROKERS[hashString(`${d.id}|broker`) % BROKERS.length]!)!.push(d);

const DISPATCHERS = PLATFORM_NODES.filter((n) => n.deviceClass === "action_dispatcher").map((n) => n.id);
/** Per dispatcher: [dispatchedAgoMs, endsAgoMs] of every update it is tracking. */
const BY_DISPATCHER = new Map<string, Array<readonly [number, number]>>(DISPATCHERS.map((id) => [id, []]));
for (const d of FIELD_DEVICES) {
  const plan = otaPlanFor(d);
  if (plan.dispatchedAgoSec === null) continue;
  const id = DISPATCHERS[hashString(`${d.id}|dispatcher`) % DISPATCHERS.length]!;
  BY_DISPATCHER.get(id)!.push([plan.dispatchedAgoSec * 1000, plan.dispatchedAgoSec * 1000 - plan.durationSec * 1000]);
}

interface StreamLoad {
  senders: number;
  dipSenders: number;
  overnightSenders: number;
  cadenceSec: number;
}
const LOAD = new Map<string, StreamLoad>();
function loadFor(streamName: string): StreamLoad {
  const cached = LOAD.get(streamName);
  if (cached) return cached;
  const stream = getStream(streamName);
  const load: StreamLoad = { senders: 0, dipSenders: 0, overnightSenders: 0, cadenceSec: stream?.cadenceSec ?? 60 };
  if (stream) {
    for (const d of FIELD_DEVICES) {
      if (!sends(d, stream)) continue;
      load.senders++;
      if (d.story?.regionalDip) load.dipSenders++;
      if (d.fleetId === "lectrix-blr") load.overnightSenders++;
    }
  }
  LOAD.set(streamName, load);
  return load;
}

function duty(t: number): number {
  const hour = ((t % DAY_MS) / HOUR_MS + 5.5) % 24;
  return Math.sin((hour / 24) * Math.PI * 2 - Math.PI / 2) * 0.5 + 0.5;
}

function inDip(t: number, now: number): boolean {
  return t >= now - REGIONAL_DIP.startAgoMs && t <= now - REGIONAL_DIP.endAgoMs + 4 * MIN_MS;
}

/** 0..1 — how far into the post-dip flush t is, 0 outside it. Front-loaded. */
function flushWeight(t: number, now: number): number {
  const start = now - REGIONAL_DIP.endAgoMs;
  if (t < start || t > start + FLUSH_MS) return 0;
  return 1 - (t - start) / FLUSH_MS;
}

/** A representative midnight-ish night share, for ingest only (cheap; the
 *  per-device rule lives in reporting.ts). */
function nightShare(t: number): number {
  const probe = FIELD_DEVICES.find((d) => d.fleetId === "lectrix-blr");
  return probe && overnightStart(probe, t) !== null ? 1 : 0;
}

export function platformValue(device: Device, streamName: string, fieldKey: string, t: number, now: number): number {
  const seed = hashString(`${device.id}|${streamName}.${fieldKey}`);
  const wander = fbm(seed, t / 180_000); // 0..1
  switch (`${streamName}.${fieldKey}`) {
    case "platform_ingest.messages_per_sec": {
      const load = loadFor(device.ingestStream ?? "");
      const perSec = 1 / load.cadenceSec;
      let live = load.senders * (0.82 + 0.12 * duty(t));
      if (inDip(t, now)) live -= load.dipSenders;
      live -= load.overnightSenders * nightShare(t);
      let rate = Math.max(live, 0) * perSec;
      // The dip's backlog: every message the dipped devices buffered, replayed
      // over FLUSH_MS. Twice the mean at the front of the flush, tapering out.
      const backlog = load.dipSenders * ((REGIONAL_DIP.startAgoMs - REGIONAL_DIP.endAgoMs) / 1000) * perSec;
      rate += (backlog / (FLUSH_MS / 1000)) * 2 * flushWeight(t, now);
      return rate * (0.96 + wander * 0.08);
    }
    case "platform_ingest.e2e_latency_ms": {
      let v = 180 + wander * 120;
      if (inDip(t, now)) v += 180;
      v += 2400 * flushWeight(t, now);
      if (noiseAt(seed, Math.floor(t / 300_000)) > 0.985) v += 900;
      return v;
    }
    case "platform_ingest.error_rate_pct":
      return 0.05 + wander * 0.15 + 1.6 * flushWeight(t, now);
    case "mqtt_broker.connections": {
      let n = 0;
      for (const d of BY_BROKER.get(device.id) ?? []) if (disconnectedSince(d, t, now) === null) n++;
      return n;
    }
    case "mqtt_broker.disconnects_per_min": {
      let v = 0.5 + wander * 2.5;
      // Dropouts spread over the dip's first four minutes.
      const dipStart = now - REGIONAL_DIP.startAgoMs;
      if (t >= dipStart && t <= dipStart + 4 * MIN_MS) {
        const members = (BY_BROKER.get(device.id) ?? []).filter((d) => dipWindow(d, now) !== null).length;
        v += members / 4;
      }
      return v;
    }
    case "action_dispatch.latency_ms": {
      let v = 210 + wander * 160;
      // Actions sent into the dip wait for a connection that is not there.
      if (inDip(t, now)) v += 1600;
      return v;
    }
    case "action_dispatch.success_pct": {
      let v = 99.3 + wander * 0.6;
      if (inDip(t, now)) v -= 6;
      return Math.min(v, 100);
    }
    case "action_dispatch.actions_in_flight": {
      const ago = now - t;
      let n = 0;
      for (const [dispatchedAgo, endsAgo] of BY_DISPATCHER.get(device.id) ?? []) if (ago <= dispatchedAgo && ago > endsAgo) n++;
      return n;
    }
    default:
      return 0;
  }
}
