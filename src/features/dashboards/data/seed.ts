/**
 * Seed dashboards.
 *
 * Five views a Bytebeam engineer or a customer's ops team would expect to
 * find on a fresh console: the fleet at a glance, battery health, the truck
 * tenant's operations, an update_firmware rollout, and the platform's own
 * ingest and connectivity. Each opens on the project it is about.
 *
 * Fleet Overview keeps the id "default" — the id every dashboard saved before
 * v5 has — so a user's customised overview migrates into its slot rather
 * than appearing twice.
 */

import { DASH_VIEWS, makePanel, type Dashboard, type DashView, type PanelLayout, type PanelSpec } from "../domain/panelSpec";

type PanelInput = Parameters<typeof makePanel>[0];

/** A seed panel placed at the same box in every view. */
function seed(input: Omit<PanelInput, "createdBy" | "layout"> & { at: PanelLayout }): PanelSpec {
  const { at, ...rest } = input;
  const spec = makePanel({ ...rest, layout: at, createdBy: "seed" });
  for (const view of DASH_VIEWS) spec.layouts[view] = { ...at };
  return spec;
}

function fleetOverview(): Dashboard {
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
      title: "Average charge",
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
      title: "Battery charge distribution",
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
      viz: "map",
      stream: "gps",
      field: "hdop",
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
      title: "Charging energy over time",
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
      title: "Speed vs regenerative braking",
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
      "Average charge": { x: 8, y: 26, w: 4, h: 7 },
      "Vehicle mode": { x: 0, y: 33, w: 6, h: 5 },
      "Battery charge distribution": { x: 6, y: 33, w: 6, h: 5 },
    },
    // Volt Ledger: the hero chart is chrome (it reads the tracked timeseries,
    // so one is placed below as its editable twin); a calm trio, then a wide table.
    ledger: {
      "Pack temperature by hour": { x: 0, y: 0, w: 6, h: 7 },
      "Controller temperature by model": { x: 6, y: 0, w: 6, h: 7 },
      "Pack temperature · max cell": { x: 0, y: 7, w: 6, h: 8 },
      "Battery charge distribution": { x: 6, y: 7, w: 6, h: 8 },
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
      "Average charge": { x: 0, y: 0, w: 2, h: 5 },
      "Pack voltage": { x: 2, y: 0, w: 2, h: 5 },
      "Peak cell temperature": { x: 4, y: 0, w: 2, h: 5 },
      "Average speed": { x: 6, y: 0, w: 2, h: 5 },
      "Motor temperature": { x: 8, y: 0, w: 2, h: 5 },
      "Controller temperature": { x: 10, y: 0, w: 2, h: 5 },
      "Pack temperature by model": { x: 0, y: 5, w: 8, h: 8 },
      "State of health": { x: 8, y: 5, w: 4, h: 8 },
      "Charging energy over time": { x: 0, y: 13, w: 4, h: 7 },
      "Fleet health mix": { x: 4, y: 13, w: 4, h: 7 },
      "Motor temperature spread": { x: 8, y: 13, w: 4, h: 7 },
      "Fleet GPS": { x: 0, y: 20, w: 5, h: 8 },
      "Energy delivered by model": { x: 5, y: 20, w: 4, h: 8 },
      "Device health funnel": { x: 9, y: 20, w: 3, h: 8 },
      "Vehicle mode": { x: 0, y: 28, w: 4, h: 7 },
      "Battery charge distribution": { x: 4, y: 28, w: 4, h: 7 },
      "Motor temperature spread by model": { x: 8, y: 28, w: 4, h: 7 },
      "Speed vs regenerative braking": { x: 0, y: 35, w: 4, h: 7 },
      "Fleet signals": { x: 4, y: 35, w: 4, h: 7 },
      "Energy bridge": { x: 8, y: 35, w: 4, h: 7 },
      "Devices by last reading": { x: 0, y: 42, w: 7, h: 8 },
      "Motor temperature range": { x: 7, y: 42, w: 5, h: 8 },
      "Overheating by time": { x: 0, y: 50, w: 5, h: 6 },
      "Controller temperature by model": { x: 5, y: 50, w: 4, h: 6 },
      "Reporting uptime": { x: 9, y: 50, w: 3, h: 6 },
    },
  };
  // Fleet and connectivity panels, added with the Bytebeam terminology pass.
  // Board only: the other three views are fixed compositions (ADR 0002).
  panels.push(
    makePanel({ title: "Devices offline · not checking in", viz: "timeseries", stream: "connectivity", field: "devices_offline", aggregation: "sum", createdBy: "seed" }),
    makePanel({ title: "Firmware versions", viz: "donut", stream: "device_shadow", field: "status", aggregation: "last", groupBy: "firmware", createdBy: "seed" }),
    makePanel({ title: "Open over-temperature alerts", viz: "stat", stream: "alerts", field: "over_temperature", aggregation: "sum", createdBy: "seed" }),
  );
  VIEW_LAYOUTS.board["Devices offline · not checking in"] = { x: 0, y: 56, w: 6, h: 7 };
  VIEW_LAYOUTS.board["Firmware versions"] = { x: 6, y: 56, w: 3, h: 7 };
  VIEW_LAYOUTS.board["Open over-temperature alerts"] = { x: 9, y: 56, w: 3, h: 7 };

  for (const panel of panels) {
    for (const view of DASH_VIEWS) {
      panel.layouts[view] = VIEW_LAYOUTS[view][panel.title] ?? null;
    }
  }

  return {
    id: "default",
    name: "Fleet Overview",
    projectId: "zypp-del",
    description: "Battery, motor and connectivity across a two-wheeler project.",
    panels,
  };
}

