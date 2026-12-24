/**
 * Bytebeam phrasing.
 *
 * The local grammar ranks catalog fields by word overlap, which works for
 * "pack voltage" and fails for the way a Bytebeam engineer actually asks:
 * "OTA rollout success for cohort B" names no field at all, and "devices
 * offline" is a count over a platform-computed stream, not a device signal.
 * These phrases map that vocabulary onto real catalog fields. Every result
 * still goes through draftToResult, so a phrase can never produce a panel the
 * catalog does not back.
 */

import { COHORTS, type Cohort } from "../../../shared/catalog/fleet";
import type { PanelDraft } from "./providers";

interface Phrase {
  /** Every pattern must match. */
  match: RegExp[];
  draft: PanelDraft;
}

const PHRASES: Phrase[] = [
  // update_firmware / OTA — success, failure, rollback, progress.
  { match: [/\b(ota|rollout|update_firmware|firmware updates?|updates?)\b/, /\b(rolled? ?back|rollbacks?)\b/], draft: { title: "Firmware updates rolled back", viz: "timeseries", stream: "action_status", field: "rolled_back", aggregation: "sum" } },
  { match: [/\b(ota|rollout|update_firmware|firmware updates?|updates?)\b/, /\b(fail(ed|ures?|ing)?)\b/], draft: { title: "Firmware update failures", viz: "timeseries", stream: "action_status", field: "failed", aggregation: "sum" } },
  { match: [/\b(ota|rollout|update_firmware|firmware updates?|updates?)\b/, /\b(success(ful)?|succeeded|completed?|done)\b/], draft: { title: "Firmware updates completed", viz: "timeseries", stream: "action_status", field: "completed", aggregation: "sum" } },
  { match: [/\b(ota|rollout|update_firmware|firmware updates?)\b/, /\b(progress|state|status)\b/], draft: { title: "Firmware update progress", viz: "timeseries", stream: "action_status", field: "progress_pct", aggregation: "avg" } },
  { match: [/\bfirmware (versions?|distribution)\b|\bversions? (in|across) the fleet\b/], draft: { title: "Firmware versions", viz: "donut", stream: "device_shadow", field: "status", aggregation: "last", groupBy: "firmware" } },

  // Connectivity — Device Pulse / No Signal.
  { match: [/\b(devices?|trucks?|vehicles?|scooters?)\b/, /\b(offline|no signal|no heartbeat|stopped reporting|not reporting)\b/], draft: { title: "Devices offline", viz: "timeseries", stream: "connectivity", field: "devices_offline", aggregation: "sum" } },
  { match: [/\b(devices?|trucks?|vehicles?|scooters?)\b/, /\bstale\b/], draft: { title: "Devices stale", viz: "timeseries", stream: "connectivity", field: "devices_stale", aggregation: "sum" } },
  { match: [/\b(devices?|trucks?|vehicles?|scooters?)\b/, /\bonline\b/], draft: { title: "Devices online", viz: "timeseries", stream: "connectivity", field: "devices_online", aggregation: "sum" } },

  // Platform.
  { match: [/\bingest\b/], draft: { title: "Ingest rate", viz: "timeseries", stream: "platform_ingest", field: "messages_per_sec", aggregation: "sum" } },
  { match: [/\bmqtt\b/, /\bconnections?\b/], draft: { title: "MQTT connections", viz: "timeseries", stream: "mqtt_broker", field: "connections", aggregation: "sum" } },
  { match: [/\baction\b/, /\b(dispatch|latency)\b/], draft: { title: "Action dispatch latency", viz: "timeseries", stream: "action_dispatch", field: "latency_ms", aggregation: "avg" } },

  // Alerts.
  { match: [/\blow (soc|battery|charge)\b/], draft: { title: "Low battery alerts", viz: "timeseries", stream: "alerts", field: "low_soc", aggregation: "sum" } },
  { match: [/\blow fuel\b|\bfuel theft\b/], draft: { title: "Low fuel alerts", viz: "timeseries", stream: "alerts", field: "low_fuel", aggregation: "sum" } },
  { match: [/\bgeofence\b/], draft: { title: "Geofence breaches", viz: "timeseries", stream: "alerts", field: "geofence_breach", aggregation: "sum" } },
  { match: [/\bover.?temp(erature)?\b|\bthermal (alerts?|excursion)\b/], draft: { title: "Over-temperature alerts", viz: "timeseries", stream: "alerts", field: "over_temperature", aggregation: "sum" } },
  { match: [/\b(fault codes?|dtcs?)\b/], draft: { title: "Active fault codes", viz: "timeseries", stream: "can_faults", field: "active_dtc_count", aggregation: "sum" } },

  // Trucks.
  { match: [/\btyre|\btire/], draft: { title: "Lowest tyre pressure", viz: "table", stream: "tpms", field: "tyre_pressure_min_kpa", aggregation: "min" } },
  { match: [/\breefer\b|\bcargo temp/], draft: { title: "Reefer cargo temperature", viz: "timeseries", stream: "reefer", field: "cargo_temp_c", aggregation: "max" } },
  { match: [/\bcoolant\b/], draft: { title: "Coolant temperature", viz: "timeseries", stream: "j1939_engine", field: "coolant_temp_c", aggregation: "max" } },
  { match: [/\bharsh brak/], draft: { title: "Harsh braking", viz: "timeseries", stream: "haul_trip", field: "harsh_brake_count", aggregation: "sum" } },
  { match: [/\bidl(e|ing)\b/], draft: { title: "Idle time", viz: "timeseries", stream: "haul_trip", field: "idle_min", aggregation: "avg" } },
  { match: [/\bpayload\b|\bload weight\b/], draft: { title: "Payload", viz: "timeseries", stream: "payload", field: "payload_kg", aggregation: "avg" } },
];

/** "cohort B", "cohort b" → "B". */
export function detectCohort(text: string): Cohort | null {
  const m = /\bcohort\s+([a-d])\b/i.exec(text);
  if (!m) return null;
  const c = m[1]!.toUpperCase() as Cohort;
  return COHORTS.includes(c) ? c : null;
}

/**
 * A draft for Bytebeam phrasing, or null when none of it applies. Grouping
 * and cohort are read off the prompt too: "failures by cohort" splits per
 * cohort; "for cohort B" pins the panel to one.
 */
export function matchBytebeamPhrase(text: string): PanelDraft | null {
  const lower = text.toLowerCase();
  const hit = PHRASES.find((p) => p.match.every((re) => re.test(lower)));
  if (!hit) return null;
  const cohort = detectCohort(lower);
  const draft: PanelDraft = { ...hit.draft };
  if (/\bby cohort\b|\bper cohort\b/.test(lower)) draft.groupBy = "cohort";
  else if (/\bby (stream|broker|node)\b/.test(lower)) draft.groupBy = "device";
  else if (/\bby (corridor|region)\b/.test(lower)) draft.groupBy = "region";
  else if (/\bby model\b/.test(lower)) draft.groupBy = "model";
  if (cohort) {
    draft.cohort = cohort;
    draft.title = `${draft.title} · cohort ${cohort}`;
  }
  if (/\b(current|now|right now|how many)\b/.test(lower) && draft.viz === "timeseries") draft.viz = "stat";
  return draft;
}
