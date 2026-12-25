/**
 * uPlot wrapper.
 *
 * uPlot is imperative and deliberately unopinionated, so the React boundary is
 * drawn here once: the chart instance is created on mount and fed through
 * setData on every update. It is never remounted for a data change, which is
 * the whole reason for choosing it over a React-rendering chart library.
 *
 * uPlot has no animation of its own. The one here, a reveal from left to right,
 * is CSS on the host, so it plays when the chart first appears and never on a
 * refresh or a theme switch. New data still lands in one step: easing between two
 * readings would mean redrawing every canvas each frame, and would draw values
 * that no device sent.
 *
 * Colours are read from the token custom properties at construction time, so
 * the chart inherits the theme instead of carrying its own palette. Read from
 * the chart's own host element, not `document.documentElement`: a Dashboards
 * view style overrides `--color-accent` and the series colours on its own
 * `[data-dash-view]` subtree (viewPalettes.css), and only a lookup scoped to
 * an element inside that subtree sees the override — the root's computed
 * style never would.
 */

import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import type { Series as DataSeries } from "../query/types";
import type { Threshold } from "../analytics/types";
import type { Outlier } from "../analytics/stats";
import { clockHM } from "../time";
import { thresholdText, tooltipRows, withAlpha } from "./chartText";
import { SERIES_DASH, SERIES_TOKENS, STALE_DASH } from "./seriesStyle";

interface UplotChartProps {
  series: DataSeries[];
  /** Fixed height, or omit with fill to take the container's height. */
  height?: number;
  fill?: boolean;
  unit?: string;
  thresholds?: Threshold[];
  outliers?: Outlier[];
  /** Re-create the instance when this changes (theme switch). */
  themeKey: string;
}

function token(el: Element, name: string): string {
  return getComputedStyle(el).getPropertyValue(name).trim();
}

/** The hover card. Built with textContent: series labels are data, not markup. */
function drawTooltip(card: HTMLDivElement, u: uPlot, series: DataSeries[], unit?: string) {
  const idx = u.cursor.idx;
  const at = idx === null || idx === undefined ? undefined : u.data[0]?.[idx];
  if (idx === null || idx === undefined || at === undefined || (u.cursor.left ?? -1) < 0) {
    card.hidden = true;
    return;
  }
  const time = document.createElement("div");
  time.className = "chart-tooltip-time";
  time.textContent = clockHM(at * 1000);
  const rows = tooltipRows(series, series.map((_, i) => u.data[i + 1]?.[idx]), unit).map((row) => {
    const line = document.createElement("div");
    line.className = "chart-tooltip-row";
    const dot = document.createElement("i");
    dot.style.background = row.stale ? "var(--color-stale)" : `var(${SERIES_TOKENS[row.index % 4]})`;
    const name = document.createElement("span");
    name.textContent = row.label;
    const value = document.createElement("b");
    value.textContent = row.text;
    line.append(dot, name, value);
    return line;
  });
  card.replaceChildren(time, ...rows);
  card.hidden = false;
  // Flip to the cursor's left in the right half, so it never runs off the plot.
  const left = u.cursor.left ?? 0;
  const flip = left > u.over.clientWidth / 2;
  card.style.left = `${left}px`;
  card.style.transform = flip ? "translateX(calc(-100% - 12px))" : "translateX(12px)";
}

/** Align series onto one shared x axis; uPlot needs parallel arrays. */
function toUplotData(series: DataSeries[]): uPlot.AlignedData {
  const xs = new Set<number>();
  for (const s of series) for (const [t] of s.points) xs.add(t);
  const x = [...xs].sort((a, b) => a - b);
  const index = new Map(x.map((t, i) => [t, i]));

  const columns = series.map((s) => {
    const col = new Array<number | null>(x.length).fill(null);
    for (const [t, v] of s.points) {
      const i = index.get(t);
      if (i !== undefined) col[i] = v;
    }
    return col;
  });

  return [x.map((t) => t / 1000), ...columns] as unknown as uPlot.AlignedData;
}

