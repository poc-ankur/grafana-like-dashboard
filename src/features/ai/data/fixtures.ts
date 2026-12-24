/**
 * Recorded responses.
 *
 * A fixed prompt set with the drafts a model returned for them, so a demo
 * works with no key, no network and no quota. These are replayed, not
 * generated — and they go through exactly the same validation and repair as a
 * live response, so the recorded path cannot be more permissive than the real
 * one.
 */

import type { PanelDraft } from "./providers";

export interface Fixture {
  /** Every token must appear in the prompt for this fixture to match. */
  match: string[];
  draft: PanelDraft;
}

export const FIXTURES: Fixture[] = [
  {
    match: ["cpu"],
    // Deliberately kept: the model names the wrong stream for a real field.
    // The repair layer moves it to uplink_system_stats.cpu_pct and says so,
    // rather than quietly building a motor panel.
    draft: { stream: "motor", field: "cpu usage" },
  },
  {
    match: ["battery", "temp"],
    draft: {
      title: "Battery temperature",
      viz: "timeseries",
      stream: "battery",
      field: "cell_temp_max_c",
      aggregation: "max",
      range: "6h",
    },
  },
  {
    match: ["temperature"],
    draft: {
      clarify: {
        question: "Several streams report a temperature. Which one?",
        options: [
          { label: "Max cell temperature (battery)", stream: "battery", field: "cell_temp_max_c" },
          { label: "Motor temperature (motor)", stream: "motor", field: "motor_temp_c" },
          { label: "Controller temperature (motor)", stream: "motor", field: "controller_temp_c" },
          { label: "Coolant temperature (diesel engine)", stream: "j1939_engine", field: "coolant_temp_c" },
          { label: "Max pack temperature (EV powertrain)", stream: "ev_powertrain", field: "pack_temp_max_c" },
          { label: "Reefer cargo temperature (reefer)", stream: "reefer", field: "cargo_temp_c" },
          { label: "Max cell temperature (battery storage)", stream: "bess", field: "cell_temp_max_c" },
        ],
      },
    },
  },
  {
    match: ["state of charge"],
    draft: { title: "State of charge", viz: "timeseries", stream: "battery", field: "soc_pct", aggregation: "avg" },
  },
  {
    match: ["soc", "model"],
    draft: {
      title: "Battery charge by model",
      viz: "bar",
      stream: "battery",
      field: "soc_pct",
      aggregation: "avg",
      groupBy: "model",
    },
  },
  {
    // Only when it is charge being asked about: "which devices" alone once
    // answered "which devices are overheating?" with a table of charge.
    match: ["which", "devices", "charge"],
    draft: { title: "Devices by battery charge", viz: "table", stream: "battery", field: "soc_pct", aggregation: "last" },
  },
  {
    match: ["speed"],
    draft: { title: "Speed", viz: "timeseries", stream: "vehicle", field: "speed_kmph", aggregation: "avg" },
  },
];
