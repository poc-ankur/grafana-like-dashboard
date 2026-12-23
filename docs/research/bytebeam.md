# Bytebeam — domain research for BytePrism mock data

Researched 2026-12-20 from live public sources. Purpose: make BytePrism's
deterministic mock data read as native to Bytebeam, so a Bytebeam engineer or a
customer's ops team recognises their own world.

**Legend.** Every item is tagged:

- **[confirmed]** — stated in the cited source.
- **[self-reported]** — a vendor or customer marketing claim; not independently verified.
- **[inferred]** — our reasoning from confirmed facts; not stated by Bytebeam.
- **[assumption]** — a deliberate modelling choice for the demo with no public source behind it.

Quotes are short and verbatim. Where a page failed to load, it is noted.

---

## 1. What Bytebeam sells, and to whom

| Fact | Tag | Source |
| --- | --- | --- |
| An IoT device platform: "your all-in-one platform to connected devices." | confirmed | https://bytebeam.io/ |
| Product areas in the site nav: device management, remote debugging, data visualization, OTA updates, alerts, DBC parsers. | confirmed | https://bytebeam.io/ |
| Auto & mobility: "Powering software defined vehicles"; fleet management, driver tracking, remote vehicle diagnostics, secure OTA. | confirmed | https://bytebeam.io/connected-vehicle |
| Batteries: "Powering high performing and reliable batteries"; battery health, battery inventory, "1 Click commands & upgrades", anomaly alerts. Named: Bullwork, Exponent, Exide, Lohum. | confirmed | https://bytebeam.io/connected-battery |
| Appliances: Upliance case study, "a smart cooking appliance". | confirmed | https://bytebeam.io/ |
| Industrial / generic hardware: only the generic heading "Industry and Hardware Agnostic". | confirmed (generic) | https://bytebeam.io/device-management |
| Target users: "OEMs and fleet owners". | confirmed | https://bytebeam.io/device-management |
| SDKs: Linux, Android, ESP32, custom integrations. | confirmed | https://bytebeam.io/ |
| Customer logos (no product detail on page): Exponent, Lectrix, Zypp Electric, Simple, Royal Enfield, Tork Motors, Bosch, Numeros, Lohum and others. | confirmed (logos only) | https://bytebeam.io/, https://bytebeam.io/connected-vehicle |
| `https://bytebeam.io/mobility` returns 404; mobility content lives at `/connected-vehicle` ("Auto and Mobility"). | confirmed | fetch result |

Ocean tech, wearables and logistics containers are **not named** on any of the
product pages read. Press coverage names them (§8.2), but no named customer.

## 2. Platform vocabulary

### 2.1 Projects, tenants, devices

| Term | Meaning | Tag | Source |
| --- | --- | --- | --- |
| **Project** | "a logical grouping of everything related to one kind of device." | confirmed | https://bytebeam.io/docs/getting-started/projects.md |
| **Tenant** | The API calls a project a tenant: header `x-bytebeam-tenant` is "Tenant(Project) name". | confirmed | https://bytebeam.io/docs/api-reference/returns-list-of-tenants.md |
| **Device metadata** | "Metadata are tags you would want to associate with your devices", e.g. serial number; console shows model, serial number, current firmware version. | confirmed | https://bytebeam.io/docs/getting-started/device-metadata.md, https://bytebeam.io/device-management |
| **Filters** | Device Management filters by metadata key (e.g. `City`) or by a `device_shadow` column (e.g. `Mode`). | confirmed | https://bytebeam.io/docs/platform-guide/device-management/filters-in-device-management.md |
| **Cohort** | Not a Bytebeam docs term. The nearest confirmed terms are metadata filters and action **phases** (§2.4). Using "cohort" means a metadata tag. | inferred | — |
| **Fleet** | Used in marketing ("Fleet Dashboards", "fleet owners") and for fleet-level dashboards. | confirmed | https://bytebeam.io/connected-vehicle, Device Pulse doc |

### 2.2 Streams

