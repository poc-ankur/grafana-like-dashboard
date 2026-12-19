/**
 * Topology's chrome (docs/ui-revamp-plan.md P8, Variant C — Paper Topology):
 * a deterministic fleet → region → model → firmware graph and a details rail
 * for whichever node is selected, above the same editable panel grid every
 * other view reads. Built straight from the seeded catalog (topologyGraph.ts)
 * rather than a query — there is nothing here to load, only to recompute
 * when the scope changes, and nothing to drag: a node is read, never edited.
 */

import { useMemo, useState } from "react";
import { getDevice, getFleet, selectDevices } from "../../../shared/catalog/fleet";
import { useScope } from "../../scope/data/scopeStore";
import {
  buildTopology,
  layoutTopology,
  nodeHealthLevel,
  type PositionedNode,
  type TopologyNode,
} from "../domain/topologyGraph";
import { LEVEL_COLOR } from "../../../shared/charts/types/helpers";
import { TopologyKpis } from "./TopologyKpis";
import { Icon } from "../../../shared/ui/Icon";

const DEPTH_LABELS = ["Fleet", "Region", "Model", "Firmware"];
const CARD_ROW = 64;

function nodeColor(node: TopologyNode): string {
  return LEVEL_COLOR[nodeHealthLevel(node)];
}

function Breadcrumb({ nodes, selectedId }: { nodes: TopologyNode[]; selectedId: string }) {
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const path: TopologyNode[] = [];
  let cursor: string | null = selectedId;
  while (cursor) {
    const node = byId.get(cursor);
    if (!node) break;
    path.unshift(node);
    cursor = node.parentId;
  }
  return <p className="text-[12px] text-muted">{path.map((n) => n.label).join(" / ")}</p>;
}

function pct(n: number, total: number): number {
  return total > 0 ? (n / total) * 100 : 0;
}

const HEALTH_BAR: Record<string, string> = {
  live: "var(--color-ok)",
  degraded: "var(--color-warn)",
  stale: "var(--color-stale)",
  dead: "var(--color-crit)",
};

