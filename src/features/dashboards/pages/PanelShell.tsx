/**
 * PanelShell — the chrome every panel type shares.
 *
 * All six states live here, so no visualization has to remember to implement
 * them and none of them can drift apart. Freshness rides on the successful
 * result, which means staleness is rendered for free by every panel type that
 * will ever be added.
 */

import type { ReactNode } from "react";
import type { EmptyReason, Freshness, QueryResult, Series, SnapshotRow, TrackData } from "../../../shared/query/types";
import { ago, clockHM } from "../../../shared/time";
import { reportingLevel } from "../domain/orbitChrome";
import { Icon } from "../../../shared/ui/Icon";

interface PanelShellProps {
  title: string;
  subtitle?: string;
  /** The raw stream.field and its catalog description, for the tooltip. */
  subtitleDetail?: string;
  result: QueryResult;
  /** A later fetch is in flight for the data already on screen (live tick,
   *  filter change) — shows a quiet dot, never tears the panel down to a
   *  skeleton. True loading (no data yet) is read off result.status instead. */
  refreshing?: boolean;
  /** Stretch the body to the panel's height, for panels inside the grid. */
  fill?: boolean;
  /** Rendered only in the ok state, so children never handle undefined data. */
  children: (data: { series: Series[]; rows: SnapshotRow[]; freshness: Freshness; track?: TrackData }) => ReactNode;
  /** Words for an empty reason this kind of panel explains differently. */
  emptyCopy?: Partial<Record<EmptyReason, { title: string; body: string }>>;
  onClearFilters?: () => void;
  onWidenRange?: () => void;
  onExplain?: () => void;
  explaining?: boolean;
  summary?: { text: string; source: "model" | "computed" } | null;
  onDismissSummary?: () => void;
  /** Slot for the grid's drag handle and panel menu. */
  actions?: ReactNode;
  /** Set when the panel was made from a prompt. Provenance, not a state: it
   *  stays for the panel's life, so it is a quiet mark beside the title. */
  ai?: { prompt: string | null };
}

/** The "made with AI" mark: a sparkle — the same glyph as the ask bar's
 *  Generate button, so the two read as one idea. Hover shows the prompt that
 *  made it; the sr-only text carries the meaning for everyone else, since a
 *  tooltip alone reaches neither keyboard nor touch. */
function AiBadge({ prompt }: { prompt: string | null }) {
  return (
    <span
      className="ai-badge inline-flex shrink-0 text-accent-text"
      title={prompt ? `Created with AI from the prompt: “${prompt}”` : "Created with AI"}
    >
      <Icon name="sparkle" className="text-[11px]" />
      <span className="sr-only">Created with AI</span>
    </span>
  );
}

const EMPTY_COPY: Record<EmptyReason, { title: string; body: string; action?: "clear" | "widen" }> = {
  "no-devices": {
    title: "No devices match these filters",
    body: "No device in this project matches the current filters. Loosen one to bring devices back.",
    action: "clear",
  },
  "no-data-in-range": {
    title: "No readings in this window",
    body: "Devices are in scope but reported nothing here. A wider range usually finds the last reading.",
    action: "widen",
  },
  "never-reported": {
    title: "This project doesn't send this stream",
    body: "None of the devices in scope has ever reported it (a truck stream on a scooter project, say). Switch project or pick another stream.",
  },
};

/**
 * The words-only states: empty, error, and all-silent stale. A stat tile is
 * ~136px wide and ~145px tall, too small for a heading plus a sentence of
 * explanation, which used to overflow it. Centred, the overflow ran off both
 * ends and cut the heading too. So below 260px the explanation is visually
 * hidden but still read out, and the heading carries it as a tooltip.
 * `justify-center-safe` keeps the heading on screen if anything still
 * overflows.
 */
