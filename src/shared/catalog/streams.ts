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
    description: "Bytebeam's default stream (the device shadow): each device's latest reported state, every 60 s.",
    cadenceSec: 60,
    deviceClasses: ALL_DEVICES,
    fields: [
      {
        key: "status",
        label: "Status",
        kind: "enum",
        values: ["active", "idle", "charging", "parked", "fault"],
        description: "What the device says it is doing: active, idle, charging, parked or in fault.",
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
        description: "Mobile signal strength. Below about −105 dBm the device saves data to send later.",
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
        description: "Battery level, as shown in the device list.",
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
        description: "1 while the device is checking in. Devices that stopped checking in are left out, not shown as 0.",
      },
    ],
  },
  {
    name: "action_status",
    label: "Firmware update status",
    description: "Progress each device reports for the project's current update_firmware action, every 60 s.",
    cadenceSec: 60,
    deviceClasses: FIELD_DEVICES,
    fields: [
      {
        key: "state",
        label: "Firmware update state",
        kind: "enum",
        values: ["Scheduled", "Running", "Completed", "Failed"],
        source: "ota",
        description: "Where the device's software update is. Scheduled means it is queued but not sent yet.",
      },
      {
        key: "progress_pct",
        label: "Firmware update progress",
        kind: "numeric",
        unit: "%",
        min: 0,
        max: 100,
        source: "ota",
        shape: "monotonic",
        description: "How far the update has downloaded and installed, from 0 to 100.",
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
        description: "1 once the update has finished. Add these up to count finished devices.",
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
        description: "1 once the update has failed. Add these up to count failures.",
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
        description: "1 once a failed device has gone back to its previous software.",
      },
      {
        key: "duration_s",
        label: "Firmware update time",
        kind: "numeric",
        unit: "s",
        min: 0,
        max: 20000,
        source: "ota",
        description: "Time since the update was sent. It stops counting once the update finishes or fails.",
      },
    ],
  },
  {
    name: "uplink_system_stats",
    label: "uplink system stats",
    description: "Resource use of uplink, Bytebeam's on-device agent, every 30 s.",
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
        description: "Memory the data-sending software uses on the device.",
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
        description: "Processor use of the data-sending software. It jumps while catching up on saved data.",
      },
      {
        key: "persisted_packets",
        label: "Readings waiting to send",
        kind: "numeric",
        unit: "packets",
        min: 0,
        max: 5000,
        base: 0,
        shape: "bursty",
        integer: true,
        description: "Readings the device is holding while offline. They are sent once it reconnects.",
      },
    ],
  },
  {
    name: "alerts",
    label: "Alerts",
    description: "Signal Based Alerts: one 0/1 value per device and rule, every 60 s. Summed across devices.",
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
        description: "1 while the battery or engine is hotter than its warning level.",
      },
      {
        key: "low_soc",
        label: "Low battery alert",
        kind: "numeric",
        unit: "devices",
        min: 0,
        max: 1,
        integer: true,
        source: "alert",
        deviceClasses: BATTERIES,
        description: "1 while the battery is below 20%.",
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
        description: "1 while a diesel truck's fuel tank is below 15%.",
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
        description: "1 while a vehicle is outside the area it is assigned to.",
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
        description: "1 while the vehicle reports an active fault.",
      },
    ],
  },
  {
    name: "connectivity",
    label: "Connectivity (Device Pulse)",
    description: "Device Pulse: devices bucketed by last heartbeat. Online ≤3 min, stale ≤10 min, offline beyond.",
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
        description: "Devices that checked in within the last 3 minutes.",
      },
      {
        key: "devices_stale",
        label: "Devices stale",
        kind: "numeric",
        unit: "devices",
        source: "connectivity",
        integer: true,
        description: "Devices last heard from 3–10 minutes ago, usually because of poor coverage.",
      },
      {
        key: "devices_offline",
        label: "Devices offline",
        kind: "numeric",
        unit: "devices",
        source: "connectivity",
        integer: true,
        description: "Devices not heard from for over 10 minutes. This triggers a No Signal alert.",
      },
    ],
  },

  /* ------------------------------------------------- two-wheeler EVs */
  {
    name: "battery",
    label: "Battery",
    description: "Battery management system (BMS) signals, decoded from the vehicle's CAN bus, every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "pack_voltage_v", label: "Pack voltage", kind: "numeric", unit: "V", min: 44, max: 59, base: 52, description: "Battery voltage. A full pack reads about 58 V and an empty one about 44 V." },
      { key: "pack_current_a", label: "Pack current", kind: "numeric", unit: "A", min: -40, max: 90, base: 18, description: "Current flowing out of the battery. Negative while charging or braking." },
      { key: "soc_pct", label: "State of charge", kind: "numeric", unit: "%", min: 0, max: 100, base: 62, shape: "sawtooth", description: "How much charge the battery has left. It drops during a shift and jumps back up after a charge or battery swap." },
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
        description: "Temperature of the hottest part of the battery. Warning at 55 °C, critical at 62 °C.",
      },
      { key: "cell_temp_min_c", label: "Min cell temperature", kind: "numeric", unit: "°C", min: 15, max: 60, base: 36, description: "Temperature of the coolest part of the battery." },
      { key: "soh_pct", label: "State of health", kind: "numeric", unit: "%", min: 70, max: 100, base: 96, description: "Battery health: how much it can hold compared with a new one." },
      { key: "cell_voltage_min_v", label: "Min cell voltage", kind: "numeric", unit: "V", min: 2.9, max: 3.65, base: 3.28, shape: "steady", description: "Voltage of the weakest cell in the battery." },
      { key: "cell_voltage_max_v", label: "Max cell voltage", kind: "numeric", unit: "V", min: 2.95, max: 3.65, base: 3.31, shape: "steady", description: "Voltage of the strongest cell in the battery." },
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
        description: "Gap between the strongest and weakest cells. A growing gap is an early sign of a failing cell.",
      },
    ],
  },
  {
    name: "motor",
    label: "Motor controller",
    description: "Motor controller (MCU) signals, decoded from the vehicle's CAN bus, every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "rpm", label: "Motor RPM", kind: "numeric", unit: "rpm", min: 0, max: 6500, base: 2400, description: "How fast the motor is spinning." },
      { key: "torque_nm", label: "Torque", kind: "numeric", unit: "Nm", min: 0, max: 120, base: 42, description: "Pulling force the motor is asked for." },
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
        description: "Motor temperature. Above 105 °C the scooter cuts power to protect it.",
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
        description: "Temperature of the electronics that drive the motor.",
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
        description: "Motor faults reported since the last reading.",
      },
    ],
  },
  {
    name: "vehicle",
    label: "Vehicle",
    description: "Ride signals from the vehicle control unit (VCU), every 10 s.",
    cadenceSec: 10,
    deviceClasses: TWO_W,
    fields: [
      { key: "speed_kmph", label: "Speed", kind: "numeric", unit: "km/h", min: 0, max: 95, base: 28, description: "Road speed." },
      { key: "trip_distance_km", label: "Trip distance", kind: "numeric", unit: "km", min: 0, max: 180, base: 22, description: "Distance on the current trip." },
      { key: "regen_power_w", label: "Regen power", kind: "numeric", unit: "W", min: 0, max: 2800, base: 420, description: "Power fed back into the battery while braking." },
      { key: "mode", label: "Mode", kind: "enum", values: ["ride", "charge", "idle", "fault"], description: "Drive mode the vehicle reports." },
    ],
  },
  {
    name: "trips",
    label: "Trips",
    description: "One summary per ride session, every 5 min.",
    cadenceSec: 300,
    deviceClasses: TWO_W,
    fields: [
      { key: "distance_km", label: "Trip distance", kind: "numeric", unit: "km", min: 1, max: 60, base: 9, shape: "bursty", description: "Distance covered in the trip." },
      { key: "duration_min", label: "Trip duration", kind: "numeric", unit: "min", min: 4, max: 120, base: 26, description: "How long the ride lasted, from switch-on to switch-off." },
      { key: "energy_wh_per_km", label: "Energy per km", kind: "numeric", unit: "Wh/km", min: 22, max: 48, base: 31, shape: "steady", description: "Energy used per kilometre. Lower is better." },
    ],
  },
  {
    name: "charging",
    label: "Charging",
    description: "One summary per charging session, every 5 min.",
    cadenceSec: 300,
    deviceClasses: TWO_W,
    fields: [
      { key: "energy_kwh", label: "Energy delivered", kind: "numeric", unit: "kWh", min: 0, max: 7, base: 2.4, description: "Energy put into the battery during the charge." },
      { key: "duration_s", label: "Session duration", kind: "numeric", unit: "s", min: 0, max: 9000, base: 2700, description: "Length of the charging session." },
      { key: "charger_type", label: "Charger type", kind: "enum", values: ["ac_slow", "ac_fast", "swap"], description: "Charger the session used." },
    ],
  },
  {
    name: "gps",
    label: "GPS",
    description: "GNSS fix from the telematics unit, every 30 s. Coordinates are WGS-84.",
    cadenceSec: 30,
    deviceClasses: VEHICLES,
    fields: [
      { key: "lat", label: "Latitude", kind: "numeric", unit: "°", min: 6, max: 38, base: 12.93, description: "Latitude of the vehicle's position." },
      { key: "lon", label: "Longitude", kind: "numeric", unit: "°", min: 68, max: 98, base: 77.68, description: "Longitude of the vehicle's position." },
      { key: "hdop", label: "GPS accuracy", kind: "numeric", min: 0.6, max: 5, base: 1.2, description: "How accurate the GPS position is. Lower is better; under 2 is good." },
    ],
  },
  {
    name: "logs",
    label: "Logs",
    description: "Device log lines forwarded by uplink, Bytebeam's on-device agent.",
    cadenceSec: 120,
    deviceClasses: FIELD_DEVICES,
    fields: [
      { key: "level", label: "Level", kind: "enum", values: ["info", "warn", "error"], description: "How serious the log entry is." },
      { key: "code", label: "Code", kind: "text", description: "Short code that identifies the log entry." },
      { key: "message", label: "Message", kind: "text", description: "The log entry's text." },
    ],
  },

  /* ---------------------------------- trucks (assumed tenant, see research §6) */
  {
    name: "j1939_engine",
    label: "Engine",
    description: "Diesel engine signals, decoded from the J1939 CAN bus with a DBC parser, every 10 s.",
    cadenceSec: 10,
    deviceClasses: ["truck_diesel"],
    fields: [
      { key: "engine_rpm", label: "Engine speed", kind: "numeric", unit: "rpm", min: 600, max: 2100, base: 1350, description: "Engine speed. About 600 rpm when idling." },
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
        description: "Engine temperature. Warning at 100 °C, critical at 105 °C.",
      },
      { key: "fuel_level_pct", label: "Fuel level", kind: "numeric", unit: "%", min: 4, max: 100, base: 60, shape: "sawtooth", description: "Tank level. It drains on the road and jumps back up at a refuel." },
      { key: "engine_load_pct", label: "Engine load", kind: "numeric", unit: "%", min: 0, max: 100, base: 48, description: "How hard the engine is working, as a share of its maximum." },
    ],
  },
  {
    name: "ev_powertrain",
    label: "EV powertrain",
    description: "Electric truck traction pack and motor signals, decoded from CAN, every 10 s.",
    cadenceSec: 10,
    deviceClasses: ["truck_ev"],
    fields: [
      { key: "pack_soc_pct", label: "Truck battery charge", kind: "numeric", unit: "%", min: 8, max: 100, base: 60, shape: "sawtooth", description: "How much charge the truck's battery has left. It drops on the road and refills at the depot." },
      { key: "pack_voltage_v", label: "Truck battery voltage", kind: "numeric", unit: "V", min: 560, max: 760, base: 680, description: "Voltage of the truck's main battery." },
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
        description: "Temperature of the hottest part of the truck's main battery.",
      },
      { key: "motor_temp_c", label: "Traction motor temperature", kind: "numeric", unit: "°C", min: 30, max: 140, base: 78, warnAbove: 120, description: "Temperature of the truck's drive motor." },
    ],
  },
  {
    name: "tpms",
    label: "Tyre pressure",
    description: "Tyre pressure monitoring system (TPMS): lowest and hottest tyre, every 30 s.",
    cadenceSec: 30,
    deviceClasses: TRUCKS,
    fields: [
      { key: "tyre_pressure_min_kpa", label: "Lowest tyre pressure", kind: "numeric", unit: "kPa", min: 600, max: 860, base: 775, shape: "steady", description: "Pressure of the softest tyre. Truck tyres normally run at about 760–830 kPa when cold." },
      { key: "tyre_temp_max_c", label: "Hottest tyre", kind: "numeric", unit: "°C", min: 20, max: 95, base: 48, warnAbove: 80, description: "Temperature of the hottest tyre. A hot tyre is often under-inflated or has a sticking brake." },
    ],
  },
  {
    name: "payload",
    label: "Payload",
    description: "Axle load sensors, every 60 s.",
    cadenceSec: 60,
    deviceClasses: TRUCKS,
    fields: [
      { key: "payload_kg", label: "Payload", kind: "numeric", unit: "kg", min: 0, max: 25000, base: 14000, shape: "step", description: "Cargo weight. It changes only at loading and unloading." },
    ],
  },
  {
    name: "reefer",
    label: "Reefer",
    description: "Refrigeration unit (reefer) controller, sent only by trucks fitted with one, every 60 s.",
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
        description: "Temperature inside the refrigerated cargo area. It should stay near −18 °C.",
      },
      { key: "door_open", label: "Reefer door", kind: "enum", values: ["closed", "open"], description: "Whether the cargo door is open." },
    ],
  },
  {
    name: "haul_trip",
    label: "Trip and driving",
    description: "Telematics trip signals: speed, idling and harsh-driving counts, every 30 s.",
    cadenceSec: 30,
    deviceClasses: TRUCKS,
    fields: [
      { key: "speed_kmph", label: "Speed", kind: "numeric", unit: "km/h", min: 0, max: 90, base: 58, description: "Road speed. Trucks are limited to 80–90 km/h." },
      { key: "idle_min", label: "Idle time (last hour)", kind: "numeric", unit: "min", min: 0, max: 60, base: 9, description: "Minutes in the last hour spent standing still with the engine running." },
      { key: "harsh_brake_count", label: "Harsh braking", kind: "numeric", unit: "events", min: 0, max: 6, base: 0, shape: "bursty", integer: true, description: "Number of hard braking events since the last reading." },
      { key: "harsh_accel_count", label: "Harsh acceleration", kind: "numeric", unit: "events", min: 0, max: 6, base: 0, shape: "bursty", integer: true, description: "Number of sudden accelerations since the last reading." },
    ],
  },
  {
    name: "can_faults",
    label: "Fault codes",
    description: "Active diagnostic trouble codes (DTCs, J1939 SPN/FMI pairs) read from the CAN bus, every 60 s.",
    cadenceSec: 60,
    deviceClasses: TRUCKS,
    fields: [
      { key: "active_dtc_count", label: "Active fault codes", kind: "numeric", unit: "DTCs", min: 0, max: 8, base: 0, shape: "bursty", integer: true, description: "Number of fault codes the truck is currently reporting." },
      { key: "mil", label: "Check-engine lamp", kind: "enum", values: ["off", "on"], description: "Whether the check-engine light is on." },
    ],
  },

  /* ---------------------------------------------------- battery storage */
  {
    name: "bess",
    label: "Battery storage rack",
    description: "Battery energy storage (BESS) rack signals from the site controller, every 30 s.",
    cadenceSec: 30,
    deviceClasses: ["bess"],
    fields: [
      { key: "rack_voltage_v", label: "Rack voltage", kind: "numeric", unit: "V", min: 680, max: 820, base: 760, description: "Voltage of the battery rack." },
      { key: "power_kw", label: "Rack power", kind: "numeric", unit: "kW", min: -250, max: 250, base: 0, description: "Power flowing to the grid. Negative while the rack is charging." },
      { key: "soc_pct", label: "State of charge", kind: "numeric", unit: "%", min: 10, max: 95, base: 55, description: "How much charge the battery rack has left." },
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
        description: "Temperature of the hottest part of the rack. Warning at 45 °C, critical at 52 °C.",
      },
      { key: "cycle_count", label: "Cycle count", kind: "numeric", unit: "cycles", min: 0, max: 4000, base: 900, shape: "monotonic", integer: true, description: "How many full charge-and-empty cycles the rack has done." },
    ],
  },

  /* -------------------------------------- Bytebeam platform (internal project) */
  {
    name: "platform_ingest",
    label: "Ingest",
    description: "Bytebeam ingest workers: messages accepted from MQTT and written to stream tables, every 10 s.",
    cadenceSec: 15,
    deviceClasses: ["ingest_worker"],
    fields: [
      { key: "messages_per_sec", label: "Ingest rate", kind: "numeric", unit: "msg/s", min: 0, max: 20000, source: "platform", description: "How many readings per second this server is taking in." },
      { key: "e2e_latency_ms", label: "Device to console delay (95th percentile)", kind: "numeric", unit: "ms", min: 80, max: 6000, source: "platform", warnAbove: 1500, critAbove: 3000, description: "Delay between a device taking a reading and it showing up here." },
      { key: "error_rate_pct", label: "Rejected messages", kind: "numeric", unit: "%", min: 0, max: 5, source: "platform", warnAbove: 1, critAbove: 2.5, description: "Share of readings rejected because they were malformed or out of order." },
    ],
  },
  {
    name: "mqtt_broker",
    label: "MQTT broker",
    description: "MQTT broker nodes that hold device connections, every 10 s.",
    cadenceSec: 15,
    deviceClasses: ["mqtt_broker"],
    fields: [
      { key: "connections", label: "MQTT connections", kind: "numeric", unit: "connections", min: 0, max: 1000, source: "platform", integer: true, description: "Devices connected to this server right now." },
      { key: "disconnects_per_min", label: "Disconnects", kind: "numeric", unit: "/min", min: 0, max: 400, source: "platform", description: "Devices dropping off per minute. A spike usually means a regional network outage." },
    ],
  },
  {
    name: "action_dispatch",
    label: "Action dispatch",
    description: "Action dispatchers that publish actions to devices and track their action_status, every 10 s.",
    cadenceSec: 15,
    deviceClasses: ["action_dispatcher"],
    fields: [
      { key: "latency_ms", label: "Action delivery time", kind: "numeric", unit: "ms", min: 50, max: 6000, source: "platform", warnAbove: 1000, critAbove: 2500, description: "Delay between sending a command and the device confirming it." },
      { key: "success_pct", label: "Action delivery success", kind: "numeric", unit: "%", min: 80, max: 100, source: "platform", description: "Share of commands devices confirmed in time." },
      { key: "actions_in_flight", label: "Actions in flight", kind: "numeric", unit: "actions", min: 0, max: 2000, source: "platform", integer: true, description: "Software updates sent and still in progress." },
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
