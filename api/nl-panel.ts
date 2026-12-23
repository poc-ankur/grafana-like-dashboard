/**
 * Serverless proxy for natural-language panel creation.
 *
 * Deploy target: Vercel. The API key lives in this function's environment and
 * never reaches the bundle. The function is rate-limited per IP and capped
 * globally, because a public demo should not be able to spend an unbounded
 * amount of somebody's money.
 *
 * The model is given the catalog and asked for a small JSON draft. It is not
 * asked for UI, for code, or for numbers. Everything it returns is validated
 * client-side against the live catalog before a panel appears.
 */

export const config = { runtime: "edge" };

const MODEL = "claude-sonnet-4-5";
const PER_IP_PER_MINUTE = 10;
const GLOBAL_PER_DAY = 400;

const SYSTEM = `You convert a request about Bytebeam device telemetry (EV, truck, battery-storage and platform projects) into a panel definition.

Return ONLY a JSON object, no prose and no code fences, with these optional keys:
  title       short panel title, under 60 characters
  viz         one of: timeseries, stat, bar, table, stateTimeline, gauge, histogram
  stream      a stream name from the catalog
  field       a field key from that stream
  aggregation one of: avg, min, max, sum, count, last, p95
  groupBy     one of: fleet, region, model, firmware, cohort, device — or null
  cohort      one of: A, B, C, D — only when the request names a rollout cohort, else null
  range       one of: 15m, 1h, 6h, 24h, 7d

If the request could reasonably mean more than one field in the catalog, do NOT
pick one. Instead return:
  { "clarify": { "question": "...", "options": [ { "label": "...", "stream": "...", "field": "..." } ] } }

Never invent a stream or field that is not in the catalog. Never return numbers,
thresholds or data values — those are computed, not generated.`;

interface Bucket {
  count: number;
  resetAt: number;
}

const ipBuckets = new Map<string, Bucket>();
let globalBucket: Bucket = { count: 0, resetAt: Date.now() + 86_400_000 };

function overLimit(ip: string): string | null {
  const now = Date.now();

  if (now > globalBucket.resetAt) globalBucket = { count: 0, resetAt: now + 86_400_000 };
  if (globalBucket.count >= GLOBAL_PER_DAY) return "daily cap reached";

  const bucket = ipBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    ipBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
  } else if (bucket.count >= PER_IP_PER_MINUTE) {
    return "too many requests";
  } else {
    bucket.count += 1;
  }

  globalBucket.count += 1;
  return null;
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const key = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.ANTHROPIC_API_KEY;
  if (!key) {
    // No key configured: the client falls through to recorded fixtures and the
    // local grammar, which is a working demo rather than an error.
    return new Response(JSON.stringify({ error: "not configured" }), { status: 503 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limited = overLimit(ip);
  if (limited) {
    return new Response(JSON.stringify({ error: limited }), { status: 429 });
  }

  const body = (await request.json()) as { prompt?: string; catalog?: unknown };
  const prompt = String(body.prompt ?? "").slice(0, 400);
  if (!prompt) return new Response(JSON.stringify({ error: "empty prompt" }), { status: 400 });

  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 400,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Catalog:\n${JSON.stringify(body.catalog ?? [])}\n\nRequest: ${prompt}`,
        },
      ],
    }),
  });

  if (!upstream.ok) {
    return new Response(JSON.stringify({ error: "upstream failed" }), { status: 502 });
  }

  const data = (await upstream.json()) as { content?: Array<{ type: string; text?: string }> };
  const text = data.content?.find((part) => part.type === "text")?.text ?? "";

  try {
    const parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()) as unknown;
    return new Response(JSON.stringify(parsed), { headers: { "content-type": "application/json" } });
  } catch {
    return new Response(JSON.stringify({ error: "unparseable model output" }), { status: 502 });
  }
}
