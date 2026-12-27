/**
 * What every endpoint needs: JSON answers, a same-site check and one place
 * that turns a failure into a reply which gives nothing away.
 *
 * Every refusal reads { error, code, ref? }. `code` is what the browser may act
 * on. `ref` comes with a fault only and is on the matching log line, so what a
 * user reports can be found (docs/adr/0010-api-error-format.md).
 */

import { DbNotConfigured, DbUnreachable } from "./db.js";

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
}

/** A request turned down for a reason the caller can be told. */
export const refuse = (status: number, code: string, error: string, headers: Record<string, string> = {}): Response => json({ error, code }, status, headers);

/** Something failed on this side. The detail can name the database, a row or a
 *  model account, so it goes to the log only. */
export function fault(name: string, status: 500 | 502 | 503 | 504, code: string, error: string, detail: unknown): Response {
  const ref = crypto.randomUUID().slice(0, 8);
  console.error(`[${name}] ${ref}`, detail instanceof Error ? detail.message : detail);
  return json({ error, code, ref }, status);
}

export const badMethod = (allow: string): Response => refuse(405, "method_not_allowed", "method not allowed", { allow });

/** Shared by every viewer for 30s at Vercel's CDN, never kept by a browser. */
export const SHARED_30S = { "cache-control": "public, max-age=0, s-maxage=30" };

/** For requests that change something: a browser always names the page it came
 *  from, so another site's page cannot act with this user's cookie. */
export function fromThisSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export const clientIp = (request: Request): string => request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

export async function guarded(name: string, run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DbNotConfigured) return fault(name, 503, "db_not_configured", "database not configured", error);
    if (error instanceof DbUnreachable) return fault(name, 503, "db_unavailable", "unavailable", error);
    return fault(name, 500, "server_fault", "something broke", error);
  }
}
