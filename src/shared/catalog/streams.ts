/**
 * Stream catalog.
 *
 * This is the single source of truth for what data exists. The panel editor
 * populates its dropdowns from here, the Worker generates values from the
 * field descriptors here, and the AI layer is handed this catalog as context so
 * it can only ever name a field that exists.
 *
 * Names follow Bytebeam's model (docs/research/bytebeam.md §2): a *stream* is
 * one time-series table per device, sent on its own MQTT topic; `device_shadow`
 * is the default stream every project has; `action_status` is where devices
 * report `update_firmware` progress. Streams Bytebeam does not define itself
 * (the truck and platform ones) are named in the same snake_case style and
 * their descriptions say what they stand for.
 */

import type { DeviceClass } from "./fleet";

export type FieldKind = "numeric" | "enum" | "text";

/**
 * How a value moves over time — what the generator draws, and what a reader
 * should expect to see. "diurnal" is the original behaviour every pre-existing
 * field keeps.
 */
export type FieldShape =
  | "diurnal" // busier mornings and evenings
  | "steady" // flat with gentle wander
  | "spiky" // flat with occasional short spikes
  | "bursty" // small integer counts, mostly zero
  | "monotonic" // only ever climbs (cycle counts, odometers)
  | "sawtooth" // drains then refills (fuel, a truck's traction pack)
  | "step"; // holds a level for hours, then jumps (payload)

/**
 * Where a value comes from. Most fields are a device's own signal; the rest are
 * computed from other data so the stories stay internally consistent — an
 * "over temperature" alert is raised exactly when the cell temperature it
 * watches is over its threshold, not on an independent coin flip.
 */
export type FieldSource = "signal" | "ota" | "alert" | "platform" | "connectivity";

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  unit?: string;
  /** One line a fleet operator or firmware engineer can read in the picker. */
  description?: string;
  /** Plausible operating range. The generator stays inside it; gauges use it as a scale. */
  min?: number;
  max?: number;
  /** Typical resting value — the centre the generator wanders around. */
  base?: number;
  /** For enum fields, the complete set of states. */
  values?: readonly string[];
  /** Default warning / critical thresholds, where the domain has an obvious one. */
  warnAbove?: number;
  critAbove?: number;
  shape?: FieldShape;
  source?: FieldSource;
  /** Whole numbers only (counts, 0/1 flags). */
  integer?: boolean;
  /** Narrower than the stream's own device classes, when only some devices
   *  that send the stream carry this column. */
  deviceClasses?: readonly DeviceClass[];
}

export interface StreamSpec {
  name: string;
  label: string;
  description: string;
  /** Expected reporting interval. Freshness is judged against this, not a guess. */
  cadenceSec: number;
  /** Which device classes send this stream. A device outside this list has
   *  never reported it — a different empty from "nothing in this window". */
  deviceClasses: readonly DeviceClass[];
  /** Only devices with a refrigerated body send this stream. */
  reeferOnly?: boolean;
  /** Computed by the platform from device heartbeats rather than sent by any
   *  device, so it is never stale and excludes nobody. */
  derived?: boolean;
  fields: readonly FieldSpec[];
}

const TWO_W: readonly DeviceClass[] = ["two_wheeler"];
const TRUCKS: readonly DeviceClass[] = ["truck_diesel", "truck_ev"];
const VEHICLES: readonly DeviceClass[] = ["two_wheeler", "truck_diesel", "truck_ev"];
const BATTERIES: readonly DeviceClass[] = ["two_wheeler", "truck_ev", "bess"];
const FIELD_DEVICES: readonly DeviceClass[] = ["two_wheeler", "truck_diesel", "truck_ev", "bess"];
/** Every class, platform nodes included: everything Bytebeam manages has a shadow. */
const ALL_DEVICES: readonly DeviceClass[] = [...FIELD_DEVICES, "mqtt_broker", "ingest_worker", "action_dispatcher"];

