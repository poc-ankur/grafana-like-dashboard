# Mock data plan — Bytebeam-native telemetry

**Status: built.** The notes marked *As built* record where the build
departed from the proposal and why.

**Decisions (2026-12-20):** real multiple dashboards with a switcher · existing
projects renamed to fictional names (ids unchanged) · PanelSpec v5 adds
`cohort` to `groupBy` plus an optional per-panel `query.cohort` filter (with
migration and migration test) · the truck tenant is a **mixed fleet** (diesel
J1939 and electric, split by a `powertrain` metadata tag).

Grounded in [bytebeam.md](bytebeam.md). Tags: **[C]** confirmed Bytebeam term,
**[I]** inferred, **[A]** labelled assumption. Every new field gets a `label`,
`unit`, `description` (new catalog property) and `shape`.

## 1. Projects (Bytebeam "project" = BytePrism fleet)

Existing three projects stay (ids unchanged so saved dashboards and URLs keep working).

| id | Project | Class | Devices | Regions | Tag |
| --- | --- | --- | --- | --- | --- |
| `zypp-del` | Metro 2W delivery · Delhi NCR | two-wheeler EV | 1,200 | Delhi NCR | existing |
| `lectrix-blr` | City commuter 2W · Bengaluru | two-wheeler EV | 400 | Bengaluru | existing |
| `pilot-pnq` | Pune pilot | two-wheeler EV | 40 | Pune | existing (stays the unhealthy one) |
| `haul-trk` | Long-haul trucks | heavy truck: ~220 diesel (J1939) + ~100 electric, `powertrain` tag | 320 | Mumbai–Pune, Delhi–Jaipur, Bengaluru–Chennai corridors | **[A] assumed tenant**, labelled in UI |
| `bess-grid` | Stationary battery storage | battery storage unit | 120 | Bengaluru, Pune | [C] battery vertical; tenant itself [A] |
| `platform` | Bytebeam platform (internal) | 6 MQTT broker nodes, 12 ingest workers (one per stream), 3 action dispatchers | 21 | — | [I] |

About 2,100 devices in total. **New device metadata [C]:** `cohort` (A–D,
shown as "Cohort A · canary", "Cohort B · 25 %", and so on) and
`deviceClass`. GPS bounds are reconciled per region; today every fleet sits on
Bengaluru coordinates.

A stream queried against a project whose device class does not have it
(for example `tpms` on a 2W project) returns the **"never-reported"** empty, the
third empty, which today is unreachable. Its copy will read "This project's
devices don't send the `tpms` stream."

## 2. Streams and metrics

Shapes: S steady · D diurnal · K spiky · M monotonic · B bursty · St step.
Audience: **Ops** customer fleet operator · **FW** firmware / device engineer · **Plat** Bytebeam platform team.

### 2.1 Two-wheeler EV (existing streams kept, new fields added)

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `device_shadow.status` [C] | Status | enum riding / charging / parked / fault | — | St | Ops |
| `device_shadow.signal_strength_dbm` | Cellular signal | dBm | −110 … −60 | D | FW |
| `battery.cell_voltage_min_v` / `_max_v` | Min / max cell voltage | V | 2.9 … 3.65 (LFP) | D | FW |
| `battery.cell_imbalance_mv` | Cell imbalance | mV | 5 … 80, warn 50 | K | FW |
| `motor.mcu_fault_count` | Motor-controller faults | count | 0 … 5 | B | FW |
| `trips.distance_km` / `duration_min` / `energy_wh_per_km` | Trip distance / duration / efficiency | km / min / Wh/km | 1–60 / 5–120 / 25–45 | B | Ops |
| existing `battery.*`, `motor.*`, `vehicle.*`, `charging.*`, `gps.*`, `logs.*` | unchanged; descriptions added | | | | |

### 2.2 Heavy truck **[A]** (J1939-style; "J1939" DBC type is [C])

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `j1939_engine.engine_rpm` | Engine speed | rpm | 600 … 2,100 | D | Ops/FW |
| `j1939_engine.coolant_temp_c` | Coolant temperature | °C | 75 … 110, warn 100, crit 105 | S | FW |
| `j1939_engine.fuel_level_pct` | Fuel level | % | 5 … 100 | M (drain, step refuel) | Ops |
| `j1939_engine.engine_load_pct` | Engine load | % | 0 … 100 | D | Ops |
| `tpms.tyre_pressure_min_kpa` | Lowest tyre pressure | kPa | 620 … 860 | S | Ops |
| `tpms.tyre_temp_max_c` | Hottest tyre | °C | 20 … 95, warn 80 | D | Ops |
| `payload.payload_kg` | Payload | kg | 0 … 25,000 | St | Ops |
| `reefer.cargo_temp_c` | Reefer cargo temperature | °C | −25 … +8, warn −15 | S | Ops (reefer cohort only) |
| `reefer.door_open` | Reefer door | enum closed / open | — | St | Ops |
| `haul_trip.speed_kmph` | Speed | km/h | 0 … 90 | D | Ops |
| `haul_trip.idle_min` | Idle time (rolling 1 h) | min | 0 … 60 | B | Ops |
| `haul_trip.harsh_brake_count` / `harsh_accel_count` | Harsh braking / acceleration | count | 0 … 6 | B | Ops |
| `can_faults.active_dtc_count` | Active fault codes (DTC) | count | 0 … 8 | B | FW |
| `can_faults.mil` | Check-engine lamp | enum off / on | — | St | FW |

