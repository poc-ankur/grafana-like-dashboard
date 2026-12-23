# ADR 0005: Map panel with bundled India boundaries and no map library

- **Status:** accepted
- **Date:** 2026-12-24
- **Deciders:** product owner and the implementing agent (see docs/map-panel-plan.md)

## Context

The Geo scatter panel drew bare latitude and longitude dots with no map. A Map
panel was asked for, limited to India, with time playback and route trails.
CLAUDE.md §8 rules out network calls, and §3 requires an ADR for a new
dependency or a query-seam change.

## Decision

- The panel type `geoScatter` is replaced by `map` (PanelSpec v7, migrated).
- India's outline and state lines ship in `src/shared/geo/indiaOutline.json`,
  built by `scripts/build-india-outline.mjs` from DataMeet's Survey of India
  based files (CC BY 4.0, via github.com/yashveeeeeeer/india-geodata). The map
  credits them on screen.
- Projection, clamping and clustering are small pure modules in `shared/geo/`.
  Drawing is SVG, so theme tokens and role-based tests work.
- The query contract gains a `track` mode returning positions over time.

## Consequences

**Accepted costs**
- No streets or place names.
- The boundary is a fixed, simplified copy (about 2 km detail).

**Gains**
- Works offline, follows both themes, adds no dependency.

**Blast radius**
- `PanelSpec`, `migrate`, `shared/query`, `shared/charts`, the fleet catalog.

## Alternatives rejected

| Alternative | Why it lost |
| --- | --- |
| Leaflet with online tiles | Network calls, and tile styles may draw India's borders differently |
| MapLibre with OpenFreeMap | Same, plus a large bundle and one WebGL context per panel |
| Canvas drawing | Loses role-based testing; revisit if unclustered SVG is too slow |

## Revisit when

Users need streets, places outside India, or more markers than SVG can draw
smoothly.
