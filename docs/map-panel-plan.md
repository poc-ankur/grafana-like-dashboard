# Map panel: implementation plan

**Status: built.** Date: 2026-12-24. See ADR 0005.

Decisions made during the build: the outline comes from DataMeet's Survey of
India based files (download approved by the user; J&K and Ladakh coverage is
tested), and the "National Freight" dashboard was added. History and trail
queries live in `useMapQueries.ts`, and playback state in `MapBody.tsx`.
In health colouring a silent device is a hollow ring rather than grey or red.

## 1. What we are building

A **Map** panel that shows vehicles on a map of India, coloured by any reading,
with time playback and a route trail for the vehicle you click. It replaces
Geo scatter, which draws bare dots with no map behind them.

### Decided with the user

| Topic | Decision |
| --- | --- |
| Time | Playback slider, plus route trails |
| Base map | India and state outlines bundled in the app. No tiles, no network, no library |
| Geo scatter | Replaced by Map. Saved panels are converted by a migration |
| Colour | Any stream and field using its warning and critical limits, or device health. Position always comes from GPS |
| Click | Highlights the device, draws its trail, offers "Open device". With one device in scope its trail is always on |
| Extras | Clustering, marker size by a second reading |
| Dummy data | One new fictional all-India truck project of about 300 trucks on 12 routes. Existing projects do not change |

### Compared with Grafana Geomap

| Grafana feature | Here |
| --- | --- |
| Markers: colour and size from a field, tooltip, legend | Yes |
| Route layer, coloured by a field | Yes, for the selected device |
| Fit to data, zoom buttons, arrow and +/- keys | Yes |
| Mouse wheel zoom | Ctrl + wheel, so scrolling the dashboard never gets stuck on a map |
| Clustering, time playback | Yes. The Geomap documentation we read lists neither |
| Heatmap, night/day, photos, GeoJSON layers, measuring, shared view | Not in this version |

**Also out of scope:** streets, satellite view, state shading, geofences, places outside India.

## 2. How it behaves

```
┌ Truck positions ─────────────────────── 6 not reporting ┐
│ Speed (km/h)                                            │
│  [+]            ·  ●                                    │
│  [-]       (24)    ●━━━━━●  selected trail              │
│  [fit]          ○ last seen 12m ago                     │
│                       (61)                              │
│  Find a device [..........]                             │
│  ▶  ├────────────●────────┤  14:20      [Back to live]  │
│  ● normal  ● warning  ● critical  ○ not reporting (6)   │
└─────────────────────────────────────────────────────────┘
```

- **Live is the default.** Markers show the latest position and update on the existing 5 s tick.
- **Play or scrub** freezes the window, loads its history once and steps through it. The label always shows the displayed time. "Back to live" returns.
- **Range** comes from the existing 15m to 7d picker. There is no separate map range.
- **Colour** uses the panel's thresholds. A field with no thresholds gets a single-colour scale from its minimum to its maximum.
- **Clusters** show a count and take the colour of their worst member. Clicking one zooms in.
- **Small panels** hide the search box first and then the legend text. The slider stays.
- **Panning** stops at the edges of India.

### Honest data rules

| Case | What is drawn |
| --- | --- |
| Device stopped reporting | Hollow grey marker at its last known position, with "last seen 12m ago". Never coloured by its old value |
| Gap during playback | The same hollow marker, judged against the time on the slider and not against now |
| Gap in a trail | The line breaks. Nothing is drawn across the gap |
| Between two playback steps | The marker jumps. No in-between position is invented |
| Has GPS but not the chosen reading (battery charge on a diesel truck) | Neutral marker, counted in the legend as "doesn't send this reading" |
| Project with no GPS (battery storage, platform) | Existing "never reported" empty state, worded for GPS |
| Loading, error, no devices, no data in range | Existing `PanelShell` states |

### Accessibility

The map can be focused; arrows pan and +/- zoom. "Find a device" gives keyboard
users the same selection as a click. The slider is a native range input whose
text is the time. Reduced motion turns off animated zoom; playback runs only
when asked. Status is never shown by colour alone (hollow means not reporting).

## 3. Technical design

### 3.1 `PanelSpec` v7

- `viz`: `geoScatter` becomes `map`. The number of panel types stays at 19.
- `query.stream` and `query.field` now mean **the reading that colours the marker**. The worker adds position itself.
- New optional `options.map`:

```ts
map: z.object({
  colorBy: z.enum(["health", "value"]).default("health"),
  size: z.object({ stream: z.string(), field: z.string() }).nullable().default(null),
  cluster: z.boolean().default(true),
}).nullish()
```

**Migration v6 to v7:** `geoScatter` becomes `map` with `colorBy: "health"`, so
converted panels keep today's colours. `extraFields` is cleared, and a `lat` or
`lon` field becomes `hdop` because a coordinate is not a useful colour. Title,
layouts and ids are kept. Zoom, playback time and selection are never saved.

### 3.2 Query layer

One new mode, `"track"`, in `shared/query/types.ts`. It returns, on a shared list
of times, each device's position, colour value, size value and reporting state.
Features still only call `useQuery`; `dependencies.ts` does not change.

| Request | When | Size |
| --- | --- | --- |
| Latest | Live, every tick | 1 step per device |
| Playback | Once, on play or scrub | At most 120 steps per device |
| Trail | A device is selected | 1 device, at most 600 points |

- Numbers travel as typed arrays. 1,200 devices x 120 steps x 4 numbers is about 2.3 MB.
- Playback is not re-run on the live tick, which would repeat that cost every 5 s.
- Colour and size may come from a different stream than GPS. Each is checked against the catalog, as `fields` is today.
- Over 7 days, 120 steps means one every 84 minutes. The UI states the step length.