| Fact | Tag | Source |
| --- | --- | --- |
| Streams are "how you push data to Bytebeam console", "a series of time-series data points". | confirmed | https://bytebeam.io/docs/getting-started/streams.md |
| Streams are also called **Data Tables**; columns have datatypes and **units** that can be edited. | confirmed | https://bytebeam.io/docs/platform-guide/streams-tables/introduction-to-streams.md |
| Every stream row carries `id` (device id), `timestamp` (ms) and `sequence` (auto-incrementing). | confirmed | streams.md; https://bytebeam.io/docs/device-side-integrations/linux/pushing-data-to-bytebeam.md |
| Example column type: `Float64`. | confirmed | Linux pushing-data doc |
| MQTT topic template: `/tenants/{tenant_id}/devices/{device_id}/events/{stream}/jsonarray` (optionally `/lz4`). | confirmed | https://raw.githubusercontent.com/bytebeamio/uplink/main/docs/configs/config.toml |
| Uplink payload example: `{"stream": "location", "sequence": …, "timestamp": …, "city": …}`. | confirmed | https://raw.githubusercontent.com/bytebeamio/uplink/main/docs/apps.md |

### 2.3 Device shadow

| Fact | Tag | Source |
| --- | --- | --- |
| "Device Shadow is a special stream that is created by default with every new project." | confirmed | https://bytebeam.io/docs/getting-started/device-shadow.md |
| Stream name `device_shadow`; default fields `Status`, `timestamp`, `sequence`; users add custom fields (examples: `device_name`, `arch`). | confirmed | https://bytebeam.io/docs/device-side-integrations/linux/customising-device-shadow.md |
| Uplink sample config: `[device_shadow] interval = 30` (comment says default 60 s). | confirmed | uplink config.toml |

### 2.4 Actions and OTA

| Fact | Tag | Source |
| --- | --- | --- |
| "Think of Actions as commands you can send to the device." Action types have name, payload, icon, optional timeout. | confirmed | https://bytebeam.io/docs/getting-started/actions.md, https://bytebeam.io/docs/platform-guide/action-types/creating-an-action-type.md |
| Named actions: `update_firmware`, `update_config`; uplink built-ins `tunshell`, `send_file`, `send_script`; config example `install_firmware`, `reboot`; UI example "Update CAN Config". | confirmed | Device-management intro; https://bytebeam.io/docs/device-side-integrations/linux/integrate-config-updates.md; uplink docs |
| Device reports progress on the `action_status` stream: `action_id`, `state`, `progress` (0–100), `errors`. | confirmed | uplink apps.md; integrate-config-updates doc |
| Device-side `state` values in uplink docs: "Running", "Progress", "Completed", "Failed". | confirmed (uplink apps.md; actions.md does not list them) | https://raw.githubusercontent.com/bytebeamio/uplink/main/docs/apps.md |
| Console-side status names seen in docs: "Scheduled", "Completed", "Failed". "Queued"/"Initiated" were **not** found. | confirmed (absence is limited to pages read) | https://bytebeam.io/docs/platform-guide/actions/action-details/device-level-timeouts.md, detail-page-of-actions.md |
| Action timeouts: default global timeout for new projects 30 days; scheduled actions "Never". Uplink example `update_firmware` timeout 610 s. | confirmed | device-level-timeouts.md; integrate-config-updates.md |
| Action detail graphs: "Status Distribution Graph", "Failure Distribution Graph", "Latency Histogram". Per-device Retry / Cancel / Complete; **Retry Phase** / **Cancel Phase**. | confirmed | detail-page-of-actions.md, live-actions-list.md |
| Firmware inventory: Actions → Inventory → Firmware Files → "Upload New Firmware"; "Firmware Bundle" with component versions. | confirmed | creating-a-new-firmware-version.md, creating-a-firmware-bundle-version.md |
| OTA marketing: "Conditional Updates", "Send A/B updates", "One step roll backs", audit trail. | self-reported | https://bytebeam.io/ |
| Uplink OTA download payload: `url`, `content-length`, `file-name`, `checksum`; uplink adds `download_path`. | confirmed | uplink docs/downloader.md |
| An OTA rollout is a phased `update_firmware` action; "rollout cohort" = an action phase targeting a metadata-filtered device set. | inferred | from Retry/Cancel Phase + filters |

### 2.5 Connectivity / "last seen"

