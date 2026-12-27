/**
 * Time ranges.
 *
 * One model, not two. Grafana splits relative and absolute ranges into separate
 * mental models; here a range is always a relative key that resolves to an
 * absolute window at query time, so "last 6 hours" keeps meaning the last six
 * hours as the clock moves.
 */

export const RANGES = [
  { key: "15m", label: "Last 15m", ms: 15 * 60_000 },
  { key: "1h", label: "Last 1h", ms: 60 * 60_000 },
  { key: "6h", label: "Last 6h", ms: 6 * 60 * 60_000 },
  { key: "24h", label: "Last 24h", ms: 24 * 60 * 60_000 },
  { key: "7d", label: "Last 7d", ms: 7 * 24 * 60 * 60_000 },
] as const;

export type RangeKey = (typeof RANGES)[number]["key"];

export function rangeMs(key: RangeKey): number {
  return RANGES.find((r) => r.key === key)?.ms ?? RANGES[2].ms;
}

/** Query windows end on a shared 30-second step, so everyone looking at the same
 *  panel asks for the same address and one cached answer serves them all. */
export const WINDOW_STEP_MS = 30_000;

export function resolveRange(key: RangeKey, now: number): { from: number; to: number } {
  const to = Math.floor(now / WINDOW_STEP_MS) * WINDOW_STEP_MS;
  return { from: to - rangeMs(key), to };
}

/* The server's clock decides what is stale: a laptop with a wrong clock must not
 * make healthy devices look silent. */
let clockOffset = 0;

export function setServerClock(serverMs: number, localMs = Date.now()): void {
  clockOffset = serverMs - localMs;
}

export const serverNow = (): number => Date.now() + clockOffset;

/** "4m ago", "8s ago" — the wording every freshness badge uses. */
export function ago(fromMs: number, now = serverNow()): string {
  const s = Math.max(Math.round((now - fromMs) / 1000), 0);
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function clockHM(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function formatValue(value: number, unit?: string, decimals = 1): string {
  const n = Math.abs(value) >= 1000 ? Math.round(value).toLocaleString() : value.toFixed(decimals);
  return unit ? `${n} ${unit}` : n;
}