Electric trucks send `ev_powertrain` instead of `j1939_engine`:

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `ev_powertrain.pack_soc_pct` | Traction pack SOC | % | 10 … 100 | M (drain, step charge) | Ops |
| `ev_powertrain.pack_voltage_v` | Traction pack voltage | V | 560 … 760 | D | FW |
| `ev_powertrain.pack_temp_max_c` | Max pack temperature | °C | 15 … 55, warn 45, crit 52 | D | FW |
| `ev_powertrain.motor_temp_c` | Traction motor temperature | °C | 30 … 140, warn 120 | D | FW |

The stream a device sends is chosen per device by `powertrain`. A fleet aggregate
of `j1939_engine` counts only diesel trucks, and electric trucks are not counted
as stale for it. A device-scoped query for a stream that device's powertrain
does not send returns "never-reported".

### 2.3 Battery storage unit

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `bess.rack_voltage_v` | Rack voltage | V | 680 … 820 | D | FW |
| `bess.power_kw` | Charge(−) / discharge(+) power | kW | −250 … 250 | D | Ops |
| `bess.soc_pct` | State of charge | % | 10 … 95 | D | Ops |
| `bess.cell_temp_max_c` | Max cell temperature | °C | 20 … 60, warn 45, crit 52 | D | FW |
| `bess.cycle_count` | Cycle count | cycles | 200 … 3,000 | M | Ops |

### 2.4 Fleet and OTA ops (every device project)

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `action_status.state` [C] | `update_firmware` state | enum Scheduled / Running / Completed / Failed | — | St | FW |
| `action_status.progress_pct` [C] | `update_firmware` progress | % | 0 … 100 | M | FW |
| `action_status.completed` / `failed` / `rolled_back` | Completed / failed / rolled-back (sum = device count) | count | 0/1 per device | St | FW |
| `action_status.latency_s` | Dispatch → Completed | s | 60 … 900 | K | FW/Plat |
| firmware distribution | `groupBy: firmware`, `count` | devices | — | — | FW |
| `uplink_system_stats.used_memory_mb` [C stream] | uplink RAM | MB | 8 … 64 | S | FW |
| `uplink_processor_stats.cpu_pct` [C stream] | uplink CPU | % | 0.5 … 15 | K | FW |

State names: the console docs show *Scheduled / Completed / Failed*, and uplink
adds *Running*. "Rollback" uses Bytebeam's self-reported "One step roll backs".

### 2.5 Platform health (`platform` project) [I]

