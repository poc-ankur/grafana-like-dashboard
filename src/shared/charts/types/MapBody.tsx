/**
 * Map — devices on an outline of India, coloured by one reading.
 *
 * A device that is not reporting is a hollow ring at its last known position,
 * judged at the time being shown, and never takes the colour of an old value.
 * Positions between two playback steps are not interpolated: the marker moves
 * when there is a reading to move it.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clusterPoints } from "../../geo/cluster";
import { fitView, panBy, toScreen, zoomAt, type Size, type View } from "../../geo/project";
import { ago, formatValue } from "../../time";
import { useElementSize } from "../useElementSize";
import { extent, markersAt, toneFill, trailRuns, type Marker } from "./mapMarkers";
import { MapPlayback } from "./MapPlayback";
import { OUTLINE_UNITS, useOutline } from "./useOutline";
import type { ChartProps } from "./shared";

const FALLBACK: Size = { width: 600, height: 360 };
const PLAY_MS = 400;
/** Below this the search box would take the map's own room. */
const SEARCH_MIN_HEIGHT = 180;

type Props = Pick<ChartProps, "track" | "map" | "thresholds" | "unit" | "decimals" | "onPickDevice">;

export function MapBody({ track, map, thresholds, unit, decimals, onPickDevice }: Props) {
  if (!track || !map) return null;
  return <MapView track={track} map={map} thresholds={thresholds} unit={unit} decimals={decimals} onPickDevice={onPickDevice} />;
}