function StateMessage({
  heading,
  headingClassName,
  explanation,
  mono = false,
  children,
}: {
  heading: ReactNode;
  headingClassName: string;
  explanation: string;
  mono?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex h-full min-w-0 flex-col items-start justify-center-safe gap-1.5 py-2">
      <p className={"text-[13px] font-medium " + headingClassName} title={explanation}>
        {heading}
      </p>
      <p className={"max-w-[46ch] text-[12px] leading-relaxed text-muted @max-[260px]:sr-only" + (mono ? " font-mono" : "")}>
        {explanation}
      </p>
      {children}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse" aria-hidden="true">
      <div className="flex h-[110px] items-end gap-[3px] border-b border-l border-grid px-1 pb-1">
        {[38, 52, 44, 61, 55, 72, 66, 80, 74, 88, 82, 94].map((h, i) => (
          <div key={i} className="flex-1 rounded-sm bg-grid" style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="mt-3 h-2 w-24 rounded-full bg-grid" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

function FreshnessBadge({ freshness }: { freshness: Freshness }) {
  const label = ago(freshness.lastAt);

  if (freshness.stale) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-warn/15 px-2 py-0.5 text-[12px] text-warn-ink">
        <Icon name="clock" className="text-[10px]" />
        stale · last data {label}
      </span>
    );
  }

  return (
    <span className="@max-[300px]:hidden shrink-0 text-[12px] text-muted" title={`Expected every ${freshness.expectedEverySec}s`}>
      {label}
    </span>
  );
}

export function PanelShell({
  title,
  subtitle,
  subtitleDetail,
  result,
  refreshing = false,
  fill = false,
  children,
  emptyCopy,
  onClearFilters,
  onWidenRange,
  onExplain,
  explaining,
  summary,
  onDismissSummary,
  actions,
  ai,
}: PanelShellProps) {
  const body = fill ? "min-h-0 flex-1 overflow-hidden @container" : "@container";

  return (
    <section
      className={
        "card-edge group @container relative flex flex-col rounded-[var(--radius-panel)] p-[var(--spacing-panel)]" +
        (fill ? " h-full" : "")
      }
      aria-busy={result.status === "loading"}
    >
      {/* With an actions strip floating over the top-right corner, keep the
          header clear of the one icon that is always showing. */}
      <header className={"mb-2.5 flex items-start justify-between gap-2" + (actions ? " pr-8" : "")}>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1.5">
            {ai && <AiBadge prompt={ai.prompt} />}
            <h2 className="truncate text-[14px] font-semibold text-ink @max-[260px]:line-clamp-2 @max-[260px]:whitespace-normal" title={title}>
              {title}
            </h2>
          </div>
          {/* Drops before the title ever does: on a narrow panel, two
              truncated lines is worse than one, and the full string is
              still one hover away. */}
          {subtitle && (
            <p className="@max-[200px]:hidden mt-0.5 truncate text-[12px] text-muted" title={subtitleDetail ? `${subtitle}\n${subtitleDetail}` : subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {refreshing && (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-mark"
              title="Updating"
            />
          )}
          {result.status === "ok" && <FreshnessBadge freshness={result.freshness} />}
          {actions}
        </div>
      </header>

      <div className={body}>
        {result.status === "loading" && <Skeleton />}

        {result.status === "empty" && (
          <StateMessage heading={emptyCopy?.[result.reason]?.title ?? EMPTY_COPY[result.reason].title} headingClassName="text-ink" explanation={emptyCopy?.[result.reason]?.body ?? EMPTY_COPY[result.reason].body}>
            {EMPTY_COPY[result.reason].action === "clear" && onClearFilters && (
              <button
                type="button"
                onClick={onClearFilters}
                className="mt-1.5 min-h-[36px] rounded-[var(--radius-control)] bg-accent px-3 text-[13px] font-medium text-accent-ink"
              >
                Clear filters
              </button>
            )}
            {EMPTY_COPY[result.reason].action === "widen" && onWidenRange && (
              <button
                type="button"
                onClick={onWidenRange}
                className="mt-1.5 min-h-[36px] rounded-[var(--radius-control)] bg-accent px-3 text-[13px] font-medium text-accent-ink"
              >
                Widen to the next range
              </button>
            )}
          </StateMessage>
        )}

        {result.status === "error" && (
          <StateMessage
            heading={
              <>
                <Icon name="error" className="text-[14px]" />
                Query failed
              </>
            }
            headingClassName="flex items-center gap-1.5 text-crit-ink"
            explanation={result.error.message}
            mono
          >
            <button
              type="button"
              onClick={result.retry}
              className="mt-1.5 min-h-[36px] rounded-[var(--radius-control)] border border-line-strong px-3 text-[13px] font-medium text-ink"
            >
              Retry
            </button>
          </StateMessage>
        )}

        {result.status === "ok" && !result.track && result.series.length === 0 && result.rows.length === 0 ? (
          // The stale state with nothing to draw: every device in scope was
          // A map is not such a case: it still shows each device where it was.
          // silent for the whole window. Said in words, so it cannot be read
          // as an empty chart or a quiet fleet.
          <StateMessage
            heading={
              result.freshness.totalCount === 1
                ? "This device has been silent for the whole window"
                : `All ${result.freshness.totalCount} devices in scope have been silent for the whole window`
            }
            headingClassName="text-warn-ink"
            explanation={`Last data ${clockHM(result.freshness.lastAt)} (${ago(result.freshness.lastAt)}). Nothing is drawn rather than a line they did not send.`}
          />
        ) : (
          result.status === "ok" && children({ series: result.series, rows: result.rows, freshness: result.freshness, track: result.track })
        )}
      </div>

      {result.status === "ok" && (
        <footer className="mt-2 flex h-[22px] shrink-0 items-center justify-between gap-2">
          {/* One line, always — a wrapping footer steals height from small panels,
              which is how a stat tile ends up with its number cut in half. But
              this is the line that keeps the product honest, so it is never
              truncated: on a narrow panel it shortens to "N silent" (the count is
              what matters) and the full sentence stays in the tooltip. */}
          <p
            // Amber for a few silent devices, red once a tenth or more are — the
            // same reporting rule the Orbit dial and Ledger use.
            className={
              "shrink-0 text-[12px] whitespace-nowrap " +
              (reportingLevel(100 * (1 - result.freshness.staleCount / Math.max(result.freshness.totalCount, 1))) === "crit" ? "text-crit-ink" : "text-warn-ink")
            }
            title={
              result.freshness.staleCount > 0
                ? `${result.freshness.staleCount} of ${result.freshness.totalCount} devices have sent nothing for over three reporting intervals. They are excluded from this panel, not drawn as zero.`
                : undefined
            }
          >
            {result.freshness.staleCount > 0 && (
              <>
                <span className="@max-[260px]:hidden">
                  {result.freshness.staleCount}/{result.freshness.totalCount} not reporting
                </span>
                <span className="hidden @max-[260px]:inline @max-[110px]:hidden" aria-hidden="true">
                  {result.freshness.staleCount} silent
                </span>
                {/* Only the very narrowest tiles (under ~110px of footer): the count
                    alone, coloured by severity; the sentence is the tooltip. Wider
                    tiles keep "N silent", since a bare number says nothing. */}
                <span className="hidden items-center gap-1 @max-[110px]:inline-flex" aria-hidden="true">
                  <Icon name="dot" className="text-[5px]" />
                  {result.freshness.staleCount}
                </span>
              </>
            )}
          </p>
          {onExplain && (
            <button
              type="button"
              onClick={onExplain}
              disabled={explaining}
              // Revealed on hover or focus where a pointer exists (twelve always-on Explain
              // buttons across the stat row are noise); always shown on touch, and a
              // keyboard user reaches it, which reveals it.
              // In the narrowest tiles the footer is ~75px wide: the silent-device count
              // plus a 63px text button cannot share the line (the button ran off the
              // panel and under the resize grip). There it collapses to an icon, and
              // the aria-label keeps the accessible name.
              aria-label={explaining ? "Reading…" : "Explain"}
              className="shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[12px] text-muted hover:text-ink focus-visible:opacity-100 disabled:opacity-60 @max-[170px]:inline-flex @max-[170px]:size-[22px] @max-[170px]:items-center @max-[170px]:justify-center @max-[170px]:p-0 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100"
            >
              <span className="@max-[170px]:hidden">{explaining ? "Reading…" : "Explain"}</span>
              <Icon name="sparkle" className="hidden text-[11px] @max-[170px]:inline" />
            </button>
          )}
        </footer>
      )}

      {summary && (
        <div className="mt-2 rounded-[8px] bg-sunken p-2.5">
          <p className="text-[12px] leading-relaxed text-ink">{summary.text}</p>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-[12px] text-muted">
              {summary.source === "model" ? "phrased by model · figures computed" : "computed locally"}
            </span>
            {onDismissSummary && (
              <button type="button" onClick={onDismissSummary} className="text-[12px] text-muted hover:text-ink">
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
