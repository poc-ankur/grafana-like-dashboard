/**
 * One panel's readings.
 *
 * Readings are computed from (catalog, request) alone: the answer is given as it
 * would be at the end of the window asked for. That makes it the same for
 * everyone asking the same thing, so Vercel's CDN and this server's small cache
 * can share it, and a free plan's CPU goes a long way.
 */

import { z } from "zod";
import { encodeResponse } from "../src/shared/query/wire.js";
import type { QueryRequest } from "../src/shared/query/types.js";
import { ensureCatalog } from "./_lib/catalog.js";
import { getDb } from "./_lib/db.js";
import { handle as runQuery } from "./_lib/engine/query.js";
import { badMethod, guarded, refuse, SHARED_30S } from "./_lib/http.js";

const DAY_MS = 86_400_000;
/** The longest range offered is 7 days; the extra day is slack for clocks. */
const MAX_WINDOW_MS = 8 * DAY_MS;

/* The endpoint is public, so what one request can cost is bounded here: times
 * near the present (a huge one would never let the generator's loop advance),
 * and answers no larger than anything the app itself asks for. */
const EARLIEST_MS = Date.UTC(2020, 0, 1);
const MAX_LINE_SERIES = 100;
const MAX_FLEET_TRACK_STEPS = 130;

const name = z.string().max(100);
const time = z
  .number()
  .min(EARLIEST_MS)
  .refine((t) => t <= Date.now() + DAY_MS, "time in the future");

const requestSchema = z
  .strictObject({
    mode: z.enum(["timeseries", "snapshot", "track"]).optional(),
    stream: name,
    fields: z.array(name).min(1).max(6),
    fleetId: name.optional(),
    deviceId: name.optional(),
    region: name.optional(),
    model: name.optional(),
    firmware: name.optional(),
    cohort: name.optional(),
    from: time,
    to: time,
    asOf: time.optional(),
    aggregation: z.enum(["avg", "min", "max", "sum", "count", "last", "p95"]).optional(),
    groupBy: z.enum(["fleet", "region", "model", "firmware", "cohort", "device"]).optional(),
    maxPoints: z.number().int().min(1).max(1000).optional(),
    seriesLimit: z.number().int().min(1).max(5000).optional(),
    rowOrder: z.literal("stale-first").optional(),
    size: z.strictObject({ stream: name, field: name }).optional(),
  })
  .refine((r) => r.to >= r.from && r.to - r.from <= MAX_WINDOW_MS, "window out of range")
  .refine((r) => r.mode === "snapshot" || (r.seriesLimit ?? 0) <= MAX_LINE_SERIES, "too many series")
  .refine((r) => r.mode !== "track" || r.deviceId !== undefined || (r.maxPoints ?? 0) <= MAX_FLEET_TRACK_STEPS, "too many steps");

const CACHE_LIMIT = 200;
/** Characters held across all entries, so a few large answers cannot fill memory. */
const CACHE_CHARS = 20_000_000;
const CACHE_MS = 30_000;
const cache = new Map<string, { at: number; body: string }>();
let held = 0;

function forget(key: string): void {
  held -= cache.get(key)?.body.length ?? 0;
  cache.delete(key);
}

function remember(key: string, at: number, body: string): void {
  forget(key);
  cache.set(key, { at, body });
  held += body.length;
  while (cache.size > CACHE_LIMIT || held > CACHE_CHARS) forget(cache.keys().next().value!);
}

export async function handle(request: Request): Promise<Response> {
  if (request.method !== "GET") return badMethod("GET");
  let asked: QueryRequest;
  try {
    const parsed = requestSchema.safeParse(JSON.parse(new URL(request.url, "http://local").searchParams.get("q") ?? ""));
    if (!parsed.success) return refuse(400, "bad_request", "bad request");
    asked = parsed.data;
  } catch {
    return refuse(400, "bad_request", "bad request");
  }

  return guarded("query", async () => {
    const catalog = await ensureCatalog(getDb());
    const now = Date.now();
    const key = `${catalog.version}|${JSON.stringify(asked)}`;
    const hit = cache.get(key);
    let body = hit && now - hit.at < CACHE_MS ? hit.body : null;
    if (body === null) {
      const response = runQuery({ ...asked, asOf: asked.asOf ?? asked.to }, null);
      body = JSON.stringify(encodeResponse(response));
      remember(key, now, body);
    }
    return new Response(body, { headers: { "content-type": "application/json", ...SHARED_30S } });
  });
}

export default { fetch: handle };