function batteryHealth(): Dashboard {
  return {
    id: "battery-health",
    name: "Battery Health",
    projectId: "zypp-del",
    description: "Battery readings and alerts. Six B1 battery packs are running hot right now.",
    panels: [
      seed({ title: "Max cell temperature by model", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max", groupBy: "model", at: { x: 0, y: 0, w: 8, h: 10 } }),
      seed({ title: "Over-temperature alerts", viz: "stat", stream: "alerts", field: "over_temperature", aggregation: "sum", at: { x: 8, y: 0, w: 4, h: 5 } }),
      seed({ title: "Low battery alerts", viz: "stat", stream: "alerts", field: "low_soc", aggregation: "sum", at: { x: 8, y: 5, w: 4, h: 5 } }),
      seed({ title: "Max cell temperature by device", viz: "table", stream: "battery", field: "cell_temp_max_c", aggregation: "last", at: { x: 0, y: 10, w: 6, h: 8 } }),
      seed({ title: "Cell imbalance (95th percentile)", viz: "timeseries", stream: "battery", field: "cell_imbalance_mv", aggregation: "p95", at: { x: 6, y: 10, w: 6, h: 8 } }),
      seed({ title: "State of health distribution", viz: "histogram", stream: "battery", field: "soh_pct", aggregation: "last", at: { x: 0, y: 18, w: 4, h: 7 } }),
      seed({ title: "Min cell voltage", viz: "timeseries", stream: "battery", field: "cell_voltage_min_v", aggregation: "min", groupBy: "model", at: { x: 4, y: 18, w: 4, h: 7 } }),
      seed({ title: "Fleet state of charge", viz: "gauge", stream: "battery", field: "soc_pct", aggregation: "avg", at: { x: 8, y: 18, w: 4, h: 7 } }),
      seed({ title: "Pack temperature by hour", viz: "heatmap", stream: "battery", field: "cell_temp_max_c", aggregation: "max", at: { x: 0, y: 25, w: 12, h: 7 } }),
    ],
  };
}

function truckOperations(): Dashboard {
  return {
    id: "truck-operations",
    name: "Truck Operations",
    projectId: "haul-trk",
    description: "Assumed tenant: a mixed diesel and electric long-haul fleet, not a confirmed Bytebeam customer.",
    panels: [
      seed({ title: "Trucks online", viz: "stat", stream: "connectivity", field: "devices_online", aggregation: "sum", at: { x: 0, y: 0, w: 3, h: 5 } }),
      seed({ title: "Trucks stale · dead zone", viz: "stat", stream: "connectivity", field: "devices_stale", aggregation: "sum", at: { x: 3, y: 0, w: 3, h: 5 } }),
      seed({ title: "Active fault codes", viz: "stat", stream: "can_faults", field: "active_dtc_count", aggregation: "sum", at: { x: 6, y: 0, w: 3, h: 5 } }),
      seed({ title: "Low fuel alerts", viz: "stat", stream: "alerts", field: "low_fuel", aggregation: "sum", at: { x: 9, y: 0, w: 3, h: 5 } }),
      seed({ title: "Speed by corridor", viz: "timeseries", stream: "haul_trip", field: "speed_kmph", aggregation: "avg", groupBy: "region", at: { x: 0, y: 5, w: 6, h: 8 } }),
      seed({ title: "Truck positions", viz: "map", stream: "gps", field: "hdop", aggregation: "last", at: { x: 6, y: 5, w: 6, h: 8 } }),
      seed({ title: "Coolant temperature (diesel)", viz: "timeseries", stream: "j1939_engine", field: "coolant_temp_c", aggregation: "max", at: { x: 0, y: 13, w: 4, h: 7 } }),
      seed({ title: "Fuel level (diesel)", viz: "histogram", stream: "j1939_engine", field: "fuel_level_pct", aggregation: "last", at: { x: 4, y: 13, w: 4, h: 7 } }),
      seed({ title: "Truck battery charge (electric)", viz: "histogram", stream: "ev_powertrain", field: "pack_soc_pct", aggregation: "last", at: { x: 8, y: 13, w: 4, h: 7 } }),
      seed({ title: "Lowest tyre pressure", viz: "table", stream: "tpms", field: "tyre_pressure_min_kpa", aggregation: "last", at: { x: 0, y: 20, w: 6, h: 8 } }),
      seed({ title: "Reefer cargo temperature", viz: "timeseries", stream: "reefer", field: "cargo_temp_c", aggregation: "max", at: { x: 6, y: 20, w: 6, h: 8 } }),
      seed({ title: "Payload by model", viz: "bar", stream: "payload", field: "payload_kg", aggregation: "avg", groupBy: "model", at: { x: 0, y: 28, w: 4, h: 7 } }),
      seed({ title: "Idle time (last hour)", viz: "timeseries", stream: "haul_trip", field: "idle_min", aggregation: "avg", at: { x: 4, y: 28, w: 4, h: 7 } }),
      seed({ title: "Harsh braking events", viz: "timeseries", stream: "haul_trip", field: "harsh_brake_count", aggregation: "sum", at: { x: 8, y: 28, w: 4, h: 7 } }),
    ],
  };
}

function otaRollout(): Dashboard {
  return {
    id: "ota-rollout",
    name: "OTA Rollout",
    projectId: "zypp-del",
    description: "Firmware update to 2.6.0, rolled out cohort by cohort. Cohort B is failing and rolling back.",
    panels: [
      seed({ title: "Completed by cohort", viz: "timeseries", stream: "action_status", field: "completed", aggregation: "sum", groupBy: "cohort", at: { x: 0, y: 0, w: 6, h: 8 } }),
      seed({ title: "Failed by cohort", viz: "timeseries", stream: "action_status", field: "failed", aggregation: "sum", groupBy: "cohort", at: { x: 6, y: 0, w: 6, h: 8 } }),
      seed({ title: "Cohort B · failed", viz: "stat", stream: "action_status", field: "failed", aggregation: "sum", cohort: "B", at: { x: 0, y: 8, w: 3, h: 6 } }),
      seed({ title: "Cohort B · rolled back", viz: "stat", stream: "action_status", field: "rolled_back", aggregation: "sum", cohort: "B", at: { x: 3, y: 8, w: 3, h: 6 } }),
      seed({ title: "Progress by cohort", viz: "timeseries", stream: "action_status", field: "progress_pct", aggregation: "avg", groupBy: "cohort", at: { x: 6, y: 14, w: 6, h: 7 } }),
      seed({ title: "Cohort B · firmware update state", viz: "stateTimeline", stream: "action_status", field: "state", aggregation: "last", cohort: "B", at: { x: 0, y: 14, w: 6, h: 7 } }),
      seed({ title: "Firmware versions", viz: "donut", stream: "device_shadow", field: "status", aggregation: "last", groupBy: "firmware", at: { x: 9, y: 8, w: 3, h: 6 } }),
      seed({ title: "Motor-controller faults by cohort", viz: "timeseries", stream: "motor", field: "mcu_fault_count", aggregation: "sum", groupBy: "cohort", at: { x: 0, y: 21, w: 7, h: 7 } }),
      seed({ title: "Test group update time (95th percentile)", viz: "stat", stream: "action_status", field: "duration_s", aggregation: "p95", cohort: "A", at: { x: 6, y: 8, w: 3, h: 6 } }),
      seed({ title: "Firmware update progress by device", viz: "table", stream: "action_status", field: "progress_pct", aggregation: "last", at: { x: 7, y: 21, w: 5, h: 7 } }),
    ],
  };
}

function platformHealth(): Dashboard {
  return {
    id: "platform-health",
    name: "Platform Health & Ingest",
    projectId: "platform",
    description: "Bytebeam's own data intake, MQTT and action delivery. These figures are estimates; a regional outage and the catch-up after it show here.",
    panels: [
      seed({ title: "Total ingest rate", viz: "stat", stream: "platform_ingest", field: "messages_per_sec", aggregation: "sum", at: { x: 0, y: 0, w: 3, h: 5 } }),
      seed({ title: "MQTT connections", viz: "stat", stream: "mqtt_broker", field: "connections", aggregation: "sum", at: { x: 3, y: 0, w: 3, h: 5 } }),
      seed({ title: "Actions in flight", viz: "stat", stream: "action_dispatch", field: "actions_in_flight", aggregation: "sum", at: { x: 6, y: 0, w: 3, h: 5 } }),
      seed({ title: "Action dispatch success", viz: "stat", stream: "action_dispatch", field: "success_pct", aggregation: "min", at: { x: 9, y: 0, w: 3, h: 5 } }),
      seed({ title: "Ingest rate by stream", viz: "timeseries", stream: "platform_ingest", field: "messages_per_sec", aggregation: "sum", groupBy: "device", at: { x: 0, y: 5, w: 8, h: 8 } }),
      seed({ title: "Device to console delay (95th percentile)", viz: "timeseries", stream: "platform_ingest", field: "e2e_latency_ms", aggregation: "max", at: { x: 8, y: 5, w: 4, h: 8 } }),
      seed({ title: "MQTT connections per broker", viz: "timeseries", stream: "mqtt_broker", field: "connections", aggregation: "sum", groupBy: "device", at: { x: 0, y: 13, w: 6, h: 8 } }),
      seed({ title: "MQTT disconnects", viz: "timeseries", stream: "mqtt_broker", field: "disconnects_per_min", aggregation: "sum", at: { x: 6, y: 13, w: 6, h: 8 } }),
      seed({ title: "Action dispatch latency", viz: "timeseries", stream: "action_dispatch", field: "latency_ms", aggregation: "avg", at: { x: 0, y: 21, w: 6, h: 7 } }),
      seed({ title: "Rejected messages", viz: "timeseries", stream: "platform_ingest", field: "error_rate_pct", aggregation: "max", at: { x: 6, y: 21, w: 6, h: 7 } }),
    ],
  };
}

function nationalFreight(): Dashboard {
  return {
    id: "national-freight",
    name: "National Freight",
    projectId: "freight-ind",
    description: "A fictional all-India truck fleet on twelve highway routes.",
    panels: [
      seed({ title: "Where the trucks are", viz: "map", stream: "haul_trip", field: "speed_kmph", map: { colorBy: "value" }, at: { x: 0, y: 0, w: 8, h: 14 } }),
      seed({ title: "Trucks offline", viz: "stat", stream: "connectivity", field: "devices_offline", aggregation: "sum", at: { x: 8, y: 0, w: 4, h: 5 } }),
      seed({ title: "Speed", viz: "timeseries", stream: "haul_trip", field: "speed_kmph", aggregation: "avg", at: { x: 8, y: 5, w: 4, h: 9 } }),
      seed({ title: "Fuel level (diesel)", viz: "histogram", stream: "j1939_engine", field: "fuel_level_pct", aggregation: "last", at: { x: 0, y: 14, w: 12, h: 6 } }),
    ],
  };
}

/** Every seed dashboard, in the order the switcher lists them. */
export function seedDashboards(): Dashboard[] {
  return [fleetOverview(), batteryHealth(), truckOperations(), nationalFreight(), otaRollout(), platformHealth()];
}

/** One seed by id — what "reset to seed" restores. */
export function seedById(id: string): Dashboard | undefined {
  return seedDashboards().find((d) => d.id === id);
}
