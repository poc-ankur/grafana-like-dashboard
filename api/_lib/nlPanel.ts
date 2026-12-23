/**
 * The rules behind /api/nl-panel, kept apart from the request handler so each
 * can be tested on its own. (The underscore folder is not deployed as a route.)
 *
 * The endpoint is a public door to a paid model, so every rule here exists to
 * keep that door narrow: only this site's own pages may use it, request bodies
 * are small and strictly shaped, the model is told about the real catalog by the
 * server (never by whatever the browser sends), and what comes back is trimmed
 * to the few fields a panel draft can contain before it leaves.
 *
 * Imports are limited to pure data modules (no React), so the edge function
 * bundle stays small.
 */

import { VIZ_IDS } from "../../src/shared/charts/vizIds";
import { STREAMS } from "../../src/shared/catalog/streams";
import { RANGES } from "../../src/shared/time";

/* ------------------------------------------------------------------ limits */

export const MAX_BODY_BYTES = 4_096;
export const MAX_PROMPT_CHARS = 400;
export const UPSTREAM_TIMEOUT_MS = 10_000;
/** A busy or sloppy free model often works on the second try. Two tries of at
 *  most 10s each also stay inside an edge function's 25s window. */
export const MAX_ATTEMPTS = 2;
export const PER_IP_PER_MINUTE = 10;
export const GLOBAL_PER_DAY = 400;

/** Anthropic's default; overridable without a code change (see providers.ts for
 *  the others). */
export const DEFAULT_MODEL = "claude-sonnet-5-5";

/** Enough for a small JSON draft, with room for a model that thinks aloud first. */
export const MAX_OUTPUT_TOKENS = 500;

/* ------------------------------------------------------------ prompt/catalog */

// These mirror panelSpec's enums. They are repeated here (not imported) because
// panelSpec pulls in the chart bodies; nlPanel.test.ts fails if they drift.
export const AGGREGATIONS = ["avg", "min", "max", "sum", "count", "last", "p95"] as const;
export const GROUPINGS = ["fleet", "region", "model", "firmware", "cohort", "device"] as const;
/** Rollout cohorts, a device metadata tag (src/shared/catalog/fleet.ts). */
export const COHORTS = ["A", "B", "C", "D"] as const;

/** The catalog the model is shown, built here from the real one. */
export function buildCatalog() {
  return STREAMS.map((s) => ({
    stream: s.name,
    label: s.label,
    fields: s.fields.map((f) => ({ key: f.key, label: f.label, kind: f.kind, ...(f.unit ? { unit: f.unit } : {}) })),
  }));
}

/** Every list the model may choose from is generated from the product's own
 *  definitions, so it cannot offer a chart type or range the product lacks. */
export function buildSystemPrompt(): string {
  return `You convert a request about Bytebeam device telemetry (EV, truck, battery-storage and platform projects) into a panel definition.

Return ONLY a JSON object, no prose and no code fences, with these optional keys:
  title       short panel title, under 60 characters
  viz         one of: ${VIZ_IDS.join(", ")}
  stream      a stream name from the catalog
  field       a field key from that stream
  aggregation one of: ${AGGREGATIONS.join(", ")}
  groupBy     one of: ${GROUPINGS.join(", ")} — or null
  cohort      one of: ${COHORTS.join(", ")} — only when the request names a rollout cohort, else null
  range       one of: ${RANGES.map((r) => r.key).join(", ")}

If the request could reasonably mean more than one field in the catalog, do NOT
pick one. Instead return:
  { "clarify": { "question": "...", "options": [ { "label": "...", "stream": "...", "field": "..." } ] } }

Never invent a stream or field that is not in the catalog. Never return numbers,
thresholds or data values — those are computed, not generated.

Catalog (streams and their fields):
${JSON.stringify(buildCatalog())}`;
}

/* ----------------------------------------------------------------- the door */

/**
 * Only this site's own pages may call the endpoint: the browser sends Origin on
 * a cross-site or same-site POST, and its host must be the host that was asked.
 * A request with no Origin is refused too. This stops other sites' pages and
 * casual scripts from borrowing the key; it is not authentication, since a
 * determined caller can forge headers, which is why the limits below also exist.
 */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export type BodyResult = { ok: true; prompt: string } | { ok: false; status: 400 | 413; error: string };

/** The body is read as text first so its size can be checked, then parsed
 *  strictly: anything but a JSON object with a non-empty string prompt is out. */
