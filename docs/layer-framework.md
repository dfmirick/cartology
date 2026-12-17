# Layer framework

How we decide which roads, shaded areas, lines and labels the panel offers. Each option must be justified by two sources:

1. **The data.** The [OpenMapTiles schema](https://openmaptiles.org/schema/), which OpenFreeMap serves, checked against real tiles with `npm run inventory`. If the tiles don't tell two things apart, we can't offer separate controls for them.
2. **The reference.** The 1875 *Map of Boston* ([NYPL](https://digitalcollections.nypl.org/items/9633a260-88d4-0134-3429-00505686a51c), `reference.jpg`). If an engraver of the period wouldn't have drawn two things differently, they don't need separate controls.

## The rules

| # | Rule | Test |
|---|------|------|
| R1 | **Data-backed.** Every option filters on a real field (`class`, `subclass`, `brunnel`, `admin_level`, `service`, `intermittent`, `capital`…). | The filter's values appear in the schema or in `npm run inventory`. |
| R2 | **Total coverage.** Every `class` of every layer we read is either in exactly one option or listed as excluded with a reason. Nothing is drawn twice and nothing drops out silently. | Every class the inventory prints is in a table below. |
| R3 | **Visually distinct.** We split a group only when the reference (or the engraving convention generally) draws its parts differently: a different weight, ruling, dash or tint. Otherwise it stays one control. | You can point to the difference in `reference.jpg`. |
| R4 | **One interface per geometry.** Lines use `LineStyle`, polygons use `AreaStyle` and labels use `LabelClass`. Extra toggles (`double`, `ties`, `houses`, `driveways`, `taxiways`, `intermittent`) are allowed only to switch a convention on or off. | No custom one-off control shapes. |
| R5 | **Zoom-honest defaults.** A class's default `minzoom` is no lower than the zoom where the tiles first carry it, unless merged detail (`roadDetail`, `labels.detail`, `houses`) supplies it. | Defaults match `ROAD_DATA_ZOOM` and `LABEL_DATA_ZOOM` in `style/vintage.ts`. |
| R6 | **One control, one setting.** Two different groups never share a settings object. One group can be drawn from several sources (parks come from `park` and `landuse=park`). | Each settings key maps to one row below. |

An option that fails R1 can't be built. An option that fails R3 is clutter. A gap under R2 is a bug.

Each settings key in `Layers` (`src/settings.ts`) is one row below. `style/vintage.ts` has the filters.

## Lines

### `transportation`

Real tiles also carry `pier` and `bridge` classes, which the schema page doesn't list. They are mostly polygons, so they go under Areas.

| Option (`layers.*`) | Classes | Reference justification |
|---|---|---|
| `motorway` (+ `double`) | motorway, trunk | Turnpikes are drawn double-ruled. |
| `major` | primary, secondary | Main named roads ("Washington St.") are the heaviest single lines. |
| `tertiary` | tertiary | A lighter second weight of through road. |
| `minor` | minor | The dense street grid in the town cores. |
| `service` (+ `driveways`) | service. `service=driveway/parking_aisle` only when `driveways` is on (off by default). | Lanes and alleys. Driveways and parking aisles are noise at poster scale. |
| `path` | path, track | Dotted country lanes (dotted by default). |
| `bridge` | `brunnel=bridge` on any shown road or rail | Bridges over the Charles and Mystic are ruled on both sides. Drawn as `line-gap-width` rules around the road's own width. |
| `ferry` | ferry | Dashed ship channels ("Main Ship Channel", "Nantasket Roads"). |
| `rail` (+ `ties`) | rail, transit, without a `service` value | Railroads are a solid line with cross-ties. |
| Excluded | `brunnel=tunnel`; raceway, busway, bus_guideway, `*_construction`; rail `service=yard/siding/spur/crossover` | Not visible from above, modern, or not yet built. |

### `waterway`

| Option | Classes | Justification |
|---|---|---|
| `waterway` (+ `intermittent`) | river, canal, stream. `intermittent=1` is drawn dashed when the toggle is on (the default). | Brooks are fine single lines. Seasonal streams are dashed, the blue-line convention. |
| Excluded | drain, ditch, `brunnel=tunnel` | Not drawn in the reference. |

### `boundary`

| Option | Filter | Justification |
|---|---|---|
| `boundary` | admin_level 2–4 (national, state) | A solid heavy rule. |
| `county` | admin_level 5–6 | The reference draws county lines in long dashes. |
| `town` | admin_level 7–8 | The reference draws town lines dash-dot (Winchester, Brookline, West Roxbury). |
| Excluded | maritime, admin_level 9+ | Not relevant at city scale. |

### `aeroway` (lines)

| Option | Classes | Note |
|---|---|---|
| `runway` (+ `taxiways`) | runway, taxiway | Anachronistic but harmless. R3 is waived for modern features with no period equivalent. |
| Excluded | gate | Too small. |

## Areas

| Option (`layers.*` or `water`) | Layer / classes | Justification |
|---|---|---|
| Water (`water.inland`) | `water`: ocean; plus lake, pond, river and dock when inland is on | Engraved shoreline rings, the defining device. Ponds are among the most water-lined features in the reference. `swimming_pool` is excluded. |
| `wood` | `landcover`: wood (`forest` is its subclass) | Tree stipple. |
| `grass` | `landcover`: grass, farmland | |
| `wetland` | `landcover`: wetland | Marsh tufts ("Rich Meadows", the Saugus marshes). |
| `bare` | `landcover`: sand, rock, ice | Beaches and ledges (Nahant, the harbour islands). |
| `landuse` | `landuse`: residential, suburb, neighbourhood, quarter | |
| `industrial` | `landuse`: commercial, industrial, retail, railway, garages, quarry, dam, bus_station, military | Rail yards, brick yards and "State Quarries". |
| `park` | the `park` layer (all), plus `landuse`: park | |
| `cemetery` | `landuse`: cemetery | Cemeteries are individually marked and named (Oak Grove, Forest Hills, Mount Hope). |
| `institution` | `landuse`: school, university, college, kindergarten, hospital, library | "S.H." school houses are marked throughout. |
| `recreation` | `landuse`: pitch, playground, track, stadium, recreation_ground, theme_park, zoo | |
| `airport` | `aeroway` polygons: aerodrome, apron, runway, taxiway, helipad | Off-period, so it is muted by default. |
| `pier` | `transportation` polygons: pier, bridge; pier lines | Wharves line Boston's waterfront. Drawn over the water on an opaque paper base. |
| `building` (+ `houses`) | `building` | Hatched blocks in the town cores. |
| `limits` | the searched place's outline from Nominatim (`polygon_geojson`), saved in `target.limits` | "Tinted portion shows corporate limits of Boston". OpenMapTiles boundaries are lines only (R1), so the polygon comes from the geocoder. Off by default. |
| Excluded | `landuse`: grass, yes (stray tags) | Rare and unclassified. |

## Labels

| Option (`labels.*`) | Layer / classes | Note |
|---|---|---|
| `capital`, `city`, `town` | `place`: city (by `capital`), town | |
| `village` | `place`: village, hamlet | |
| `suburb` | `place`: suburb, borough, neighbourhood, quarter | |
| `island` | `place`: island | |
| `peak` | `mountain_peak`: peak, volcano, saddle, ridge, cliff | The reference names its hills in mixed-case italic ("Meeting House Hill", "Corey's Hill"). Defaults to the water font, in title case. |
| `water` | `water_name` | |
| `street` | `transportation_name`: trunk, primary, secondary, tertiary, minor | |
| `poi` + `poiGroups` | `poi`, grouped in `POI_GROUPS` | Every class in the groups exists in real tiles. Kindergartens are filed under school. |
| Excluded | `place`: continent, country, state, province, isolated_dwelling | Wrong scale. |

## Not offered, and why

- **County lettering.** The giant spaced "S U F F O L K" has no source: OpenMapTiles `place` has no county class (R1). It could use a geocoder polygon, as `limits` does.
- **Hachured terrain.** OpenFreeMap has no elevation or hillshade source (R1).
- **Rail stations as their own class.** They are already the POI › transport group. Split them out only if they need their own size or font.
- **House numbers and route shields.** These are in the schema but have no period equivalent (R3).
- **Thematic overlays** (the reference's red drainage lines). These are user content, not map data.

## Keeping it standard

- Every new option needs a row here, giving its classes and its reference justification.
- After a tile schema update, run `npm run inventory` (optionally `-- lon lat zoom`) and check every printed class against these tables.
- When a layer key is added, add its colour to `themeLayers` in `settings.ts` and, for areas, to `AREAS` in `templates.ts`.