function DetailsRail({ node, onViewDevices }: { node: TopologyNode; onViewDevices: () => void }) {
  const level = nodeHealthLevel(node);
  const unhealthy = node.healthCounts.degraded + node.healthCounts.stale + node.healthCounts.dead;
  return (
    <div className="w-full shrink-0 rounded-[var(--radius-panel)] border border-line bg-surface p-5 md:w-[300px]">
      <p className="text-[12px] text-muted">Selected · {DEPTH_LABELS[node.depth]}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <h3 className="text-[22px] font-medium tracking-tight text-ink">{node.label}</h3>
        <span
          className="rounded-full px-2.5 py-1 font-mono text-[11px]"
          style={{ background: "var(--color-sunken)", color: LEVEL_COLOR[level] }}
        >
          <Icon name="dot" className="mr-1 text-[7px]" />{level === "ok" ? "Healthy" : level === "warn" ? "Degraded" : "Needs attention"}
        </span>
      </div>
      <p className="mt-1 font-mono text-[12px] text-muted">
        {node.deviceCount} device{node.deviceCount === 1 ? "" : "s"} · {unhealthy} not fully live
      </p>
      <ul className="mt-4 flex flex-col gap-3 border-t border-line pt-4 text-[13px]">
        {(["live", "degraded", "stale", "dead"] as const).map((health) => (
          <li key={health} className="grid grid-cols-[72px_1fr_auto] items-center gap-3">
            <span className="capitalize text-muted">{health}</span>
            <span aria-hidden="true" className="h-1.5 rounded-full bg-grid">
              <span
                className="block h-full rounded-full"
                style={{ width: `${pct(node.healthCounts[health], node.deviceCount)}%`, background: HEALTH_BAR[health] }}
              />
            </span>
            <span className="font-mono tabular-nums text-ink">{node.healthCounts[health]}</span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex gap-2">
        <button
          type="button"
          onClick={onViewDevices}
          className="min-h-[36px] rounded-full bg-ink px-4 text-[13px] font-medium text-canvas hover:opacity-90"
        >
          View devices
        </button>
      </div>
    </div>
  );
}

/** The node holding the most not-fully-live devices below the fleet root —
 *  the graph's honest "likely cause": a count over catalog health, not a
 *  model's guess. */
function likelyCause(nodes: TopologyNode[]): { node: TopologyNode; bad: number; total: number } | null {
  const root = nodes[0];
  if (!root) return null;
  const total = root.healthCounts.degraded + root.healthCounts.stale + root.healthCounts.dead;
  if (total === 0) return null;
  let best: { node: TopologyNode; bad: number } | null = null;
  for (const n of nodes) {
    if (n.kind !== "model") continue;
    const bad = n.healthCounts.degraded + n.healthCounts.stale + n.healthCounts.dead;
    if (bad > 0 && (!best || bad > best.bad)) best = { node: n, bad };
  }
  return best ? { ...best, total } : null;
}

function Graph({
  nodes,
  positioned,
  selectedId,
  onSelect,
}: {
  nodes: TopologyNode[];
  positioned: PositionedNode[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const byId = useMemo(() => new Map(positioned.map((n) => [n.id, n])), [positioned]);
  const maxDepth = Math.max(...nodes.map((n) => n.depth));
  const columns = maxDepth + 1;
  const perColumn = Array.from({ length: columns }, (_, d) => nodes.filter((n) => n.depth === d).length);
  const height = Math.max(Math.max(...perColumn) * CARD_ROW, 260);
  // Left-to-right: depth picks the column, the tree layout's fraction picks the row.
  const cx = (depth: number) => ((depth + 0.5) / columns) * 100;
  const cy = (x: number) => 8 + x * 84;

  return (
    <div className="relative w-full overflow-x-auto" style={{ height }}>
      <div className="relative h-full min-w-[460px]">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {positioned
            .filter((n) => n.parentId !== null)
            .map((n) => {
              const parent = byId.get(n.parentId!)!;
              const x1 = cx(parent.depth);
              const y1 = cy(parent.x);
              const x2 = cx(n.depth);
              const y2 = cy(n.x);
              const mid = (x1 + x2) / 2;
              const hot = n.id === selectedId || n.parentId === selectedId;
              return (
                <path
                  key={n.id}
                  d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                  fill="none"
                  stroke={hot ? "var(--color-accent)" : "var(--color-line-strong)"}
                  strokeWidth={hot ? 2 : 1.25}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
        </svg>
        {positioned.map((n) => {
          const selected = n.id === selectedId;
          const bad = n.healthCounts.degraded + n.healthCounts.stale + n.healthCounts.dead;
          return (
            <button
              key={n.id}
              type="button"
              onClick={() => onSelect(n.id)}
              aria-pressed={selected}
              className={
                "absolute flex min-w-[84px] -translate-x-1/2 -translate-y-1/2 flex-col rounded-[10px] border bg-surface px-2 py-1.5 text-left shadow-sm transition-colors hover:bg-sunken " +
                (selected ? "border-accent ring-2 ring-accent/25" : "border-line")
              }
              style={{ left: `${cx(n.depth)}%`, top: `${cy(n.x)}%` }}
            >
              {selected && bad > 0 && (
                <span
                  className="absolute -top-3 left-2 whitespace-nowrap rounded-md bg-accent px-1.5 py-0.5 font-mono text-[10px] text-accent-ink"
                  aria-hidden="true"
                >
                  <Icon name="caretUp" className="mr-0.5" /> {bad} not live
                </span>
              )}
              <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: nodeColor(n) }} />
                {n.label}{" "}
              </span>
              <span className="font-mono text-[11px] text-muted">{n.deviceCount}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function TopologyChrome() {
  const fleetId = useScope((s) => s.fleetId);
  const region = useScope((s) => s.region);
  const deviceId = useScope((s) => s.deviceId);

  const nodes = useMemo(() => {
    const fleet = getFleet(fleetId);
    const devices = selectDevices({ fleetId, region: region ?? undefined });
    return buildTopology(fleetId, fleet?.name ?? fleetId, devices);
  }, [fleetId, region]);
  const positioned = useMemo(() => layoutTopology(nodes), [nodes]);

  const defaultSelection = useMemo(() => {
    if (deviceId) {
      const device = getDevice(deviceId);
      if (device) {
        const firmware = nodes.find((n) => n.kind === "firmware" && n.label === `v${device.firmware}` && n.parentId?.includes(`:${device.model}`));
        if (firmware) return firmware.id;
      }
    }
    return nodes[0]!.id;
  }, [nodes, deviceId]);

  const [selectedId, setSelectedId] = useState(defaultSelection);
  const selected = nodes.find((n) => n.id === selectedId) ?? nodes.find((n) => n.id === defaultSelection)!;
  const cause = useMemo(() => likelyCause(nodes), [nodes]);

  const viewDevices = () => {
    const el = Array.from(document.querySelectorAll<HTMLElement>("[aria-label]")).find((n) =>
      n.getAttribute("aria-label")?.startsWith("Devices by last reading, row"),
    );
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    el?.focus({ preventScroll: true });
  };

  return (
    <section className="mb-6" aria-label="Fleet topology">
      <TopologyKpis />
      <div className="flex flex-col gap-4 md:flex-row">
        <div className="min-w-0 flex-1 rounded-[var(--radius-panel)] border border-line bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-medium text-ink">Fleet topology</h2>
              <p className="mt-0.5 text-[12px] text-muted">Devices grouped fleet → region → model → firmware · colour = health</p>
            </div>
            <Breadcrumb nodes={nodes} selectedId={selected.id} />
          </div>
          <div className="mt-6 [background-image:radial-gradient(var(--color-line)_1px,transparent_1px)] [background-size:16px_16px]">
            <Graph nodes={nodes} positioned={positioned} selectedId={selected.id} onSelect={setSelectedId} />
          </div>
          {cause && (
            <div className="mx-auto mt-5 max-w-[560px] rounded-[14px] bg-ink px-4 py-3 text-canvas">
              <p className="font-mono text-[11px] opacity-70"><Icon name="sparkle" className="mr-1" />Likely cause · from device health</p>
              <p className="mt-1 text-[13px]">
                {cause.node.label} holds {cause.bad} of the {cause.total} devices that are degraded, stale or dead.
              </p>
            </div>
          )}
        </div>
        <DetailsRail node={selected} onViewDevices={viewDevices} />
      </div>
    </section>
  );
}
