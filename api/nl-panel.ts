/**
 * Serverless proxy for natural-language panel creation.
 *
 * Deploy target: Vercel. The API key (OpenRouter's or Anthropic's, see
 * ./_lib/providers.ts) lives in this function's environment and never reaches
 * the bundle. The rules that keep this door narrow (same-origin
 * only, small strict bodies, server-built catalog, timeouts, limits) live in
 * ./_lib/nlPanel.ts, where they are tested; this file only wires them to a
 * request.
 *
 * The model is given the catalog and asked for a small JSON draft. It is not
 * asked for UI, for code, or for numbers. Everything it returns is trimmed here
 * and validated client-side against the live catalog before a panel appears.
 */

import {
  MAX_ATTEMPTS,
  MAX_BODY_BYTES,
  RateLimiter,
  UPSTREAM_TIMEOUT_MS,
  buildSystemPrompt,
  isSameOrigin,
  parseBody,
  sanitizeDraft,
} from "./_lib/nlPanel";
import { buildUpstreamRequest, extractText, parseReplyBody, resolveUpstream } from "./_lib/providers";

export const config = { runtime: "edge" };

const limiter = new RateLimiter();
const SYSTEM = buildSystemPrompt();

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: "POST" });

  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const upstreamConfig = resolveUpstream(env);
  if (!upstreamConfig) {
    // No key configured: the client falls through to recorded fixtures and the
    // local grammar, which is a working demo rather than an error.
    return json({ error: "not configured" }, 503);
  }

  // Cheap refusals first, so a bad caller never reaches the limiter or the model.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!isSameOrigin(request.headers.get("origin"), host)) return json({ error: "forbidden" }, 403);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return json({ error: "request too large" }, 413);

  const body = parseBody(await request.text());
  if (!body.ok) return json({ error: body.error }, body.status);

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limited = limiter.check(ip);
  if (!limited.ok) return json({ error: limited.reason }, 429, { "retry-after": String(limited.retryAfterSec) });

  const outgoing = buildUpstreamRequest(upstreamConfig, SYSTEM, body.prompt);

  // Free models are often busy or sloppy, and a second try frequently works, so
  // a busy answer (429/5xx) or a reply with no usable JSON is retried once. A
  // timeout or a network failure is not: it has already cost the full wait.
  let failure: { status: 502 | 504; error: string } = { status: 502, error: "upstream failed" };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const tried = await askModel(upstreamConfig, outgoing);
    if (tried.ok) {
      const draft = sanitizeDraft(tried.text);
      if (draft) return json(draft);
      // A short preview of what came back instead, so "why" can be answered from
      // the server's own log (the key and the prompt are never in it).
      const preview = tried.text.replace(/\s+/g, " ").slice(0, 160);
      console.error(`[nl-panel] ${upstreamConfig.provider} reply had no usable JSON (${tried.text.length} characters, model ${upstreamConfig.model}), attempt ${attempt}: ${preview || "(empty)"}`);
      failure = { status: 502, error: "unparseable model output" };
      continue;
    }
    console.error(`[nl-panel] ${upstreamConfig.provider} ${tried.why} (model ${upstreamConfig.model}), attempt ${attempt}`);
    failure = { status: tried.status, error: tried.error };
    if (!tried.retryable) break;
  }
  return json({ error: failure.error }, failure.status);
}

type Asked = { ok: true; text: string } | { ok: false; status: 502 | 504; error: string; why: string; retryable: boolean };

/** One call to the model service. Its own status and body are never passed on
 *  (they can name the key or the account); only a plain failure and a reason for
 *  the server's log. The client answers any failure by using its local grammar. */
async function askModel(config: NonNullable<ReturnType<typeof resolveUpstream>>, outgoing: ReturnType<typeof buildUpstreamRequest>): Promise<Asked> {
  let upstream: Response;
  try {
    upstream = await fetch(outgoing.url, {
      method: "POST",
      headers: outgoing.headers,
      body: outgoing.body,
      // A hung upstream must not hold the function (and the user) open.
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (error) {
    return { ok: false, status: 504, error: "upstream unavailable", why: `unreachable (${error instanceof Error ? error.name : "error"})`, retryable: false };
  }

  if (!upstream.ok) {
    return { ok: false, status: 502, error: "upstream failed", why: `answered ${upstream.status}`, retryable: upstream.status === 429 || upstream.status >= 500 };
  }

  try {
    return { ok: true, text: extractText(config.provider, parseReplyBody(await upstream.text())) };
  } catch {
    return { ok: false, status: 502, error: "upstream failed", why: "sent a reply that was not JSON", retryable: true };
  }
}
