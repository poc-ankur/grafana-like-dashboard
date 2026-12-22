/**
 * The starter dashboard: what a new visitor sees, and what "reset" returns to.
 * Panel definitions only; telemetry is never stored (the Worker generates it).
 */

import { DASH_VIEWS, makePanel, type Dashboard, type DashView, type PanelLayout, type PanelSpec } from "../domain/panelSpec";

export function seedDashboard(): Dashboard {
  const panels: PanelSpec[] = [
    makePanel({
      title: "Pack temperature · max cell",
      viz: "timeseries",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 0, w: 6, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet SOC",
      viz: "stat",
      stream: "battery",
      field: "soc_pct",
      aggregation: "avg",
      layout: { x: 6, y: 0, w: 3, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Cell temperature",
      viz: "gauge",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 9, y: 0, w: 3, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature by model",
      viz: "bar",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 6, y: 6, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Vehicle mode",
      viz: "stateTimeline",
      stream: "vehicle",
      field: "mode",
      aggregation: "last",
      layout: { x: 0, y: 7, w: 6, h: 5 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Devices by last reading",
      viz: "table",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 12, w: 7, h: 8 },
      createdBy: "seed",
    }),
    makePanel({
      title: "SOC distribution",
      viz: "histogram",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 7, y: 12, w: 5, h: 8 },
      createdBy: "seed",
    }),
    // The next seven exist to give Orbit's own layout (docs/ui-revamp-plan.md
    // §10) the chart variety its reference mock has — every one reuses an
    // existing, already-tested chart type, never a new component, and every
    // field is a real stream the catalog already carries.
    makePanel({
      title: "Charging activity",
      viz: "bar",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "count",
      layout: { x: 0, y: 20, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Log severity",
      viz: "stateTimeline",
      stream: "logs",
      field: "level",
      aggregation: "last",
      layout: { x: 6, y: 20, w: 6, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet GPS",
      viz: "geoScatter",
      stream: "gps",
      field: "lat",
      extraFields: ["lon"],
      aggregation: "last",
      layout: { x: 0, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "State of health",
      viz: "gauge",
      stream: "battery",
      field: "soh_pct",
      aggregation: "avg",
      layout: { x: 4, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature spread",
      viz: "heatmap",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      layout: { x: 8, y: 26, w: 4, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet health mix",
      viz: "donut",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 33, w: 6, h: 7 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Energy delivered by model",
      viz: "treemap",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "last",
      groupBy: "model",
      layout: { x: 6, y: 33, w: 6, h: 7 },
      createdBy: "seed",
    }),
    // Added for the Board/Ledger/Topology mock-fidelity pass: every chart type
    // the Prism Board mock shows, on real fleet fields. Positions come from
    // VIEW_LAYOUTS below; the `layout` here is only a fallback.
    makePanel({
      title: "Pack temperature by model",
      viz: "timeseries",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 8, h: 8 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Charging energy per bucket",
      viz: "rangeBars",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Pack voltage",
      viz: "stat",
      stream: "battery",
      field: "pack_voltage_v",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Peak cell temperature",
      viz: "stat",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Average speed",
      viz: "stat",
      stream: "vehicle",
      field: "speed_kmph",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature",
      viz: "stat",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Controller temperature",
      viz: "stat",
      stream: "motor",
      field: "controller_temp_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Device health funnel",
      viz: "funnel",
      stream: "battery",
      field: "soc_pct",
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature spread by model",
      viz: "boxPlot",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "last",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Speed vs regen",
      viz: "bubbleScatter",
      stream: "vehicle",
      field: "speed_kmph",
      extraFields: ["regen_power_w"],
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Fleet signals",
      viz: "radar",
      stream: "motor",
      field: "rpm",
      extraFields: ["torque_nm","motor_temp_c","controller_temp_c"],
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Energy bridge",
      viz: "energyBridge",
      stream: "charging",
      field: "energy_kwh",
      aggregation: "last",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Motor temperature range",
      viz: "rangeBars",
      stream: "motor",
      field: "motor_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Overheating by time",
      viz: "calendar",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Reporting uptime",
      viz: "uptimeStrip",
      stream: "device_shadow",
      field: "online",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Controller temperature by model",
      viz: "bar",
      stream: "motor",
      field: "controller_temp_c",
      aggregation: "avg",
      groupBy: "model",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
    makePanel({
      title: "Pack temperature by hour",
      viz: "heatmap",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "avg",
      layout: { x: 0, y: 40, w: 4, h: 6 },
      createdBy: "seed",
    }),
  ];

  // Orbit's own arrangement (docs/ui-revamp-plan.md §10, Ember Orbit): a
  // denser, more varied rhythm than Board's column-major grid, matching the
  // reference mock's row structure — hero-adjacent duo, a wide table beside
  // a timeline, a trio of compact panels, a wide-plus-narrow pair, then a
  // closing pair. Every other view keeps the single `layout` each panel was
  // given above; only Orbit's own slot differs (ADR 0002 — one box per view).
  // One arrangement per view (ADR 0002 — one box per view). A view listed
  // here shows exactly its titled panels; any panel it omits has no slot in
  // that view (null), which is what lets four mocks with four different
  // panel sets share one dashboard of panels.
  const VIEW_LAYOUTS: Record<DashView, Record<string, PanelLayout>> = {
    orbit: {
      "Charging activity": { x: 0, y: 0, w: 6, h: 6 },
      "Pack temperature · max cell": { x: 6, y: 0, w: 6, h: 6 },
      "Devices by last reading": { x: 0, y: 6, w: 7, h: 7 },
      "Log severity": { x: 7, y: 6, w: 5, h: 7 },
      "Fleet GPS": { x: 0, y: 13, w: 4, h: 7 },
      "Cell temperature": { x: 4, y: 13, w: 4, h: 7 },
      "State of health": { x: 8, y: 13, w: 4, h: 7 },
      "Motor temperature spread": { x: 0, y: 20, w: 8, h: 6 },
      "Fleet health mix": { x: 8, y: 20, w: 4, h: 6 },
      "Motor temperature by model": { x: 0, y: 26, w: 4, h: 7 },
      "Energy delivered by model": { x: 4, y: 26, w: 4, h: 7 },
      "Fleet SOC": { x: 8, y: 26, w: 4, h: 7 },
      "Vehicle mode": { x: 0, y: 33, w: 6, h: 5 },
      "SOC distribution": { x: 6, y: 33, w: 6, h: 5 },
    },
    // Volt Ledger: the hero chart is chrome (it reads the tracked timeseries,
    // so one is placed below as its editable twin); a calm trio, then a wide table.
    ledger: {
      "Pack temperature by hour": { x: 0, y: 0, w: 6, h: 7 },
      "Controller temperature by model": { x: 6, y: 0, w: 6, h: 7 },
      "Pack temperature · max cell": { x: 0, y: 7, w: 6, h: 8 },
      "SOC distribution": { x: 6, y: 7, w: 6, h: 8 },
      "Devices by last reading": { x: 0, y: 15, w: 12, h: 8 },
    },
    // Paper Topology: the KPI strip and service map are chrome; below them logs
    // beside a distribution heatmap, then the device table.
    topology: {
      "Log severity": { x: 0, y: 0, w: 7, h: 7 },
      "Motor temperature spread": { x: 7, y: 0, w: 5, h: 7 },
      "Devices by last reading": { x: 0, y: 7, w: 12, h: 8 },
    },
    // Prism Board: the whole chart gallery on one page.
    board: {
      "Fleet SOC": { x: 0, y: 0, w: 2, h: 5 },
      "Pack voltage": { x: 2, y: 0, w: 2, h: 5 },
      "Peak cell temperature": { x: 4, y: 0, w: 2, h: 5 },
      "Average speed": { x: 6, y: 0, w: 2, h: 5 },
      "Motor temperature": { x: 8, y: 0, w: 2, h: 5 },
      "Controller temperature": { x: 10, y: 0, w: 2, h: 5 },
      "Pack temperature by model": { x: 0, y: 5, w: 8, h: 8 },
      "State of health": { x: 8, y: 5, w: 4, h: 8 },
      "Charging energy per bucket": { x: 0, y: 13, w: 4, h: 7 },
      "Fleet health mix": { x: 4, y: 13, w: 4, h: 7 },
      "Motor temperature spread": { x: 8, y: 13, w: 4, h: 7 },
      "Fleet GPS": { x: 0, y: 20, w: 5, h: 8 },
      "Energy delivered by model": { x: 5, y: 20, w: 4, h: 8 },
      "Device health funnel": { x: 9, y: 20, w: 3, h: 8 },
      "Vehicle mode": { x: 0, y: 28, w: 4, h: 7 },
      "SOC distribution": { x: 4, y: 28, w: 4, h: 7 },
      "Motor temperature spread by model": { x: 8, y: 28, w: 4, h: 7 },
      "Speed vs regen": { x: 0, y: 35, w: 4, h: 7 },
      "Fleet signals": { x: 4, y: 35, w: 4, h: 7 },
      "Energy bridge": { x: 8, y: 35, w: 4, h: 7 },
      "Devices by last reading": { x: 0, y: 42, w: 7, h: 8 },
      "Motor temperature range": { x: 7, y: 42, w: 5, h: 8 },
      "Overheating by time": { x: 0, y: 50, w: 5, h: 6 },
      "Controller temperature by model": { x: 5, y: 50, w: 4, h: 6 },
      "Reporting uptime": { x: 9, y: 50, w: 3, h: 6 },
    },
  };
  for (const panel of panels) {
    for (const view of DASH_VIEWS) {
      panel.layouts[view] = VIEW_LAYOUTS[view][panel.title] ?? null;
    }
  }

  return { id: "default", name: "Fleet overview", panels };
}