### 3.3 Drawing

SVG, like the other non-uPlot charts, so theme tokens and role-based tests work.
Clustering is on by default and keeps the element count low.

| File | Purpose |
| --- | --- |
| `shared/geo/project.ts` | Web Mercator, fit to bounds, clamp to India (pure) |
| `shared/geo/cluster.ts` | Grid clustering by zoom level (pure) |
| `shared/geo/indiaOutline.json` | Simplified outlines, target under 200 KB, loaded only when a map is shown |
| `shared/charts/types/MapBody.tsx` | Replaces `GeoScatterBody.tsx` |
| `shared/charts/types/MapPlayback.tsx` | Slider, play, back to live |
| `features/dashboards/pages/useMapQueries.ts` | The latest, playback and trail queries, keeping `Panel.tsx` small |

**No library is needed.** The projection and grid clustering are small pure
functions. Leaflet or MapLibre would only pay off with street tiles.

### 3.4 Dummy data

New project `freight-ind`, "National Freight Trucks", with a fictional operator
and the same diesel and electric truck models.

Routes, each with waypoints so trucks follow a road-like line:
Delhi–Mumbai, Delhi–Kolkata, Mumbai–Chennai, Chennai–Kolkata, Mumbai–Bengaluru,
Bengaluru–Hyderabad, Hyderabad–Nagpur, Delhi–Amritsar, Ahmedabad–Mumbai,
Guwahati–Kolkata, Kochi–Bengaluru, Lucknow–Delhi.

- The route is the device's `region`, so the existing Region filter and "group by region" work unchanged.
- Trucks alternate driving and rest stops. **Speed is derived from the same movement**, so a parked truck reads 0 km/h. For existing projects speed and position are generated separately, and that stays as it is.
- A share of trucks is stale or offline, so those states are always visible.
- The catalog's latitude and longitude limits widen from 8–30 / 70–82 to 6–38 / 68–98.
- Existing devices keep their exact values; a test pins this.

### 3.5 Editor, ask bar, built-in dashboards

- **Editor:** for Map, Stream and Field are labelled "Colour by". Adds a "Health / Reading" choice, "Size by" and "Group nearby devices". Aggregation, Group by and Second field are hidden because a map does not use them.
- **Ask bar:** "map of trucks", "where are my scooters", "battery charge on a map". `geoScatter` from an older recorded or model answer is read as `map`.
- **Dashboards:** "Fleet GPS" and "Truck positions" become maps. A new "National Freight" dashboard has a large map with speed, fuel and trucks-offline panels. The store already adds new built-in dashboards for existing users.

## 4. Order of work

Each step ends with its tests passing.

| # | Step | Tests |
| --- | --- | --- |
| 0 | Confirm the boundary file (section 5). ADR 0005: Map panel, bundled boundaries, `track` mode | None (docs) |
| 1 | `shared/geo`: projection, clamping, clustering, outline file | Unit: known cities land correctly, clamping, cluster counts add up |
| 2 | New project, routes, movement | Unit: positions stay in India, speed matches movement, existing devices unchanged |
| 3 | `track` mode in the worker | Unit: gaps, staleness at past times, missing reading, no GPS, bad field, step limit |
| 4 | `PanelSpec` v7, migration, registry, API vocabulary | Unit: v6 fixture converts, older versions still open |
| 5 | `MapBody`: outline, markers, clusters, tooltip, legend, zoom, keyboard, device search | Component: by role and name, stale marker never coloured, registry test |
| 6 | Playback and trails | Component: play, scrub, back to live, trail breaks at a gap, live tick does not refetch history |
| 7 | Editor and ask bar | Component and unit |
| 8 | Built-in dashboards, README, `npm run verify`, both themes, tablet size | One E2E: open National Freight, play, click a truck, open the device |

Steps 1 and 2 are independent. The rest are sequential.

## 5. Open questions

1. **Boundary file.** For an India product the outline should follow the Government of India depiction, including all of Jammu & Kashmir and Ladakh. No candidate is confirmed yet:

   | Source | Licence | Problem |
   | --- | --- | --- |
   | [datta07/INDIAN-SHAPEFILES](https://github.com/datta07/INDIAN-SHAPEFILES) | MIT | Original source not named; Ladakh not confirmed |
   | [udit-001/india-maps-data](https://github.com/udit-001/india-maps-data) | None shown | Ladakh is separate, but we cannot ship it without a licence |
   | `india-geodata` project | CC BY 4.0, from a search summary only | Page not read; needs a credit line |
   | Survey of India website | Terms not checked | Most authoritative depiction |

   **Recommendation:** check Survey of India first, then `india-geodata`. Compare the shape by eye before use, and ask before downloading.
2. **New "National Freight" dashboard.** Not explicitly requested. Without it the new project is reachable only from the project picker. **Recommendation:** add it.

## 6. Risks

| Risk | Response |
| --- | --- |
| Playback on 1,200 scooters is slow | Load once and cap steps. Measure in step 3 and lower the cap if needed |
| Clustering off with 1,200 markers drops frames | Measure in step 5. If it fails, draw markers on canvas and keep the search box for access |
| The frame budget is already missed at 24 panels (README, Known gaps) | Compare before and after, and do not make it worse |
| The outline file grows the bundle | Load on demand, with a 200 KB limit |
| The new project changes tests that list projects | Known: `fleet.test.ts`. Updated in step 2 |