export function UplotChart({
  series,
  height,
  fill = false,
  unit,
  thresholds = [],
  outliers = [],
  themeKey,
}: UplotChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const outlierRef = useRef<Outlier[]>(outliers);
  const seriesRef = useRef(series);
  // Kept current from an effect (writing a ref while rendering is not allowed).
  // It is declared before the effects that create and draw the chart, so they
  // always read the latest outliers.
  useEffect(() => {
    outlierRef.current = outliers;
    seriesRef.current = series;
  });

  // Create once per theme; data updates go through setData below.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const muted = token(host, "--color-muted");
    const grid = token(host, "--color-grid");
    const stale = token(host, "--color-stale");
    const warn = token(host, "--color-warn");
    const crit = token(host, "--color-crit");
    const surface = token(host, "--color-surface");
    const palette = SERIES_TOKENS.map((name) => token(host, name));

    // Only a lone live line is filled: several fills stack into mud, and a
    // stale line must not look like a solid, current quantity.
    const filled = series.length === 1 && !series[0]!.stale;
    const card = document.createElement("div");
    card.className = "chart-tooltip";
    card.hidden = true;

    const measuredHeight = () => Math.max((fill ? host.clientHeight : height) || height || 160, 90);

    const opts: uPlot.Options = {
      width: host.clientWidth || 420,
      height: measuredHeight(),
      padding: [12, 10, 0, 0],
      cursor: { y: false, points: { size: 7 } },
      legend: { show: false },
      scales: { x: { time: true } },
      axes: [
        {
          stroke: muted,
          // No vertical gridlines and fewer labels: the line is the subject.
          grid: { show: false },
          ticks: { show: false },
          space: 80,
          font: '12px "IBM Plex Mono", monospace',
        },
        {
          stroke: muted,
          grid: { stroke: grid, width: 1 },
          ticks: { show: false },
          space: 40,
          size: 46,
          font: '12px "IBM Plex Mono", monospace',
        },
      ],
      series: [
        {},
        ...series.map((s, i) => ({
          label: s.label,
          // A stale series is drawn desaturated and dashed. It is never drawn
          // as though it were live data.
          stroke: s.stale ? stale : palette[i % palette.length],
          width: 2,
          dash: s.stale ? STALE_DASH : SERIES_DASH[i % SERIES_DASH.length],
          fill: filled
            ? (u: uPlot) => {
                const color = palette[0]!;
                const gradient = u.ctx.createLinearGradient(0, u.bbox.top, 0, u.bbox.top + u.bbox.height);
                gradient.addColorStop(0, withAlpha(color, 0.22));
                gradient.addColorStop(1, withAlpha(color, 0));
                return gradient;
              }
            : undefined,
          points: { show: false },
        })),
      ],
      hooks: {
        ready: [(u) => u.over.appendChild(card)],
        setCursor: [(u) => drawTooltip(card, u, seriesRef.current, unit)],
        draw: [
          (u) => {
            const ctx = u.ctx;

            // Thresholds.
            if (thresholds.length > 0) {
              ctx.save();
              ctx.setLineDash([3, 3]);
              ctx.lineWidth = 1;
              for (const t of thresholds) {
                const y = u.valToPos(t.value, "y", true);
                if (!Number.isFinite(y) || y < u.bbox.top || y > u.bbox.top + u.bbox.height) continue;
                ctx.strokeStyle = t.level === "crit" ? crit : warn;
                ctx.beginPath();
                ctx.moveTo(u.bbox.left, y);
                ctx.lineTo(u.bbox.left + u.bbox.width, y);
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.font = '12px "IBM Plex Mono", monospace';
                ctx.textBaseline = "bottom";
                // Right-aligned: on the left it lands on top of the y-axis
                // ticks. A surface-coloured chip behind it keeps it readable
                // where a series line passes through the same place.
                ctx.textAlign = "right";
                const text = thresholdText(t, unit);
                const right = u.bbox.left + u.bbox.width - 2;
                const textWidth = ctx.measureText(text).width;
                ctx.fillStyle = surface;
                ctx.fillRect(right - textWidth - 3, y - 16, textWidth + 6, 15);
                ctx.fillStyle = t.level === "crit" ? crit : warn;
                ctx.fillText(text, right, y - 3);
                ctx.textAlign = "left";
                ctx.setLineDash([3, 3]);
              }
              ctx.restore();
            }

            // Unusual values, from the same computed stats the narration uses,
            // so the ring and the sentence can never disagree.
            if (outlierRef.current.length > 0) {
              ctx.save();
              ctx.strokeStyle = crit;
              ctx.lineWidth = 1.5;
              for (const o of outlierRef.current) {
                const x = u.valToPos(o.at / 1000, "x", true);
                const y = u.valToPos(o.value, "y", true);
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                ctx.beginPath();
                ctx.arc(x, y, 4.5, 0, Math.PI * 2);
                ctx.stroke();
              }
              ctx.restore();
            }
          },
        ],
      },
    };

    const plot = new uPlot(opts, toUplotData(series), host);
    plotRef.current = plot;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      plot.setSize({ width: entry.contentRect.width, height: measuredHeight() });
    });
    observer.observe(host);

    return () => {
      observer.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
    // Series identity (count, keys, stale flags) changes the chart definition;
    // the values themselves go through setData in the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeKey, height, fill, unit, series.map((s) => `${s.key}:${s.stale}`).join("|"), thresholds.length]);

  // Data updates: no remount, no React re-render of the canvas.
  useEffect(() => {
    plotRef.current?.setData(toUplotData(series));
  }, [series]);

  return <div ref={hostRef} className={"chart-wipe-x " + (fill ? "h-full w-full" : "w-full")} />;
}