export const STREAMS: readonly StreamSpec[] = [
  /* ------------------------------------------------------ every project */
  {
    name: "device_shadow",
    label: "Device shadow",
    description: "Bytebeam's default stream: each device's latest reported state, sent every 60 s.",
    cadenceSec: 60,
    deviceClasses: ALL_DEVICES,
    fields: [
      {
        key: "status",
        label: "Status",
        kind: "enum",
        values: ["active", "idle", "charging", "parked", "fault"],
        description: "The device shadow's default Status field, as the device reports it.",
      },
      {
        key: "signal_strength_dbm",
        label: "Cellular signal",
        kind: "numeric",
        unit: "dBm",
        min: -115,
        max: -55,
        base: -82,
        shape: "steady",
        deviceClasses: FIELD_DEVICES,
        description: "Modem RSSI. Below about −105 dBm, uplink starts buffering to disk.",
      },
      {
        key: "soc_pct",
        label: "State of charge",
        kind: "numeric",
        unit: "%",
        min: 0,
        max: 100,
        base: 62,
        deviceClasses: TWO_W,
        description: "Battery level mirrored into the shadow, so the device list can show it.",
      },
      {
        key: "odometer_km",
        label: "Odometer",
        kind: "numeric",
        unit: "km",
        min: 0,
        max: 60000,
        base: 14200,
        deviceClasses: TWO_W,
        description: "Total distance the vehicle has covered.",
      },
      {
        key: "online",
        label: "Online",
        kind: "numeric",
        min: 0,
        max: 1,
        base: 1,
        description: "1 while the device is sending its shadow. Devices with no heartbeat are excluded, not drawn as 0.",
      },
    ],
  },
  {
    name: "action_status",
    label: "Action status · update_firmware",
    description: "Progress devices report for the project's current update_firmware rollout.",
    cadenceSec: 60,
    deviceClasses: FIELD_DEVICES,
    fields: [
      {
        key: "state",
        label: "update_firmware state",
        kind: "enum",
        values: ["Scheduled", "Running", "Completed", "Failed"],
        source: "ota",
        description: "Where this device's update is. Scheduled means queued but not yet dispatched.",
      },
      {
        key: "progress_pct",
        label: "update_firmware progress",
        kind: "numeric",
        unit: "%",
        min: 0,
        max: 100,
        source: "ota",
        shape: "monotonic",
        description: "Download and install progress the device reports, 0–100.",
      },
      {
        key: "completed",
        label: "Completed",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "ota",
        description: "1 once the update has completed. Sum it to count completed devices.",
      },
      {
        key: "failed",
        label: "Failed",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "ota",
        description: "1 once the update has failed. Sum it to count failures.",
      },
      {
        key: "rolled_back",
        label: "Rolled back",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "ota",
        description: "1 once a failed device has been rolled back to its previous firmware.",
      },
      {
        key: "duration_s",
        label: "update_firmware duration",
        kind: "numeric",
        unit: "s",
        min: 0,
        max: 20000,
        source: "ota",
        description: "Seconds since dispatch, frozen once the update completes or fails.",
      },
    ],
  },
  {
    name: "uplink_system_stats",
    label: "uplink system stats",
    description: "Resource use of the uplink agent on the device, reported every 30 s.",
    cadenceSec: 30,
    deviceClasses: FIELD_DEVICES,
    fields: [
      {
        key: "used_memory_mb",
        label: "uplink memory",
        kind: "numeric",
        unit: "MB",
        min: 6,
        max: 64,
        base: 18,
        shape: "steady",
        warnAbove: 48,
        description: "RAM held by the uplink process, including its in-memory buffer.",
      },
      {
        key: "cpu_pct",
        label: "uplink CPU",
        kind: "numeric",
        unit: "%",
        min: 0,
        max: 40,
        base: 3,
        shape: "spiky",
        description: "CPU used by the uplink process. Spikes while it flushes a backlog.",
      },
      {
        key: "persisted_packets",
        label: "Buffered packets",
        kind: "numeric",
        unit: "packets",
        min: 0,
        max: 5000,
        base: 0,
        shape: "bursty",
        integer: true,
        description: "Packets uplink is holding while the network is down. They are replayed on reconnect.",
      },
    ],
  },
  {
    name: "alerts",
    label: "Alerts",
    description: "Signal-based alert sessions open per device. Sum a field to count devices in alert.",
    cadenceSec: 60,
    deviceClasses: FIELD_DEVICES,
    fields: [
      {
        key: "over_temperature",
        label: "Over-temperature alert",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: ["two_wheeler", "truck_diesel", "truck_ev", "bess"],
        description: "Open while battery, pack or coolant temperature is over its warning threshold.",
      },
      {
        key: "low_soc",
        label: "Low SOC alert",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: BATTERIES,
        description: "Open while state of charge is below 20%.",
      },
      {
        key: "low_fuel",
        label: "Low fuel alert",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: ["truck_diesel"],
        description: "Open while a diesel truck's fuel level is below 15%.",
      },
      {
        key: "geofence_breach",
        label: "Geofence breach",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: VEHICLES,
        description: "Open while a vehicle is outside its assigned geofence.",
      },
      {
        key: "fault_code_active",
        label: "Fault code active",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: VEHICLES,
        description: "Open while a CAN fault (truck DTC or motor-controller fault) is active.",
      },
    ],
  },
  {
    name: "connectivity",
    label: "Connectivity (Device Pulse)",
    description: "Devices by last heartbeat, computed by the platform: online ≤3 min, stale ≤10 min, offline beyond.",
    cadenceSec: 60,
    deviceClasses: FIELD_DEVICES,
    derived: true,
    fields: [
      {
        key: "devices_online",
        label: "Devices online",
        kind: "numeric",
        unit: "devices",
        source: "connectivity",
        integer: true,
        description: "Devices whose last heartbeat is under 3 minutes old.",
      },
      {
        key: "devices_stale",
        label: "Devices stale",
        kind: "numeric",
        unit: "devices",
        source: "connectivity",
        integer: true,
        description: "Last heartbeat 3–10 minutes ago. Usually a dead zone or a flaky modem.",
      },
      {
        key: "devices_offline",
        label: "Devices offline",
        kind: "numeric",
        unit: "devices",
        source: "connectivity",
        integer: true,
        description: "No heartbeat for over 10 minutes. This is what a No Signal Alert fires on.",
      },
    ],
  },

  /* ------------------------------------------------- two-wheeler EVs */
  {
    name: "battery",
    label: "Battery (BMS)",
    description: "BMS signals decoded from CAN, every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "pack_voltage_v", label: "Pack voltage", kind: "numeric", unit: "V", min: 44, max: 59, base: 52, description: "Total pack voltage of the 51.2 V-class pack." },
      { key: "pack_current_a", label: "Pack current", kind: "numeric", unit: "A", min: -40, max: 90, base: 18, description: "Positive while discharging, negative while charging or regenerating." },
      { key: "soc_pct", label: "State of charge", kind: "numeric", unit: "%", min: 0, max: 100, base: 62, shape: "sawtooth", description: "Usable charge left, as the BMS estimates it. It drains through a shift and jumps back at a charge or swap." },
      {
        key: "cell_temp_max_c",
        label: "Max cell temperature",
        kind: "numeric",
        unit: "°C",
        min: 18,
        max: 72,
        base: 41,
        warnAbove: 55,
        critAbove: 62,
        description: "Hottest cell in the pack. Warning at 55 °C, critical at 62 °C.",
      },
      { key: "cell_temp_min_c", label: "Min cell temperature", kind: "numeric", unit: "°C", min: 15, max: 60, base: 36, description: "Coolest cell in the pack." },
      { key: "soh_pct", label: "State of health", kind: "numeric", unit: "%", min: 70, max: 100, base: 96, description: "Remaining capacity compared with a new pack." },
      { key: "cell_voltage_min_v", label: "Min cell voltage", kind: "numeric", unit: "V", min: 2.9, max: 3.65, base: 3.28, shape: "steady", description: "Lowest LFP cell voltage in the pack." },
      { key: "cell_voltage_max_v", label: "Max cell voltage", kind: "numeric", unit: "V", min: 2.95, max: 3.65, base: 3.31, shape: "steady", description: "Highest LFP cell voltage in the pack." },
      {
        key: "cell_imbalance_mv",
        label: "Cell imbalance",
        kind: "numeric",
        unit: "mV",
        min: 4,
        max: 90,
        base: 18,
        shape: "spiky",
        warnAbove: 50,
        critAbove: 75,
        description: "Max minus min cell voltage. A rising spread is an early sign of a weak cell.",
      },
    ],
  },
  {
    name: "motor",
    label: "Motor controller",
    description: "Motor controller (MCU) signals from CAN, every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "rpm", label: "Motor RPM", kind: "numeric", unit: "rpm", min: 0, max: 6500, base: 2400, description: "Motor shaft speed." },
      { key: "torque_nm", label: "Torque", kind: "numeric", unit: "Nm", min: 0, max: 120, base: 42, description: "Torque the controller commands." },
      {
        key: "motor_temp_c",
        label: "Motor temperature",
        kind: "numeric",
        unit: "°C",
        min: 20,
        max: 130,
        base: 68,
        warnAbove: 105,
        critAbove: 118,
        description: "Stator winding temperature. The controller derates above 105 °C.",
      },
      {
        key: "controller_temp_c",
        label: "Controller temperature",
        kind: "numeric",
        unit: "°C",
        min: 20,
        max: 105,
        base: 54,
        warnAbove: 85,
        critAbove: 95,
        description: "MOSFET heatsink temperature of the motor controller.",
      },
      {
        key: "mcu_fault_count",
        label: "Motor-controller faults",
        kind: "numeric",
        unit: "faults",
        min: 0,
        max: 6,
        base: 0,
        shape: "bursty",
        integer: true,
        description: "Controller faults raised in the last reporting window.",
      },
    ],
  },
  {
    name: "vehicle",
    label: "Vehicle",
    description: "Ride signals from the vehicle control unit, every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "speed_kmph", label: "Speed", kind: "numeric", unit: "km/h", min: 0, max: 95, base: 28, description: "Road speed." },
      { key: "trip_distance_km", label: "Trip distance", kind: "numeric", unit: "km", min: 0, max: 180, base: 22, description: "Distance on the current trip meter." },
      { key: "regen_power_w", label: "Regen power", kind: "numeric", unit: "W", min: 0, max: 2800, base: 420, description: "Power recovered while braking." },
      { key: "mode", label: "Mode", kind: "enum", values: ["ride", "charge", "idle", "fault"], description: "Drive mode the vehicle reports." },
    ],
  },
  {
    name: "trips",
    label: "Trips",
    description: "One summary per ride session, every 5 min. Feeds the Sessions view.",
    cadenceSec: 300,
    deviceClasses: TWO_W,
    fields: [
      { key: "distance_km", label: "Trip distance", kind: "numeric", unit: "km", min: 1, max: 60, base: 9, shape: "bursty", description: "Distance covered in the trip." },
      { key: "duration_min", label: "Trip duration", kind: "numeric", unit: "min", min: 4, max: 120, base: 26, description: "Time from ignition-on to ignition-off." },
      { key: "energy_wh_per_km", label: "Energy per km", kind: "numeric", unit: "Wh/km", min: 22, max: 48, base: 31, shape: "steady", description: "Trip efficiency. Lower is better." },
    ],
  },
  {
    name: "charging",
    label: "Charging",
    description: "Charging-session summaries, every 5 min.",
    cadenceSec: 300,
    deviceClasses: TWO_W,
    fields: [
      { key: "energy_kwh", label: "Energy delivered", kind: "numeric", unit: "kWh", min: 0, max: 7, base: 2.4, description: "Energy delivered to the pack in the session." },
      { key: "duration_s", label: "Session duration", kind: "numeric", unit: "s", min: 0, max: 9000, base: 2700, description: "Length of the charging session." },
      { key: "charger_type", label: "Charger type", kind: "enum", values: ["ac_slow", "ac_fast", "swap"], description: "Charger the session used." },
    ],
  },
  {
    name: "gps",
    label: "GPS",
    description: "Location fix from the telematics unit, every 30 s.",
    cadenceSec: 30,
    deviceClasses: VEHICLES,
    fields: [
      { key: "lat", label: "Latitude", kind: "numeric", unit: "°", min: 8, max: 30, base: 12.93, description: "WGS-84 latitude." },
      { key: "lon", label: "Longitude", kind: "numeric", unit: "°", min: 70, max: 82, base: 77.68, description: "WGS-84 longitude." },
      { key: "hdop", label: "HDOP", kind: "numeric", min: 0.6, max: 5, base: 1.2, description: "Horizontal dilution of precision. Under 2 is a good fix." },
    ],
  },
  {
    name: "logs",
    label: "Logs",
    description: "Device log lines forwarded by uplink.",
    cadenceSec: 120,
    deviceClasses: FIELD_DEVICES,
    fields: [
      { key: "level", label: "Level", kind: "enum", values: ["info", "warn", "error"], description: "Log severity." },
      { key: "code", label: "Code", kind: "text", description: "Log code." },
      { key: "message", label: "Message", kind: "text", description: "Log message." },
    ],
  },

  /* ---------------------------------- trucks (assumed tenant, see research §6) */
  {
    name: "j1939_engine",
    label: "Engine (J1939)",
    description: "Diesel engine signals decoded with a J1939 DBC parser, every 10 s.",
    cadenceSec: 10,
    deviceClasses: ["truck_diesel"],
    fields: [
      { key: "engine_rpm", label: "Engine speed", kind: "numeric", unit: "rpm", min: 600, max: 2100, base: 1350, description: "Crankshaft speed. About 600 rpm at idle." },
      {
        key: "coolant_temp_c",
        label: "Coolant temperature",
        kind: "numeric",
        unit: "°C",
        min: 70,
        max: 112,
        base: 88,
        shape: "steady",
        warnAbove: 100,
        critAbove: 105,
        description: "Engine coolant temperature. Warning at 100 °C, critical at 105 °C.",
      },
      { key: "fuel_level_pct", label: "Fuel level", kind: "numeric", unit: "%", min: 4, max: 100, base: 60, shape: "sawtooth", description: "Tank level. It drains on the road and jumps back up at a refuel." },
      { key: "engine_load_pct", label: "Engine load", kind: "numeric", unit: "%", min: 0, max: 100, base: 48, description: "Load as a share of peak torque at the current speed." },
    ],
  },
  {
    name: "ev_powertrain",
    label: "EV powertrain",
    description: "Electric truck traction pack and motor signals, every 10 s.",
    cadenceSec: 10,
    deviceClasses: ["truck_ev"],
    fields: [
      { key: "pack_soc_pct", label: "Traction pack SOC", kind: "numeric", unit: "%", min: 8, max: 100, base: 60, shape: "sawtooth", description: "Traction battery charge. It drains on the road and refills at a depot charge." },
      { key: "pack_voltage_v", label: "Traction pack voltage", kind: "numeric", unit: "V", min: 560, max: 760, base: 680, description: "High-voltage pack voltage." },
      {
        key: "pack_temp_max_c",
        label: "Max pack temperature",
        kind: "numeric",
        unit: "°C",
        min: 15,
        max: 58,
        base: 33,
        warnAbove: 45,
        critAbove: 52,
        description: "Hottest module in the traction pack.",
      },
      { key: "motor_temp_c", label: "Traction motor temperature", kind: "numeric", unit: "°C", min: 30, max: 140, base: 78, warnAbove: 120, description: "Traction motor winding temperature." },
    ],
  },
  {
    name: "tpms",
    label: "Tyre pressure (TPMS)",
    description: "Tyre pressure monitoring, lowest and hottest tyre, every 30 s.",
    cadenceSec: 30,
    deviceClasses: TRUCKS,
    fields: [
      { key: "tyre_pressure_min_kpa", label: "Lowest tyre pressure", kind: "numeric", unit: "kPa", min: 600, max: 860, base: 775, shape: "steady", description: "Lowest pressure across all tyres. Truck tyres run at about 760–830 kPa cold." },
      { key: "tyre_temp_max_c", label: "Hottest tyre", kind: "numeric", unit: "°C", min: 20, max: 95, base: 48, warnAbove: 80, description: "Hottest tyre. Heat often means under-inflation or a dragging brake." },
    ],
  },
  {
    name: "payload",
    label: "Payload",
    description: "Load measured by axle sensors, every 60 s.",
    cadenceSec: 60,
    deviceClasses: TRUCKS,
    fields: [
      { key: "payload_kg", label: "Payload", kind: "numeric", unit: "kg", min: 0, max: 25000, base: 14000, shape: "step", description: "Cargo weight. It changes only at loading and unloading." },
    ],
  },
  {
    name: "reefer",
    label: "Reefer",
    description: "Refrigerated cargo body, sent only by trucks fitted with one, every 60 s.",
    cadenceSec: 60,
    deviceClasses: TRUCKS,
    reeferOnly: true,
    fields: [
      {
        key: "cargo_temp_c",
        label: "Reefer cargo temperature",
        kind: "numeric",
        unit: "°C",
        min: -25,
        max: 8,
        base: -18,
        shape: "steady",
        warnAbove: -15,
        critAbove: -10,
        description: "Return-air temperature in the frozen cargo body. The set point is −18 °C.",
      },
      { key: "door_open", label: "Reefer door", kind: "enum", values: ["closed", "open"], description: "Whether the cargo door is open." },
    ],
  },
  {
    name: "haul_trip",
    label: "Trip and driving",
    description: "Speed, idling and harsh-driving events, every 30 s.",
    cadenceSec: 30,
    deviceClasses: TRUCKS,
    fields: [
      { key: "speed_kmph", label: "Speed", kind: "numeric", unit: "km/h", min: 0, max: 90, base: 58, description: "Wheel-based road speed. Trucks are governed at 80–90 km/h." },
      { key: "idle_min", label: "Idle time (last hour)", kind: "numeric", unit: "min", min: 0, max: 60, base: 9, description: "Minutes stationary with the engine or drive on in the last hour." },
      { key: "harsh_brake_count", label: "Harsh braking", kind: "numeric", unit: "events", min: 0, max: 6, base: 0, shape: "bursty", integer: true, description: "Decelerations harder than 0.4 g in the last window." },
      { key: "harsh_accel_count", label: "Harsh acceleration", kind: "numeric", unit: "events", min: 0, max: 6, base: 0, shape: "bursty", integer: true, description: "Accelerations harder than 0.3 g in the last window." },
    ],
  },
  {
    name: "can_faults",
    label: "CAN faults (DTC)",
    description: "Active diagnostic trouble codes read from the CAN bus, every 60 s.",
    cadenceSec: 60,
    deviceClasses: TRUCKS,
    fields: [
      { key: "active_dtc_count", label: "Active fault codes", kind: "numeric", unit: "DTCs", min: 0, max: 8, base: 0, shape: "bursty", integer: true, description: "Active DTCs (J1939 SPN/FMI pairs) on the bus." },
      { key: "mil", label: "Check-engine lamp", kind: "enum", values: ["off", "on"], description: "Malfunction indicator lamp state." },
    ],
  },

  /* ---------------------------------------------------- battery storage */
  {
    name: "bess",
    label: "Battery storage rack",
    description: "Stationary battery rack signals from the site controller, every 30 s.",
    cadenceSec: 30,
    deviceClasses: ["bess"],
    fields: [
      { key: "rack_voltage_v", label: "Rack voltage", kind: "numeric", unit: "V", min: 680, max: 820, base: 760, description: "DC bus voltage of the rack." },
      { key: "power_kw", label: "Rack power", kind: "numeric", unit: "kW", min: -250, max: 250, base: 0, description: "Positive while discharging to the grid, negative while charging." },
      { key: "soc_pct", label: "State of charge", kind: "numeric", unit: "%", min: 10, max: 95, base: 55, description: "Rack charge level." },
      {
        key: "cell_temp_max_c",
        label: "Max cell temperature",
        kind: "numeric",
        unit: "°C",
        min: 18,
        max: 60,
        base: 31,
        warnAbove: 45,
        critAbove: 52,
        description: "Hottest cell in the rack. Warning at 45 °C, critical at 52 °C.",
      },
      { key: "cycle_count", label: "Cycle count", kind: "numeric", unit: "cycles", min: 0, max: 4000, base: 900, shape: "monotonic", integer: true, description: "Full equivalent charge–discharge cycles to date." },
    ],
  },

  /* -------------------------------------- Bytebeam platform (internal project) */
  {
    name: "platform_ingest",
    label: "Ingest",
    description: "Per-stream ingest workers: messages accepted from MQTT and written to stream tables.",
    cadenceSec: 15,
    deviceClasses: ["ingest_worker"],
    fields: [
      { key: "messages_per_sec", label: "Ingest rate", kind: "numeric", unit: "msg/s", min: 0, max: 20000, source: "platform", description: "Messages per second this worker is accepting for its stream." },
      { key: "e2e_latency_ms", label: "Device → console latency (p95)", kind: "numeric", unit: "ms", min: 80, max: 6000, source: "platform", warnAbove: 1500, critAbove: 3000, description: "Time from the device timestamp to the row being queryable." },
      { key: "error_rate_pct", label: "Rejected messages", kind: "numeric", unit: "%", min: 0, max: 5, source: "platform", warnAbove: 1, critAbove: 2.5, description: "Share of messages rejected for a schema mismatch or bad sequence." },
    ],
  },
  {
    name: "mqtt_broker",
    label: "MQTT broker",
    description: "Broker nodes that terminate device MQTT connections.",
    cadenceSec: 15,
    deviceClasses: ["mqtt_broker"],
    fields: [
      { key: "connections", label: "MQTT connections", kind: "numeric", unit: "connections", min: 0, max: 1000, source: "platform", integer: true, description: "Devices connected to this broker node right now." },
      { key: "disconnects_per_min", label: "Disconnects", kind: "numeric", unit: "/min", min: 0, max: 400, source: "platform", description: "Client disconnects per minute. Spikes mark a regional or carrier outage." },
    ],
  },
  {
    name: "action_dispatch",
    label: "Action dispatch",
    description: "Dispatchers that publish actions to devices and track their action_status.",
    cadenceSec: 15,
    deviceClasses: ["action_dispatcher"],
    fields: [
      { key: "latency_ms", label: "Action dispatch latency", kind: "numeric", unit: "ms", min: 50, max: 6000, source: "platform", warnAbove: 1000, critAbove: 2500, description: "Time from triggering an action to the device acknowledging it." },
      { key: "success_pct", label: "Action dispatch success", kind: "numeric", unit: "%", min: 80, max: 100, source: "platform", description: "Share of dispatched actions the device acknowledged before timing out." },
      { key: "actions_in_flight", label: "Actions in flight", kind: "numeric", unit: "actions", min: 0, max: 2000, source: "platform", integer: true, description: "update_firmware actions dispatched and still Running." },
    ],
  },
] as const;

