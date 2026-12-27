/**
 * Serverless proxy for the assistant: says what a message asks for.
 *
 * Deploy target: Vercel. The API key (OpenRouter's or Anthropic's, see
 * ./_lib/providers.ts) lives in this function's environment and never reaches
 * the bundle. The rules that keep this door narrow (same-origin
 * only, small strict bodies, server-built catalog, timeouts, limits) live in
 * ./_lib/assistant.ts, where they are tested; this file only wires them to a
 * request.
 *
 * The model is given the catalog and asked for one intent. It is not asked for
 * UI, for code, or for numbers. What it returns is reduced to a known shape here,
 * and everything it names is looked up in the browser before anything happens.
 *
 * A GET answers whether a model is set up, and nothing about which.
 */

import {
  MAX_ATTEMPTS,
  MAX_BODY_BYTES,
  RateLimiter,
  UPSTREAM_TIMEOUT_MS,
  buildSystemPrompt,
  isSameOrigin,
  parseBody,
  readModelReply,
} from "./_lib/assistant.js";
import { loadedCatalogVersion } from "../src/shared/catalog/snapshot.js";
import { ensureCatalog } from "./_lib/catalog.js";
import { getDb, hasDb } from "./_lib/db.js";
import { badMethod, fault, json, refuse } from "./_lib/http.js";
import { buildUpstreamRequest, extractText, parseReplyBody, resolveUpstream } from "./_lib/providers.js";

export const config = { runtime: "edge" };

const limiter = new RateLimiter();
let prompt: { version: number; text: string } | null = null;

/** The model is told about the catalog the database holds now. Null when there
 *  is no catalog to describe, in which case the model must not be asked. */
async function systemPrompt(): Promise<string | null> {
  try {
    if (hasDb()) await ensureCatalog(getDb());
  } catch (error) {
    console.error("[assistant] catalog unavailable:", error instanceof Error ? error.message : error);
  }
  const version = loadedCatalogVersion();
  if (version === null) return null;
  if (prompt?.version !== version) prompt = { version, text: buildSystemPrompt() };
  return prompt.text;
}


export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "POST" && request.method !== "GET") return badMethod("GET, POST");

  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  const upstreamConfig = resolveUpstream(env);
  if (!upstreamConfig) {
    // No key configured: the app uses built-in matching, which is a working
    // demo rather than an error. Only this code turns the model off in the
    // browser, so a passing outage below must not use it.
    return refuse(503, "not_configured", "not configured");
  }
  if (request.method === "GET") return json({ configured: true });

  // Cheap refusals first, so a bad caller never reaches the limiter or the model.
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!isSameOrigin(request.headers.get("origin"), host)) return refuse(403, "forbidden", "forbidden");

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return refuse(413, "too_large", "request too large");

  const body = parseBody(await request.text());
  if (!body.ok) return refuse(body.status, body.status === 413 ? "too_large" : "bad_request", body.error);

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limited = limiter.check(ip);
  if (!limited.ok) return refuse(429, "too_many", limited.reason, { "retry-after": String(limited.retryAfterSec) });

  const system = await systemPrompt();
  if (system === null) return fault("assistant", 503, "unavailable", "unavailable", "there is no catalog to describe");

  const outgoing = buildUpstreamRequest(upstreamConfig, system, JSON.stringify(body.request));

  // Free models are often busy or sloppy, and a second try frequently works, so
  // a busy answer (429/5xx) or a reply with no usable JSON is retried once. A
  // timeout or a network failure is not: it has already cost the full wait.
  let failure: { status: 502 | 504; error: string } = { status: 502, error: "upstream failed" };
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const tried = await askModel(upstreamConfig, outgoing);
    if (tried.ok) {
      const intent = readModelReply(tried.text);
      if (intent) return json(intent);
      console.error(`[assistant] ${upstreamConfig.provider} reply held no known intent (${tried.text.length} characters, model ${upstreamConfig.model}), attempt ${attempt}`);
      failure = { status: 502, error: "unparseable model output" };
      continue;
    }
    console.error(`[assistant] ${upstreamConfig.provider} ${tried.why} (model ${upstreamConfig.model}), attempt ${attempt}`);
    failure = { status: tried.status, error: tried.error };
    if (!tried.retryable) break;
  }
  return fault("assistant", failure.status, "upstream", failure.error, failure.error);
}

type Asked = { ok: true; text: string } | { ok: false; status: 502 | 504; error: string; why: string; retryable: boolean };

/** One call to the model service. Its own status and body are never passed on
 *  (they can name the key or the account); only a plain failure and a reason for
 *  the server's log. The client answers any failure with built-in matching. */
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