export function parseBody(text: string): BodyResult {
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return { ok: false, status: 413, error: "request too large" };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, error: "invalid json" };
  }
  const prompt = typeof body === "object" && body !== null ? (body as { prompt?: unknown }).prompt : undefined;
  if (typeof prompt !== "string" || !prompt.trim()) return { ok: false, status: 400, error: "empty prompt" };
  return { ok: true, prompt: prompt.trim().slice(0, MAX_PROMPT_CHARS) };
}

/* ------------------------------------------------------------- rate limiting */

export type LimitResult = { ok: true } | { ok: false; reason: string; retryAfterSec: number };

/**
 * A per-IP and a global cap. It lives in the memory of one function instance:
 * a new instance (a cold start, a second region) starts counting from zero, so
 * on its own it is a speed bump, not a guarantee. The hard guarantees are the
 * body and prompt caps, the origin rule and the upstream timeout; for a real
 * cap, add a Vercel Firewall rate-limit rule (free tier) in front of /api.
 */
export class RateLimiter {
  private readonly perIp = new Map<string, { count: number; resetAt: number }>();
  private day: { count: number; resetAt: number };
  private readonly perMinute: number;
  private readonly perDay: number;
  private readonly now: () => number;

  constructor(perMinute = PER_IP_PER_MINUTE, perDay = GLOBAL_PER_DAY, now: () => number = Date.now) {
    this.perMinute = perMinute;
    this.perDay = perDay;
    this.now = now;
    this.day = { count: 0, resetAt: now() + 86_400_000 };
  }

  check(ip: string): LimitResult {
    const now = this.now();
    if (now > this.day.resetAt) this.day = { count: 0, resetAt: now + 86_400_000 };
    if (this.day.count >= this.perDay) {
      return { ok: false, reason: "daily cap reached", retryAfterSec: Math.ceil((this.day.resetAt - now) / 1000) };
    }

    // Expired buckets are dropped as the map grows, so it cannot grow forever.
    if (this.perIp.size > 500) {
      for (const [key, bucket] of this.perIp) if (now > bucket.resetAt) this.perIp.delete(key);
    }

    const bucket = this.perIp.get(ip);
    if (!bucket || now > bucket.resetAt) {
      this.perIp.set(ip, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= this.perMinute) {
      return { ok: false, reason: "too many requests", retryAfterSec: Math.ceil((bucket.resetAt - now) / 1000) };
    } else {
      bucket.count += 1;
    }

    this.day.count += 1;
    return { ok: true };
  }
}

/* ------------------------------------------------------------ model output */

/**
 * The JSON object in a model's reply. Free and small models often ignore "no
 * prose, no fences": they add a sentence, a code fence, or both. So if the whole
 * text is not JSON, the outermost {...} in it is tried before giving up.
 */
function parseJsonObject(text: string): unknown {
  const attempt = (candidate: string): unknown => {
    try {
      return JSON.parse(candidate);
    } catch {
      return undefined;
    }
  };
  const whole = attempt(text.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim());
  if (whole !== undefined) return whole;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? attempt(text.slice(start, end + 1)) : undefined;
}

const clip = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value ? value.slice(0, max) : undefined;

/**
 * The model's text, reduced to what a draft may contain. Whatever else it said
 * is dropped, and every string is length-capped, so the response is the same
 * small shape no matter what came back. (The client still validates the result
 * against the live catalog before anything renders.)
 */
export function sanitizeDraft(text: string): Record<string, unknown> | null {
  const parsed = parseJsonObject(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const raw = parsed as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of ["title", "viz", "stream", "field", "aggregation", "range"] as const) {
    const value = clip(raw[key], key === "title" ? 80 : 60);
    if (value) out[key] = value;
  }
  if (raw.groupBy === null) out.groupBy = null;
  else {
    const groupBy = clip(raw.groupBy, 30);
    if (groupBy) out.groupBy = groupBy;
  }
  // Passed through short and as-is: the client normalises "cohort b" to B and
  // reports what it repaired, which it can only do if it sees the original.
  if (raw.cohort === null) out.cohort = null;
  else {
    const cohort = clip(raw.cohort, 20);
    if (cohort) out.cohort = cohort;
  }

  const clarify = raw.clarify as { question?: unknown; options?: unknown } | undefined;
  if (clarify && typeof clarify === "object" && Array.isArray(clarify.options)) {
    const options = clarify.options
      .slice(0, 6)
      .map((o: { label?: unknown; stream?: unknown; field?: unknown }) => ({
        label: clip(o?.label, 80),
        stream: clip(o?.stream, 60),
        field: clip(o?.field, 60),
      }))
      .filter((o) => o.label && o.stream && o.field);
    if (options.length) out.clarify = { question: clip(clarify.question, 200) ?? "Which did you mean?", options };
  }

  return Object.keys(out).length ? out : null;
}
