/**
 * PanelShell — the chrome every panel type shares.
 *
 * All six states live here, so no visualization has to remember to implement
 * them and none of them can drift apart. Freshness rides on the successful
 * result, which means staleness is rendered for free by every panel type that
 * will ever be added.
 */

import { Chip } from "../../../shared/ui/Chip";
import type { HTMLAttributes, ReactNode } from "react";
import type { EmptyReason, Freshness, QueryResult, Series, SnapshotRow, TrackData } from "../../../shared/query/types";
import { ago, clockHM } from "../../../shared/time";
import { Icon } from "../../../shared/ui/Icon";
import { helpTarget } from "../../../shared/help/targets";
import { SilentCount } from "./SilentCount";

/** Makes the header the grip the panel is dragged by. */
export interface DragGrip {
  ref: (element: HTMLElement | null) => void;
  listeners: HTMLAttributes<HTMLElement> | undefined;
}

interface PanelShellProps {
  dragGrip?: DragGrip;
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
  onInvestigate?: () => void;
  /** Keep Investigate in sight rather than on hover: there is one panel to look
   *  at, not a board of them. */
  investigateShown?: boolean;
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
    body: "No device in this fleet matches the current filters. Loosen one to bring devices back.",
    action: "clear",
  },
  "no-data-in-range": {
    title: "No readings in this window",
    body: "Devices are in scope but reported nothing here. A wider range usually finds the last reading.",
    action: "widen",
  },
  "never-reported": {
    title: "This fleet doesn't send this stream",
    body: "None of the devices in scope has ever reported it (a truck stream on a scooter fleet, say). Switch fleet or pick another stream.",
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
      <Chip tone="warn" dot={false} className="shrink-0 @max-[200px]:px-1.5 @max-[200px]:text-[11px]">
        <span className="inline-flex @max-[200px]:hidden">
          <Icon name="clock" className="text-[10px]" />
        </span>
        <span>
          stale · <span className="@max-[200px]:sr-only">last data </span>
          {label}
        </span>
      </Chip>
    );
  }

  return (
    <span className="@max-[300px]:hidden shrink-0" title={`Expected every ${freshness.expectedEverySec}s`}>
      <Chip>{label}</Chip>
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
  onInvestigate,
  investigateShown = false,
  actions,
  ai,
  dragGrip,
}: PanelShellProps) {
  // Too long to share a line with the title on a narrow panel, and never hidden
  // to save room: there it takes the line below the title instead.
  const staleBadge = result.status === "ok" && !result.refreshFailed && result.freshness.stale;
  const body = fill ? "min-h-0 flex-1 overflow-hidden @container" : "@container";

  return (
    <section
      className={
        "panel-card group @container relative flex flex-col rounded-[var(--radius-card)] p-[var(--spacing-panel)]" +
        (fill ? " h-full" : "")
      }
      aria-busy={result.status === "loading"}
      data-panel-state={result.status}
    >
      {/* With an actions strip floating over the top-right corner, keep the
          header clear of the two icons that are always showing. */}
      <header
        ref={dragGrip?.ref}
        {...dragGrip?.listeners}
        title={dragGrip ? "Drag to move · or focus the panel and press Space" : undefined}
        className={
          "panel-head mb-3 flex items-start justify-between gap-2" +
          (actions ? " pr-12" : "") +
          (staleBadge ? " @max-[380px]:flex-wrap @max-[380px]:gap-y-1" : "") +
          (dragGrip ? " cursor-grab touch-none select-none active:cursor-grabbing" : "")
        }
      >
        <div className={"min-w-0" + (staleBadge ? " @max-[380px]:basis-full" : "")}>
          <div className="flex min-w-0 items-center gap-1.5">
            {/* A mouse gets the grab cursor over the header; a finger gets this. */}
            {dragGrip && <Icon name="grip" className="panel-grip shrink-0 text-[12px] text-muted" />}
            {ai && <AiBadge prompt={ai.prompt} />}
            <h2 className="panel-title truncate text-[15px] font-medium text-ink @max-[260px]:text-[13px] @max-[260px]:line-clamp-2 @max-[260px]:whitespace-normal" title={title}>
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
              className="panel-updating h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-accent-mark"
              title="Updating"
            />
          )}
          {result.status === "ok" && !result.refreshFailed && <FreshnessBadge freshness={result.freshness} />}
          {actions}
        </div>
      </header>

      {result.status === "ok" && result.refreshFailed && (
        // The data stays up, but never as if it were current.
        <p role="status" className="mb-1 flex flex-wrap items-center gap-x-2 text-[12px] text-warn-ink">
          <span>Couldn’t refresh, showing data from {clockHM(result.refreshFailed.dataFrom)}</span>
          <button type="button" onClick={result.refreshFailed.retry} className="font-medium underline">
            Retry
          </button>
        </p>
      )}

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
                {result.error.heading ?? "Query failed"}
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
        <footer className="relative mt-2 flex h-[22px] shrink-0 items-center justify-between gap-2">
          {/* One line, always: a wrapping footer steals height from small panels,
              which is how a stat tile ends up with its number cut in half. */}
          <SilentCount freshness={result.freshness} />
          {onInvestigate && (
            <button
              type="button"
              {...helpTarget("investigate")}
              onClick={onInvestigate}
              // Revealed on hover or focus where a pointer exists (twelve always-on Investigate
              // buttons across the stat row are noise); always shown on touch, and a
              // keyboard user reaches it, which reveals it.
              // In the narrowest tiles the footer is ~75px wide: the silent-device count
              // plus a text button cannot share the line (the button ran off the
              // panel and under the resize grip). There it collapses to an icon, and
              // the aria-label keeps the accessible name.
              aria-label={`Investigate ${title}`}
              title="Investigate in the assistant"
              className={
                "shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[12px] text-muted hover:text-ink focus-visible:opacity-100 @max-[170px]:inline-flex @max-[170px]:size-[22px] @max-[170px]:items-center @max-[170px]:justify-center @max-[170px]:p-0" +
                (investigateShown ? "" : " [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100")
              }
            >
              <span className="@max-[170px]:hidden">Investigate</span>
              {/* Hidden by a wrapper: the icon font's own display would win on the icon. */}
              <span className="hidden @max-[170px]:inline">
                <Icon name="sparkle" className="text-[11px]" />
              </span>
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