| Fact | Tag | Source |
| --- | --- | --- |
| **Device Pulse** panel: "visualizing the last heartbeat of each device"; fleet dashboards only. Default buckets: <10 s, <1 min, <10 min, <1 h, <1 day, >1 day. Example stream `device_shadow`. | confirmed | https://bytebeam.io/docs/platform-guide/dashboards/panels/device-pulse.md |
| **Stream Status** panel: "activity status (active/inactive) of multiple data streams across all devices". | confirmed | https://bytebeam.io/docs/platform-guide/dashboards/panels/stream-status.md |
| A device's "online" state is not defined in the docs read; "last heartbeat" is the term. Online / stale / offline thresholds in BytePrism are therefore ours. | inferred | — |
| Uplink buffers to memory or disk during outages and replays afterwards ("persist to disk during network issues"). So a short dead zone produces **late** data, not missing data. | confirmed (behaviour), inferred (consequence) | https://github.com/bytebeamio/uplink |

### 2.6 Dashboards, panels, alerts

| Fact | Tag | Source |
| --- | --- | --- |
| Panel types: Line Chart, Last Value, Gauge Chart, State Timeline, LED, Aggregate Value, Locate Devices, Track Devices, Timeseries Table, Histogram, Logs, Static Text, Bar Chart, Alerts, Sessions, Iframe Panel, Stream Status, Device Pulse. | confirmed | https://bytebeam.io/docs/platform-guide/dashboards/panels/introduction-to-panels.md |
| Fleet dashboards vs device dashboards (Device Pulse is "only for fleet dashboards"). | confirmed | device-pulse.md |
| Alerts: **Signal Based Alerts** (threshold on stream data) and **No Signal Alerts** ("triggered when expected data stops arriving"). Activation / deactivation thresholds; an "alert session". Channels: Email, SMS, WhatsApp, Webhooks, Slack. Example: "battery level drops below 20%". | confirmed | https://bytebeam.io/docs/getting-started/alerts.md, no-signal-alerts.md, signal-based-alerts.md, activation-and-deactivation-thresholds-in-alerts.md |
| Sessions panel: aggregates per "Session Type" (sum, average, count). Trips and charging sessions fit this. | confirmed (panel), inferred (trip mapping) | sessions.md |

### 2.7 Uplink agent

| Fact | Tag | Source |
| --- | --- | --- |
| "a rust based utility for efficiently sending data and receiving commands from an IoT Backend"; MQTT 3.1.1; TLS; OTA download; Tunshell remote shell. | confirmed | https://github.com/bytebeamio/uplink |
| Apps talk to uplink over TCP (`tcpapps`, e.g. port 5050), newline-delimited JSON. | confirmed | uplink docs/apps.md; Linux pushing-data doc |
| Config defaults: `default_buf_size = 1024`; stream `flush_period` defaults to 60 s; `[mqtt] max_packet_size = 256000`, `max_inflight = 100`, `keep_alive = 30`; persistence `max_file_size` 100 MB, `max_file_count` 3. Sample `device_shadow` `flush_period = 5`, `action_status` `flush_period = 2`, priority 255. | confirmed | uplink docs/configs/config.toml |
| Built-in telemetry streams: `uplink_system_stats` (RAM), `uplink_processor_stats` (CPU); serializer and stream metrics; `[system_stats] update_period = 30`. Stream-metrics blacklist names `cancollector_metrics`, `candump_metrics`. | confirmed | uplink quickstart.md, config.toml |

## 3. Telemetry customers collect

| Signal family | Tag | Source |
| --- | --- | --- |
| "Configurable CAN data parsing"; DBC parsers decode CAN; DBC types "custom, obd, j1939". | confirmed | https://bytebeam.io/connected-vehicle; https://bytebeam.io/docs/platform-guide/dbc-parsers/introduction-to-dbc-parsers.md |
| Location: real-time tracking, geofencing, route planning. Geofence settings are pushed via the same action flow. | confirmed | connected-vehicle; triggering-ota-update.md |
| Battery: BMS parameters, SOC, SOH, degradation analysis, temperature, battery level, discharge-current limits. | confirmed | connected-vehicle; connected-battery |
| Driver behaviour: idling alerts, over-speeding, harsh acceleration / braking; fuel consumption and theft alerts. | confirmed | connected-vehicle |
| Subsystems named: EPS, electronic parking brake, **TPMS**, ABS, transmission control, airbag control, engine management. "Diagnose ADAS, BMS and 100+ controllers". | confirmed (named), self-reported (100+) | connected-vehicle |
| "200+ critical parameters"; "Track your device performance every minute." | self-reported | https://bytebeam.io/ |
| J1939 (heavy-vehicle CAN standard) DBC support implies truck/bus CAN is decodable. Typical J1939 signals: engine speed, coolant temp, fuel level, wheel-based speed, DTCs (SPN/FMI). | confirmed (J1939 support), inferred (usage) | DBC doc; J1939 is SAE public knowledge |

