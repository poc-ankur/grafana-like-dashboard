/**
 * What went wrong with a request, in the terms the app acts on.
 *
 * Callers never look at a status number: they look at `kind`, and at `code` when
 * the server named a case of its own (see api/_lib/http.ts).
 */

export type ApiErrorKind =
  | "bad-request"
  | "too-large"
  | "signed-out"
  | "forbidden"
  | "not-found"
  | "conflict"
  | "too-many"
  | "server-fault"
  | "upstream"
  | "unavailable"
  | "offline"
  | "timeout"
  | "bad-reply"
  /** The caller gave up on it. Never shown. */
  | "cancelled";

export interface ApiError {
  kind: ApiErrorKind;
  /** Null when there was no reply. */
  status: number | null;
  code: string | null;
  /** The server's own sentence. Only sign-in shows it: the rest is ours to word. */
  serverText: string | null;
  /** Finds this failure in the server's log. */
  ref: string | null;
}

/** An ApiError for code that rejects rather than returns. */
export class ApiFailure extends Error {
  readonly error: ApiError;
  constructor(what: string, error: ApiError) {
    super(`${what} (${error.status ?? error.kind})`);
    this.name = "ApiFailure";
    this.error = error;
  }
}

const KINDS: Record<number, ApiErrorKind> = {
  401: "signed-out",
  403: "forbidden",
  404: "not-found",
  409: "conflict",
  413: "too-large",
  429: "too-many",
  502: "upstream",
  503: "unavailable",
  504: "upstream",
};

const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

/** `body` is whatever came back: the host's own error pages are not JSON. */
export function errorFromReply(status: number, body: unknown): ApiError {
  const said = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const ref = text(said.ref);
  return {
    kind: KINDS[status] ?? (status >= 500 ? "server-fault" : "bad-request"),
    status,
    code: text(said.code),
    serverText: text(said.error),
    ref: ref && /^[\w-]{1,40}$/.test(ref) ? ref : null,
  };
}

export const errorWithoutReply = (kind: "offline" | "timeout" | "bad-reply" | "cancelled", status: number | null = null): ApiError => ({ kind, status, code: null, serverText: null, ref: null });

/** Worth one more try: the server, or the way to it, was briefly not there. A
 *  500 is a bug and will fail again, and a timeout has already cost the wait. */
export const isPassing = (error: ApiError): boolean => error.kind === "upstream" || error.kind === "unavailable" || error.kind === "offline";