| stream.field | Label | Unit | Range | Shape | Audience |
| --- | --- | --- | --- | --- | --- |
| `platform_ingest.messages_per_sec` (one ingest worker per stream) | Ingest rate | msg/s | 200 … 12,000 | D+K | Plat |
| `platform_ingest.e2e_latency_ms` | Device → console latency (p95) | ms | 150 … 4,000 | K | Plat |
| `platform_ingest.error_rate_pct` | Rejected messages | % | 0 … 5 | K | Plat |
| `mqtt_broker.connections` | MQTT connections | count | 0 … 1,000 per node | D | Plat |
| `mqtt_broker.disconnects_per_min` | Disconnects | /min | 0 … 400 | K | Plat |
| `action_dispatch.latency_ms` | Action dispatch latency | ms | 80 … 2,500 | K | Plat |
| `action_dispatch.success_pct` | Action dispatch success | % | 80 … 100 | S | Plat |
| `connectivity.devices_online` / `devices_stale` / `devices_offline` (one monitor per project, **computed from that project's real heartbeat data**, not invented) | Devices online / stale / offline | devices | 0 … project size | D | Ops/Plat |

Thresholds for "last heartbeat" follow the existing rule: stale after
3 × stream cadence and offline after 10 minutes, in line with Device Pulse's
"<10 min" bucket.

### 2.6 Events and alerts (`alerts` stream, 0/1 per device, `sum` = devices in alert)

`geofence_breach`, `over_temperature`, `low_soc` (2W / BESS) or `low_fuel` (truck),
`fault_code_active`. Labels follow Bytebeam's **Signal Based Alert** wording.
"Devices that stop reporting" is the **No Signal Alert** view, read from
`connectivity.devices_offline` and the stale badge.

## 3. Scripted stories (deterministic, anchored relative to "now")

1. **Bad rollout:** `update_firmware` → v2.6.0 started 5 h ago, phased by cohort. Cohort B shows about 18 % `Failed`, `rolled_back` back to 2.5.1, and raised `motor.mcu_fault_count` on devices that took 2.6.0.
2. **Regional connectivity dip:** from 3 h ago to 2 h 20 m ago, about 35 % of Delhi NCR devices drop off. `connectivity.devices_offline` and `mqtt_broker.connections` both dip. Because uplink buffers and replays, the device data is **backfilled** afterwards, with no gap. [C behaviour]
3. **Ingest spike:** on reconnect, about 2 h 20 m ago, `platform_ingest.messages_per_sec` runs 3–4× for about 10 minutes as the backlog flushes, and `e2e_latency_ms` climbs.
4. **Battery thermal excursion:** six Delhi NCR delivery scooters on model EV-2W-B1 climb past 55 °C and then 62 °C over the last 90 minutes. A BESS rack also warms, past warning but not to critical. *As built:* this moved from Bengaluru to Delhi NCR, because the Bengaluru commuters are parked overnight (story 6) and a scooter that isn't reporting can't show an excursion. The generic "a few devices run hot" ramp now eases to just past warning, so only this story crosses critical.
5. **Truck dead zone:** about 25 trucks on the Mumbai–Pune ghat section are silent **now** (6–12 minutes, so stale and excluded from aggregates). Earlier tunnel passes appear as late-arriving data.
6. **Overnight offline:** Bengaluru commuter vehicles are ignition-off from about 23:00–24:00 until 05:30–06:30 IST, staggered per vehicle. That leaves a real gap, never a flat line, and `devices_offline` rises.

This needs one generator change: a device's silence becomes a function of time,
`isReporting(device, t, now)`, instead of a single cutoff. Aggregates, freshness
and stale counts all read that one function.

## 4. Presentation

- Catalog gains `description` per field and per stream, plus a `deviceClasses` list per stream.
- These surface in the metric picker (description under the select), panel tooltips and legends (label · unit), and the ask-bar suggestions.
- Ask bar fixtures and local grammar get Bytebeam phrasing, for example "OTA rollout success for cohort B", "devices offline in the last hour", "update_firmware failures by cohort", "ingest rate by stream", "trucks with low tyre pressure", "reefer temperature".
- Copy: the "Fleet" selector becomes **Project**, the stale badge reads "no heartbeat for 4m", and the empty states use stream and project wording. The truck project shows an "Assumed tenant · not a Bytebeam customer" chip.
- Seed dashboards: **Fleet Overview**, **Battery Health**, **Truck Operations**, **OTA Rollout**, **Platform Health & Ingest**. The existing panels go into Fleet Overview and Battery Health. Dashboards become a list with a switcher in the left rail. Each seed dashboard opens on its default project, and the dashboard store gets a schema bump and migration.

## 5. Tests

- **Unit:** generator determinism per stream, ranges and units for every field, each story (window, magnitude, cohort), `isReporting` across the overnight and dead-zone windows, connectivity counts matching real heartbeats, the never-reported empty, and the migration test for the new PanelSpec version.
- **Component:** metric picker shows label, unit and description; panel legend and tooltip units; the assumed-tenant chip; ask-bar Bytebeam prompts.
- **E2E:** dashboard switcher journey (open OTA Rollout and see the cohort panels; open Truck Operations and see the assumed-tenant chip). Existing E2E specs that assert the "Fleet overview" heading are updated to "Fleet Overview".

## 6. As built — other departures

- **Reporting vs connection.** Story windows live in `shared/query/worker/reporting.ts` as two functions rather than one `isReporting`. `dataGapStart` says whether data exists at t (current silence, ignition-off nights). `disconnectedSince` says whether the connection was up, and also covers outages that uplink later backfilled (the regional dip and past tunnel passes).
- **Action states.** `action_status.state` uses *Scheduled / Running / Completed / Failed*: the console's three plus uplink's "Running". Uplink's own "Progress" state is folded into Running, with a separate `progress_pct`.
- **Connectivity is derived.** `connectivity.devices_*` is counted by the platform over every device in scope, so it is never stale and excludes nobody. Thresholds: online ≤ 3 min, stale ≤ 10 min, offline beyond.
- **Duration.** `action_status.duration_s` counts the elapsed time while an update is Running. The OTA dashboard's p95 is therefore pinned to cohort A, the completed canary, so Running devices don't inflate it.
- **SOC drains.** Scooter `battery.soc_pct` is now a sawtooth (drain through a shift, jump at a charge or swap), so low-SOC alerts actually fire. `device_shadow.soc_pct` mirrors it.
- **Snapshot cap (pre-existing).** Snapshot panels (tables, donuts, histograms) read at most 200 devices. On a 1,200-device project, "Firmware versions" therefore shows 200 devices, not 1,200. This was not changed.
- **Performance.** Samplers are built once per device per query instead of re-hashing seeds per sample. That makes a 6 h, 1,200-device aggregate about 8× faster than before this change (≈80 ms against ≈640 ms in the unit runner).
- **Whole-window silence is stale, not empty** (decided 2026-12-23). When every device in scope is silent for the whole window (City Commuter 2W overnight, or a dead device on a short range), the Worker returns the stale state with the silent count and the age of the last reading. The panel says so in words. "No readings in this window" is now reserved for windows where devices are reporting but had no rows, such as `action_status` before the rollout existed.