const STREAM_INDEX = new Map(STREAMS.map((s) => [s.name, s]));

export function getStream(name: string): StreamSpec | undefined {
  return STREAM_INDEX.get(name);
}

export function getField(streamName: string, fieldKey: string): FieldSpec | undefined {
  return getStream(streamName)?.fields.find((f) => f.key === fieldKey);
}

/** Flat "stream.field" list — what the AI layer is given as its vocabulary. */
export function fieldPaths(): string[] {
  return STREAMS.flatMap((s) => s.fields.map((f) => `${s.name}.${f.key}`));
}

/** The MQTT topic uplink publishes this stream on (research §2.2). */
export function mqttTopic(streamName: string): string {
  return `/tenants/{tenant_id}/devices/{device_id}/events/${streamName}/jsonarray`;
}

/**
 * Does a device of this class (and reefer fit) send this stream and field?
 * The answer decides between "never reported" and an ordinary empty.
 */
export function sends(
  device: { deviceClass: DeviceClass; reefer?: boolean },
  stream: StreamSpec,
  field?: FieldSpec,
): boolean {
  if (!stream.deviceClasses.includes(device.deviceClass)) return false;
  if (stream.reeferOnly && !device.reefer) return false;
  if (field?.deviceClasses && !field.deviceClasses.includes(device.deviceClass)) return false;
  return true;
}

/** "Max cell temperature · °C" — the one way a field is named in legends and tooltips. */
export function fieldDisplayName(field: FieldSpec): string {
  return field.unit ? `${field.label} · ${field.unit}` : field.label;
}
