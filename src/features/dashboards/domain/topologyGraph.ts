/**
 * Topology's graph (docs/ui-revamp-plan.md P8, Variant C — Paper Topology):
 * a deterministic fleet → region → model → firmware tree, built straight
 * from the same seeded catalog every query reads (shared/catalog/fleet.ts),
 * never a query result — there is nothing to load or go stale, only to
 * recompute when the scope changes. Health counts come from `Device.health`
 * directly: a real device is always live, degraded, stale or dead, so a
 * node's breakdown can never show a count that doesn't add up to its total.
 *
 * Firmware is the leaf, not the device: at fleet scale (hundreds to
 * thousands of devices) a node per device would be unreadable and sized
 * nothing like a graph — grouping stops one level before that, at a handful
 * of nodes per model, which is what a "topology" view can actually show.
 * This seed data has exactly one region per fleet, so that level renders as
 * a single node today; it is kept because the schema (and a future fleet
 * with more than one region) already expects it.
 */

import type { Device, HealthClass } from "../../../shared/catalog/fleet";

export const TOPOLOGY_KINDS = ["fleet", "region", "model", "firmware"] as const;
export type TopologyNodeKind = (typeof TOPOLOGY_KINDS)[number];

export interface TopologyNode {
  id: string;
  kind: TopologyNodeKind;
  label: string;
  parentId: string | null;
  depth: number;
  deviceCount: number;
  healthCounts: Record<HealthClass, number>;
}

export interface PositionedNode extends TopologyNode {
  /** Fraction across its row, 0..1 — not a pixel: the component scales it. */
  x: number;
}

const HEALTH_CLASSES: readonly HealthClass[] = ["live", "degraded", "stale", "dead"];

function emptyCounts(): Record<HealthClass, number> {
  return { live: 0, degraded: 0, stale: 0, dead: 0 };
}

interface Bucket {
  key: string;
  label: string;
  devices: Device[];
}

function groupBy(devices: readonly Device[], by: (d: Device) => string): Bucket[] {
  const order: string[] = [];
  const buckets = new Map<string, Device[]>();
  for (const d of devices) {
    const key = by(d);
    const existing = buckets.get(key);
    if (existing) existing.push(d);
    else {
      order.push(key);
      buckets.set(key, [d]);
    }
  }
  return order.map((key) => ({ key, label: key, devices: buckets.get(key)! }));
}

function toNode(id: string, kind: TopologyNodeKind, label: string, parentId: string | null, depth: number, devices: Device[]): TopologyNode {
  const healthCounts = emptyCounts();
  for (const d of devices) healthCounts[d.health] += 1;
  return { id, kind, label, parentId, depth, deviceCount: devices.length, healthCounts };
}

/**
 * Builds the tree for one fleet's devices (already filtered to the current
 * scope, if any). Deterministic for the same input list, in the same order
 * every time — the ordering Object.values/groupBy produce never depends on
 * Map iteration quirks because insertion order is first-seen order.
 */
export function buildTopology(fleetId: string, fleetName: string, devices: readonly Device[]): TopologyNode[] {
  const fleetNode = toNode(`fleet:${fleetId}`, "fleet", fleetName, null, 0, [...devices]);
  const nodes: TopologyNode[] = [fleetNode];

  for (const region of groupBy(devices, (d) => d.region)) {
    const regionId = `region:${fleetId}:${region.key}`;
    nodes.push(toNode(regionId, "region", region.label, fleetNode.id, 1, region.devices));

    for (const model of groupBy(region.devices, (d) => d.model)) {
      const modelId = `model:${fleetId}:${region.key}:${model.key}`;
      nodes.push(toNode(modelId, "model", model.label, regionId, 2, model.devices));

      for (const firmware of groupBy(model.devices, (d) => d.firmware)) {
        const firmwareId = `firmware:${fleetId}:${region.key}:${model.key}:${firmware.key}`;
        nodes.push(toNode(firmwareId, "firmware", `v${firmware.label}`, modelId, 3, firmware.devices));
      }
    }
  }

  return nodes;
}

/** Tidy, deterministic tree layout: each parent's horizontal span is split
 *  evenly among its children, recursively — the same idea layoutTreemap
 *  uses for area, applied to a single x position per node instead. */
export function layoutTopology(nodes: TopologyNode[]): PositionedNode[] {
  const byParent = new Map<string | null, TopologyNode[]>();
  for (const n of nodes) {
    const list = byParent.get(n.parentId);
    if (list) list.push(n);
    else byParent.set(n.parentId, [n]);
  }

  const positioned = new Map<string, PositionedNode>();
  function place(parentId: string | null, x0: number, x1: number): void {
    const children = byParent.get(parentId) ?? [];
    const n = children.length;
    children.forEach((child, i) => {
      const cx0 = x0 + ((x1 - x0) * i) / n;
      const cx1 = x0 + ((x1 - x0) * (i + 1)) / n;
      positioned.set(child.id, { ...child, x: (cx0 + cx1) / 2 });
      place(child.id, cx0, cx1);
    });
  }
  place(null, 0, 1);

  return nodes.map((n) => positioned.get(n.id)!);
}

/** A node's own share of healthy devices, read the same way a panel's own
 *  threshold crossing is: ok/warn/crit, never a single fabricated colour. */
export function nodeHealthLevel(node: TopologyNode): "ok" | "warn" | "crit" {
  if (node.deviceCount === 0) return "ok";
  const unhealthy = (node.healthCounts.stale + node.healthCounts.dead) / node.deviceCount;
  if (unhealthy >= 0.1) return "crit";
  if (unhealthy > 0 || node.healthCounts.degraded / node.deviceCount >= 0.1) return "warn";
  return "ok";
}

export { HEALTH_CLASSES };
