/**
 * The page shown when there is nothing to show: an unknown URL, a screen that
 * crashed while drawing, or a server that did not give what the app starts from.
 *
 * It is written in the product's own voice on purpose. BytePrism's whole claim
 * is that it never draws a dead signal as live, so the missing page is reported
 * the way a silent device is: stale, last reading never, a dashed line where
 * the data stopped. The joke is the product's rule applied to itself, and the
 * facts on the card are true (the route really is unknown, nothing is
 * reporting). It never claims a team was alerted, or that data was saved or
 * lost, because the app cannot know either.
 *
 * Presentational and router-free so the error boundary, which sits outside the
 * router, can use it. Callers pass the actions.
 */

import type { ReactNode } from "react";
import type { ApiError } from "../shared/api/apiError";
import { errorCopy } from "../shared/api/errorCopy";

export type ErrorKind = "not-found" | "crashed" | "no-answer";

const COPY: Record<Exclude<ErrorKind, "no-answer">, { code: string; heading: string; body: string }> = {
  "not-found": {
    code: "Error 404",
    heading: "This page stopped reporting.",
    body: "Last reading: never. Rather than draw a flat line and call it live, we will just say it plainly: there is nothing at this address.",
  },
  crashed: {
    code: "Something broke",
    heading: "We lost signal on this one.",
    body: "This screen failed while drawing. It happens to the best fleets. Reloading usually brings it back, and the dashboards you saved in this browser are stored separately from the screen that failed.",
  },
};

/** A series that was fine, then stopped: solid up to the last reading, dashed
 *  and flat after it, the same convention the real charts use for stale data. */
function StaleSpark() {
  return (
    <svg viewBox="0 0 480 56" role="img" aria-label="A line that stops partway across, then continues dashed and flat" className="h-12 w-full">
      <rect x="262" y="2" width="216" height="52" rx="4" fill="var(--color-sunken)" />
      <polyline
        points="4,40 40,32 76,36 112,22 148,28 184,16 220,24 258,18"
        fill="none"
        stroke="var(--color-accent-mark)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="258" y1="18" x2="476" y2="18" stroke="var(--color-stale)" strokeWidth="2" strokeDasharray="4 5" strokeLinecap="round" />
      <circle cx="258" cy="18" r="3.5" fill="var(--color-surface)" stroke="var(--color-stale)" strokeWidth="2" />
    </svg>
  );
}

/** `error` is null when the reply came but could not be used. */
function noAnswer(what: string, error: ApiError | null) {
  // The reference has its own line on the card.
  const failed = error ? errorCopy({ ...error, ref: null }) : { heading: "We lost signal on this one.", body: "What came back could not be read." };
  return {
    code: error?.status ? `Error ${error.status}` : "No answer",
    heading: failed.heading,
    body: `The server did not return ${what}. ${failed.body} Nothing is shown rather than out-of-date figures.`,
  };
}

export function ErrorPage({
  kind,
  path,
  what = "this page",
  error = null,
  primary,
  secondary,
}: {
  kind: ErrorKind;
  /** The address that was not found; shown on the card. */
  path?: string;
  /** For "no-answer": what was asked for, and why it did not come. */
  what?: string;
  error?: ApiError | null;
  primary: ReactNode;
  secondary?: ReactNode;
}) {
  const copy = kind === "no-answer" ? noAnswer(what, error) : COPY[kind];
  const rows: [string, string][] =
    kind === "not-found"
      ? [
          ["route", path ?? "unknown"],
          ["status", "stale · no signal"],
          ["last reading", "never"],
          ["reporting", "0 of 1 pages"],
        ]
      : kind === "no-answer"
        ? [
            ["asked for", what],
            ["status", "stale · no signal"],
            ...(error?.ref ? [["reference", error.ref] as [string, string]] : []),
          ]
      : [
          ["status", "stale · render failed"],
          ["last reading", "just now, then silence"],
          ["reporting", "0 of 1 screens"],
        ];

  return (
    <section aria-labelledby="error-heading" className="mx-auto flex min-h-[60vh] w-full max-w-[560px] flex-col justify-center gap-6 px-5 py-12 text-ink">
      <div>
        <p className="font-mono text-[12px] font-semibold tracking-[0.08em] text-muted uppercase">{copy.code}</p>
        <h1 id="error-heading" className="mt-2 text-[32px] leading-[1.15] font-semibold tracking-[-0.02em]">
          {copy.heading}
        </h1>
        <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-muted">{copy.body}</p>
      </div>

      <div className="rounded-[var(--radius-panel)] border border-line bg-surface p-4">
        <StaleSpark />
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 border-t border-line pt-3 font-mono text-[12px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              {/* The route is user-controlled text: React escapes it, and it is
                  broken at any character so a long path cannot widen the card. */}
              <dd className="min-w-0 break-all text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {primary}
        {secondary}
      </div>
    </section>
  );
}

/** The two button looks, shared by every caller so they stay in step. */
export const errorPrimaryClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] bg-accent px-4 text-[14px] font-semibold text-accent-ink hover:bg-[color-mix(in_oklab,var(--color-accent)_88%,var(--color-ink))]";
export const errorSecondaryClass =
  "inline-flex min-h-[44px] items-center justify-center rounded-[var(--radius-control)] border border-line-strong bg-surface px-4 text-[14px] font-medium text-ink hover:bg-sunken";