## 4. What the Bytebeam platform team watches

Bytebeam publishes no internal SRE metrics. What is confirmed is the shape of
the data the platform carries, from which the following are **inferred**:

- **Ingest** per stream (messages/s, rows/s), because every stream is an MQTT
  topic per device (§2.2). [inferred]
- **MQTT connections** per broker node; the org maintains `rumqtt` ("The MQTT
  ecosystem in rust") and `mqttwrk` (load-testing MQTT brokers). [confirmed repos,
  inferred metric] https://github.com/bytebeamio
- **Action dispatch latency and success**, because the console itself charts a
  "Latency Histogram" and "Status Distribution" per action. [confirmed panel,
  inferred metric]
- **OTA success rate per phase**, from `action_status` `Completed` / `Failed`. [inferred]
- **Device heartbeat freshness** (Device Pulse), **stream activity** (Stream
  Status). [confirmed panels]
- **Uplink health** on device: buffer / persistence depth, CPU, RAM. [confirmed streams]

## 5. Reporting intervals, fleet sizes, value ranges

| Item | Value | Tag | Source |
| --- | --- | --- | --- |
| Device shadow interval | 30–60 s | confirmed | uplink config.toml |
| Stream flush default | 60 s; action_status 2 s | confirmed | uplink config.toml |
| High-rate CAN | "1M data points per device per hour" (Exponent) ≈ 280 points/s per device | self-reported | https://bytebeam.io/ |
| Data reduction | "Numeros saves 80% on data transmission and cellular costs" | self-reported | https://bytebeam.io/ |
| Two-wheeler pack voltage | 48–72 V nominal class; 51.2 V LFP / 60–72 V NMC common in India | inferred (industry norm) | — |
| Truck 24 V system, tyre pressure 690–830 kPa (100–120 psi), coolant 80–95 °C, reefer −25 to +5 °C | | inferred (industry norm) | — |
| Fleet sizes per tenant | not published | — | — |

## 6. Trucks and heavy vehicles

**Finding: no public Bytebeam source read names trucks, e-buses, commercial or
logistics vehicles as a served segment or customer.** The product pages speak
only of generic "Fleet Management", "fleet owners" and "Fleet Dashboards".
J1939 DBC support (§3) shows the platform can decode heavy-vehicle CAN, but that
is a capability, not a customer.

→ In BytePrism, the truck fleet is a **labelled assumption**: Bytebeam is
horizontal, so a long-haul truck tenant is plausible. It is labelled as such in
the app and must never be presented as a Bytebeam customer.

Press and logo evidence (§8) does not change this:

- **EVage** (maker of the FR8 1-tonne electric delivery truck) appears in the
  `/connected-vehicle` logo strip. This is logo-level evidence only, with no case
  study, and it is a light commercial vehicle, not a heavy truck.
  https://www.bytebeam.io/connected-vehicle,
  https://www.autocarpro.in/news/evage-motors-showcases-1-tonne-electric-delivery-truck-116898
- **Zypp Electric** (logo) runs last-mile delivery on e-scooters: a logistics fleet, but two-wheelers.
- Fuel-theft and idling alerts on `/connected-vehicle` suggest ICE vehicles are in scope. [inferred]
- e-buses: no evidence found.

**Verdict.** Heavy and long-haul trucks are an **assumption**, not a confirmed
segment. Light commercial EVs have logo-level evidence only.

## 7. Non-vehicle device classes

- **Battery / energy storage** — confirmed (`/connected-battery`; Exponent, Lohum, Exide, Bullwork).
- **Smart appliance** — confirmed (Upliance).
- **Industrial sensors** — press names "industrial IoT"; the site only says "Industry and Hardware Agnostic"; no named customer.
- **Logistics containers** — press names "smart containers for logistics and warehousing firms" (2022); no named customer.
- **Wearables, ocean tech** — named in press only; no customer or product detail.

Strongest backing for a non-vehicle class: **battery / energy storage**, which has named customers and a product page.

## 8. Press, blog and case studies