function MapView({ track: latest, map, thresholds, unit, decimals, onPickDevice }: Required<Omit<Props, "unit">> & { unit?: string }) {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const size = width > 0 && height > 0 ? { width, height } : FALLBACK;
  const outline = useOutline();
  const svgRef = useRef<SVGSVGElement | null>(null);

  /* ----------------------------------------------------------- playback */
  const history = map.playbackRequested ? map.history : null;
  const [fraction, setFraction] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const loading = map.playbackRequested && !history;
  const step = history && fraction !== null ? Math.round(fraction * (history.times.length - 1)) : null;
  const shown = history && step !== null ? history : latest;
  const shownStep = step ?? latest.times.length - 1;

  const stepCount = history?.times.length ?? 0;
  useEffect(() => {
    if (!playing || stepCount < 2) return;
    const timer = setInterval(() => {
      setFraction((f) => Math.min((f ?? 0) + 1 / (stepCount - 1), 1));
    }, PLAY_MS);
    return () => clearInterval(timer);
  }, [playing, stepCount]);
  // Stop at the end of the window rather than sit there "playing".
  if (playing && fraction === 1 && stepCount > 1) setPlaying(false);

  const begin = (at: number) => {
    setFraction(at);
    if (!map.playbackRequested) map.onStartPlayback();
  };
  const togglePlay = () => {
    if (playing) return setPlaying(false);
    begin(fraction === null || fraction >= 1 ? 0 : fraction);
    setPlaying(true);
  };
  const live = () => {
    setPlaying(false);
    setFraction(null);
    map.onStopPlayback();
  };

  /* ------------------------------------------------------------ markers */
  const colorBy = map.colorBy;
  const scale = useMemo(() => extent(shown.value), [shown]);
  const sizes = useMemo(() => extent(shown.size), [shown]);
  const markers = useMemo(
    () => markersAt(shown, shownStep, { colorBy, thresholds, scale, sizes }),
    [shown, shownStep, colorBy, thresholds, scale, sizes],
  );
  // A reading with no limits is shaded along its range, so clusters must not
  // borrow the "normal" green that would claim a limit was checked.
  const shadedMap = colorBy === "value" && thresholds.length === 0;
  const selectedId = map.scopedDeviceId ?? map.selectedId;
  const selected = markers.find((m) => m.id === selectedId) ?? null;

  /* --------------------------------------------------------------- view */
  // Fitted once for a given set of devices: refitting on every live tick would
  // make the map creep under the reader.
  const fitKey = `${latest.devices.length}:${latest.devices[0]?.id}`;
  const auto = useMemo(
    () => fitView(markersAt(latest, latest.times.length - 1, { colorBy: "health", thresholds: [], scale: null, sizes: null }), size),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fitKey, size.width, size.height],
  );
  const [moved, setMoved] = useState<{ key: string; view: View } | null>(null);
  const view = moved && moved.key === fitKey ? moved.view : auto;
  const move = useCallback((next: View) => setMoved({ key: fitKey, view: next }), [fitKey]);
  const zoom = (factor: number, px?: number, py?: number) => move(zoomAt(view, size, factor, px, py));

  const drag = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || e.buttons !== 1) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) < 3) return;
    drag.current = { x: e.clientX, y: e.clientY };
    move(panBy(view, size, dx, dy));
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const pan: Record<string, [number, number]> = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
    if (pan[e.key]) move(panBy(view, size, ...pan[e.key]!));
    else if (e.key === "+" || e.key === "=") zoom(1.5);
    else if (e.key === "-") zoom(1 / 1.5);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  // Ctrl (or pinch) + wheel only: a plain wheel over a map must scroll the
  // dashboard. Added by hand because React's wheel listener cannot cancel.
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheel.current = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const box = svgRef.current!.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - box.left, e.clientY - box.top);
    };
  });
  useEffect(() => {
    const node = svgRef.current;
    if (!node) return;
    const listen = (e: WheelEvent) => wheel.current(e);
    node.addEventListener("wheel", listen, { passive: false });
    return () => node.removeEventListener("wheel", listen);
  }, []);

  const clusters = useMemo(() => {
    const loose = markers.filter((m) => m.id !== selectedId);
    if (!map.cluster) return loose.map((m) => ({ key: m.id, x: m.x, y: m.y, ids: [m.id], tone: m.tone, staleCount: m.tone === "stale" ? 1 : 0 }));
    return clusterPoints(loose, view.scale);
  }, [markers, selectedId, map.cluster, view.scale]);
  const byId = useMemo(() => new Map(markers.map((m) => [m.id, m])), [markers]);
  const onScreen = (p: { x: number; y: number }) => p.x > -20 && p.y > -20 && p.x < size.width + 20 && p.y < size.height + 20;

  const valueText = (m: Marker) => {
    if (m.tone === "stale") return `not reporting, last seen ${ago(m.lastAt)}`;
    if (colorBy === "health") return m.tone === "warn" ? "degraded" : "healthy";
    if (!m.sendsValue) return "doesn't send this reading";
    return m.value === null ? "no reading" : formatValue(m.value, unit, decimals);
  };

  const select = (id: string) => {
    map.onSelect(id);
    const found = byId.get(id);
    if (found) {
      const s = toScreen(found, view, size);
      if (!onScreen(s)) move(panBy(view, size, size.width / 2 - s.x, size.height / 2 - s.y));
    }
  };

  const trail = map.trail && selectedId && map.trail.devices[0]?.id === selectedId ? map.trail : null;
  const until = step !== null && history ? history.times[step]! : Infinity;
  const trailMarkers = useMemo(() => {
    if (!trail) return null;
    const trailScale = extent(trail.value);
    return trail.times.map((_, s) => markersAt(trail, s, { colorBy, thresholds, scale: trailScale, sizes: null })[0]!);
  }, [trail, colorBy, thresholds]);

  const counts = new Map<string, number>();
  for (const m of markers) {
    const key = m.tone === "stale" ? "stale" : !m.sendsValue && colorBy === "value" ? "unsent" : m.shade !== null ? "shade" : m.tone;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const silent = counts.get("stale") ?? 0;
  const legend: Array<[string, string, string]> = [
    ["ok", toneFill("ok", false), colorBy === "health" ? "healthy" : "normal"],
    ["warn", toneFill("warn", false), colorBy === "health" ? "degraded" : "warning"],
    ["crit", toneFill("crit", false), "critical"],
    ["shade", toneFill("ok", true), scale ? `${formatValue(scale.min, unit, decimals)} (light) to ${formatValue(scale.max, unit, decimals)} (dark)` : "reading"],
    ["none", toneFill("none", false), "no reading"],
    ["unsent", toneFill("none", false), "doesn't send this reading"],
    ["stale", toneFill("stale", false), "not reporting"],
  ];

  const units = view.scale / OUTLINE_UNITS;
  const transform = `translate(${size.width / 2 - view.cx * view.scale} ${size.height / 2 - view.cy * view.scale}) scale(${units})`;
  const control = "flex size-6 items-center justify-center rounded border border-line-strong bg-surface text-[13px] text-muted hover:text-ink";

  return (
    <div className="flex h-full flex-col gap-1">
      {(height === 0 || height >= SEARCH_MIN_HEIGHT) && !map.scopedDeviceId && (
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <input
            list={`map-devices-${fitKey}`}
            aria-label="Find a device"
            placeholder="Find a device"
            className="w-40 rounded border border-line-strong bg-surface px-2 py-0.5 text-ink"
            onChange={(e) => {
              const id = e.target.value.trim().toUpperCase();
              if (byId.has(id)) select(id);
            }}
          />
          <datalist id={`map-devices-${fitKey}`}>
            {latest.devices.map((d) => (
              <option key={d.id} value={d.id} />
            ))}
          </datalist>
          {map.sizeLabel && <span className="text-muted">Size: {map.sizeLabel}</span>}
        </div>
      )}

      <div ref={ref} className="relative min-h-[120px] w-full flex-1 overflow-hidden rounded bg-sunken">
        <svg
          ref={svgRef}
          width={size.width}
          height={size.height}
          className="chart-fade absolute inset-0 touch-none select-none"
          role="group"
          aria-label={`Map of India with ${markers.length} devices, ${silent} not reporting. Arrow keys pan, plus and minus zoom.`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
        >
          {outline && (
            <g transform={transform} fill="none" aria-hidden="true">
              <path d={outline.national} fill="var(--color-surface)" />
              <path d={outline.states} stroke="var(--color-line)" vectorEffect="non-scaling-stroke" />
              <path d={outline.national} stroke="var(--color-line-strong)" vectorEffect="non-scaling-stroke" />
            </g>
          )}

          {trail && trailMarkers && (
            <g aria-label={`Route of ${selectedId}`}>
              {trailRuns(trail, until).map((run) =>
                run.slice(1).map((s, i) => {
                  const a = toScreen(trailMarkers[run[i]!]!, view, size);
                  const b = toScreen(trailMarkers[s]!, view, size);
                  const m = trailMarkers[s]!;
                  return (
                    <line
                      key={s}
                      data-trail=""
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={toneFill(m.tone, m.shade !== null)}
                      strokeOpacity={m.shade !== null ? 0.3 + m.shade * 0.7 : 1}
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  );
                }),
              )}
            </g>
          )}

          {clusters.map((c) => {
            const at = toScreen(c, view, size);
            if (!onScreen(at)) return null;
            if (c.ids.length === 1) {
              const m = byId.get(c.ids[0]!)!;
              return <MarkerDot key={m.id} marker={m} x={at.x} y={at.y} label={`${m.id}: ${valueText(m)}`} onClick={() => select(m.id)} />;
            }
            return (
              <g key={c.key} data-cluster="" className="cursor-pointer" onClick={() => zoom(3, at.x, at.y)}>
                <title>{`${c.ids.length} devices${c.staleCount ? `, ${c.staleCount} not reporting` : ""}. Click to zoom in.`}</title>
                <circle cx={at.x} cy={at.y} r="11" fill="var(--color-surface)" stroke={c.tone === "stale" ? "var(--color-stale)" : toneFill(c.tone, shadedMap && c.tone === "ok")} strokeWidth="3" />
                <text x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" fontSize="10" fill="var(--color-ink)">
                  {c.ids.length}
                </text>
              </g>
            );
          })}

          {selected && (
            <g>
              <circle cx={toScreen(selected, view, size).x} cy={toScreen(selected, view, size).y} r={selected.radius + 4} fill="none" stroke="var(--color-accent)" strokeWidth="2" />
              <MarkerDot marker={selected} {...toScreen(selected, view, size)} label={`${selected.id}: ${valueText(selected)}`} />
            </g>
          )}
        </svg>

        <div className="absolute top-1 left-1 flex flex-col gap-1">
          <button type="button" className={control} aria-label="Zoom in" onClick={() => zoom(1.6)}>+</button>
          <button type="button" className={control} aria-label="Zoom out" onClick={() => zoom(1 / 1.6)}>−</button>
          <button type="button" className={control} aria-label="Fit all devices" onClick={() => move(fitView(markers, size))}>⤢</button>
        </div>
        {outline && <p className="pointer-events-none absolute right-1 bottom-0.5 text-[10px] text-muted">{outline.attribution}</p>}
      </div>

      {selected && (
        <p className="flex flex-wrap items-center gap-2 text-[12px] text-ink" aria-live="polite">
          <span className="font-medium">{selected.id}</span>
          <span className="text-muted">{valueText(selected)}</span>
          {!map.scopedDeviceId && (
            <>
              <button type="button" className="rounded-full border border-line-strong px-2 py-0.5 text-muted hover:text-ink" onClick={() => onPickDevice(selected.id)}>
                Open device
              </button>
              <button type="button" className="rounded-full border border-line-strong px-2 py-0.5 text-muted hover:text-ink" onClick={() => map.onSelect(null)}>
                Clear selection
              </button>
            </>
          )}
        </p>
      )}

      <MapPlayback
        times={history?.times ?? []}
        step={step}
        playing={playing}
        loading={loading}
        onTogglePlay={togglePlay}
        onScrub={(f) => {
          setPlaying(false);
          begin(f);
        }}
        onLive={live}
      />

      <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-muted">
        <li>{map.valueLabel}</li>
        {legend
          .filter(([key]) => counts.has(key))
          .map(([key, fill, label]) => (
            <li key={key} className="flex items-center gap-1">
              <i
                aria-hidden="true"
                className="inline-block size-2 rounded-full"
                style={key === "stale" ? { border: "1.5px solid var(--color-stale)" } : { background: fill }}
              />
              {label} {key === "shade" ? "" : counts.get(key)}
            </li>
          ))}
      </ul>
    </div>
  );
}

function MarkerDot({ marker: m, x, y, label, onClick }: { marker: Marker; x: number; y: number; label: string; onClick?: () => void }) {
  const stale = m.tone === "stale";
  return (
    <circle
      data-marker={m.id}
      data-tone={m.tone}
      cx={x}
      cy={y}
      r={m.radius}
      fill={toneFill(m.tone, m.shade !== null)}
      fillOpacity={m.shade !== null ? 0.3 + m.shade * 0.7 : 1}
      stroke={stale ? "var(--color-stale)" : "var(--color-surface)"}
      strokeWidth={stale ? 2 : 1}
      className={onClick ? "cursor-pointer" : undefined}
      onClick={onClick}
    >
      <title>{label}</title>
    </circle>
  );
}