**Sources that failed to load:** the blog (blog.bytebeam.io timed out on every
try; bytebeam.io/blog 404), the case-study pages (/case-study-2 Micelio and
/case-study-3 Exponent 404; site.bytebeam.io copy failed TLS), YourStory (403),
the Together Fund and Grayscale VC Medium posts (403). Facts below that come
only from search-result snippets are marked *(snippet)* and are lower confidence.

### 8.1 Company

| Fact | Tag | Source |
| --- | --- | --- |
| Founded 2019, Bengaluru, by ex-Ather Energy engineers (Gautam BT, Bharadwaaj Ramakrishnan, Ravi Teja K). | confirmed | https://atoms.accel.com/news/bytebeam-an-accel-atoms-cohort-company-raises-3-million-in-their-seed-round |
| $3M seed (2022): Together Fund, Accel, STRIVE, AdvantEdge VC and angels; earlier $250K Accel Atoms grant. | confirmed | Accel URL; https://www.thesaasnews.com/news/bytebeam-raises-3-million-in-seed-round/ |
| 2022 press: "has signed up 10 businesses" (repost of the press piece). | confirmed (dated, repost) | https://timesapplaud.blogspot.com/2022/07/bytebeam-develops-cloud-infrastructure.html |
| Total connected-device count: not published. | — | — |

### 8.2 Verticals named in press

| Fact | Tag | Source |
| --- | --- | --- |
| "electric vehicles, batteries, industrial IoT, ocean tech, and fintech"; funds for electric mobility, agritech, dronetech, smart appliances. | confirmed | TheSaaSNews |
| Focus on "battery, EV, and charging infrastructure". | confirmed | Accel |
| "electric vehicles, kitchen appliances, and wearables"; "smart containers for logistics and warehousing firms"; drones. | confirmed (repost) | timesapplaud |
| No named customer for ocean tech, wearables or containers. | confirmed (absence in sources read) | — |

### 8.3 Customers and case studies

| Fact | Tag | Source |
| --- | --- | --- |
| Named clients: Exponent Energy, Matter Motor Works, Micelio Motors. | confirmed | Accel |
| Micelio / Numeros testimonial: "saves 80% on data transmission and cellular costs"; works "over 2G networks"; multiple product lines and connectivity modules on one platform. | self-reported | https://bytebeam.io/ |
| Micelio "costs fell by a factor of six", "to market in three months". | self-reported *(snippet)* | case-study-2 snippet |
| Micelio and Numeros share a founder, so the testimonial was likely relabelled. | inferred | — |
| Exponent: "1M data points per device per hour" (homepage) vs "more than 300 data points every second" *(snippet)*; watches overcurrent, overheating, degrading cells. Figures disagree. | self-reported | https://bytebeam.io/ |
| Tork Motors: "vehicle data loss to <0.5%". | self-reported *(snippet)* | — |
| Upliance: development time cut 50%. | self-reported | https://bytebeam.io/ |

### 8.4 Telemetry examples from the DBC parser page

Example decoded signals shown: "Engine RPM" 2500 rpm, "Speed" 65 km/h,
"Fuel Level" 45 %, "GPS Location", "Battery Voltage" 13.2 V, "Brake Status"
Active; "pre-built OBD and J1939 parser types". [confirmed]
https://www.bytebeam.io/dbc-parsers

### 8.5 Blog

Post titles found (bodies unreadable): "The Role of IoT in Connected Vehicle
Technology", "Vehicle Software Updates and Diagnostics: The IoT Advantage",
"IoT in Automotive Industry", "Future of Vehicle Connectivity with IoT". The
snippets are generic marketing content with no signal tables. [confirmed titles]

## 9. Mapping to BytePrism

| Bytebeam term | BytePrism today | Decision |
| --- | --- | --- |
| Project / tenant | `Fleet` | Fleet becomes the project; label "Project" in UI copy where it names the tenant. |
| Stream | `StreamSpec` | Already the term; stream names follow snake_case like `device_shadow`, `action_status`. |
| Device shadow | `device_shadow` stream | Keep; add `status` enum per Bytebeam's default field. |
| Device metadata | `model`, `firmware`, `region` | Add `cohort` as a metadata tag (inferred term). |
| Action / `update_firmware` | — | New `action_status` stream (state, progress). |
| Device Pulse / last heartbeat | `silentForSec` health classes | Keep classes; reword copy as "last heartbeat". |
| No Signal Alert | stale badge | Stale devices excluded from aggregates; copy borrows "no signal". |
