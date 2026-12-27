# Hamburg in Motion

An independent, open-source public transport observatory for Hamburg, Germany, combining a rail network explorer, published schedules and passenger counts, reliability analytics, delay prediction, reachability and a Model Context Protocol (MCP) server.

**Live demo:** [hamburg-in-motion.netlify.app](https://hamburg-in-motion.netlify.app)

**Remote MCP endpoint:** `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

> The map, scheduled departures and historical passenger counts use official open data. Historical S-Bahn punctuality and prediction use the freely licensed Deutsche Bahn archive, not synthetic data. Coverage is a sample of seven stations, not network-wide reliability; no live delay, GPS or vehicle occupancy feed. Not affiliated with hvv or Deutsche Bahn.

## See Hamburg in Motion

[![Train tracker showing scheduled S-Bahn and U-Bahn positions across Hamburg](docs/media/train-tracker.jpg)](https://hamburg-in-motion.netlify.app/#tracker)

**[Watch the 27-second train tracker demo (MP4)](docs/media/train-tracker-demo.mp4?raw=true)** · [Open the interactive tracker](https://hamburg-in-motion.netlify.app/#tracker)

The recording follows an S2 service at Bergedorf and toward Reinbek. It is an edited time-lapse of the deployed app; positions are calculated from the published timetable, not live GPS.

### More screenshots

| Network overview | Following a train |
| --- | --- |
| [![Hamburg network and passenger-count dashboard](docs/media/overview.jpg)](https://hamburg-in-motion.netlify.app/#overview) | [![S2 journey inspector and train-follow mode near Bergedorf](docs/media/train-follow.jpg)](https://hamburg-in-motion.netlify.app/#tracker) |
| [Open overview](https://hamburg-in-motion.netlify.app/#overview) | [Open train tracker](https://hamburg-in-motion.netlify.app/#tracker) |

[![Historical S-Bahn punctuality and lateness analytics](docs/media/reliability.jpg)](https://hamburg-in-motion.netlify.app/#analytics)

[Open reliability analytics](https://hamburg-in-motion.netlify.app/#analytics).

Screenshots and demo recorded 27 December 2026. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright); scheduled rail data from Hamburger Verkehrsverbund GmbH; historical data from the open Deutsche Bahn archive.

## Quick start

Requirements: Node.js 22+ and npm. No API credentials, database or external data downloads are needed to build the application. Viewing a geographic map loads public OpenFreeMap tiles (or OpenStreetMap standard raster tiles as a fallback) in the browser.

```bash
npm ci
npm run dev
```

Open http://localhost:3000. Use `PORT` to change the port and `HOST` if you explicitly need network access. The default binds to loopback.

```bash
npm test
npm run build
npm start
```

## Features

| Module | Implementation | Data |
| --- | --- | --- |
| Observatory | Network coverage and busiest published station-line pairs | Official open data |
| [Train tracker](https://hamburg-in-motion.netlify.app/#tracker) | Animated railcar markers, line filters, follow mode and journey inspector on a geographic map | GTFS-derived scheduled position estimates (not GPS) |
| Network map | Interactive OpenFreeMap basemap with Leaflet raster fallback, published HVV route shapes, line colours and scheduled departure board | HVV GTFS snapshot |
| Passenger counts | Filterable 2025 weekday boarding and alighting counts | Published historical observations |
| Reliability | Historical departure sample, monthly trend tracking, line/day/hour analytics and CSV export | Open DB archive or user-imported |
| Delay prediction | Line-specific ridge regression, later-day holdout and baseline MAE | Open DB archive or user-imported |
| Reachability | Dijkstra graph search using median scheduled edge times, modeled waits and transfers | GTFS-derived estimate |
| MCP | Official TypeScript SDK over Streamable HTTP, eight read-only tools | Open data and sampled historical analytics |

## Data and APIs

The project bundles compact, reproducible derivative rail datasets. No unofficial live endpoint or credential-dependent service is used. Data is published as reproducible release snapshots. A scheduled GitHub Actions workflow checks for new source releases on Mondays and Thursdays, imports and validates changed datasets, and commits only actual changes to trigger the connected Netlify deployment. The DB and HVV source checks run independently; Hamburg catalogue timeouts fall back to the official GovData harvest of the same original datasets, transient archive catalogue failures are retried, and the last good data is kept for any failed source while validated changes from the other may still be deployed. The map uses the free public OpenFreeMap basemap (OpenStreetMap / OpenMapTiles) in the browser. If WebGL or the vector basemap is unavailable, Leaflet renders standard OpenStreetMap raster tiles following the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). If neither basemap is available, offline published rail shapes remain available.

- [HVV rail/bus/ferry timetable snapshot, December 2026–December 2027](https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-dezember-2026-bis-dezember-2027), published 22 December 2026. **Attribution: Hamburger Verkehrsverbund GmbH.** The app extracts S-Bahn and U-Bahn only (grouped rail stations, published line labels and trip templates; see the app and data metadata for current counts). Validity: 22 December 2026–11 December 2027.
- [HVV passenger counts 2025](https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025), published 2 June 2026. **Attribution: Freie und Hansestadt Hamburg.** The app extracts the rail spreadsheets, sums directions and combines the two U3 Barmbek rows per source. Counts are extrapolated average Monday–Friday daily boardings and alightings; S2 is based on the period through August 2025. These are not unique people or current crowding.

Both HVV datasets are published under the [Datenlizenz Deutschland – Namensnennung – Version 2.0](https://www.govdata.de/dl-de/by-2-0). The transformed JSON retains source links, license, attribution and original file SHA-256 checksums. See [data provenance](src/data/README.md) for reproduction instructions and limitations.

The departure board respects GTFS calendar exceptions and after-midnight service times. It looks up actual **scheduled** rail trips for the requested Berlin date and time, not live arrivals; future schedules may have changed since publication. The network merges the central station's three names and the two Barmbek names into transfer hubs, averages their published platform coordinates, overlays simplified published GTFS route geometry on OpenFreeMap, and uses median directed running times in the reachability graph. Transfer and waiting times remain modeled; reachability is not a time-specific journey planner.

The **train tracker** uses the current Europe/Berlin time and computes active trips from the same GTFS service calendar, including overnight services and calendar exceptions. Each directional shape is matched to its ordered platform stops; vehicles interpolate by distance along the shape between scheduled departure and arrival, remain stationary during published dwell times, and disappear at the end of their scheduled trip. These are estimated positions, not observed vehicles: delays, cancellations, rolling stock and GPS are not available. The map uses Leaflet with standard OpenStreetMap raster tiles; train positions are calculated locally with no additional service or API key. Both tracker datasets are refreshed with the network snapshot.

### Automated refresh (no credentials)

[Refresh open transport data](.github/workflows/refresh-data.yml) runs at 04:17 UTC every Monday and Thursday, and can be run manually from GitHub Actions. It queries Hamburg's public CKAN catalogue and the public Hugging Face archive catalogue, checks release and licensing metadata, verifies the archive SHA-256, imports only changed source files, and runs the app tests before a normal push to `main`. The current deployment remains intact on failures. The workflow never stores nationwide Parquet files or raw GTFS ZIPs in Git; only compact derived data is committed. A changed schema or invalid release fails closed and needs review. The workflow uses the built-in short-lived repository token and a standard GitHub-hosted runner; no paid API or external credentials are required.

```bash
pip install -r scripts/requirements.txt
python scripts/refresh_data.py --check-only
python scripts/refresh_data.py --source hvv # automatic Hamburg/GovData catalogue selection
python scripts/refresh_data.py --source db
npm test
```

Actual publication dates and validity are displayed from source metadata. A stale release remains explicitly labeled as such by its date or date validity; this is not a real-time feed. The CI job checks its own changes before attempting to push. GitHub schedules can be delayed and may be disabled after 60 days of repository inactivity.

### Historical DB archive (no credentials)

[Deutsche Bahn historical archive](https://huggingface.co/datasets/piebro/deutsche-bahn-data), maintained by Piet Brömmel, is licensed CC BY 4.0 by Deutsche Bahn. The latest monthly Parquet snapshot (November 2026 at the time of this update) was filtered to seven explicit Hamburg station IDs, five S-Bahn line labels and ordinary planned departure events. Of 115,030 source stop records, 96,759 usable planned departures remain. Extra/replacement services, duplicate IDs, terminal/non-departure rows and unknown status are excluded. Reported timetable changes are not GPS-confirmed actual departure times; gaps, incomplete station coverage and line renumbering bias the sample. Punctuality is the share of reported non-cancelled departures less than three minutes late, while cancellation counts use the selected planned-departure denominator. Early departures are clamped to zero lateness. These statistics are not official HVV network-wide reliability. Published annual HVV figures are shown separately with source references.

Monthly trends preserve summaries for September, October and November 2026 (304,227 selected departures combined at launch); the pipeline keeps earlier monthly aggregates and adds newly published months. Daily/hourly analysis and the prediction model use the latest complete published month. The regression is trained per archive line on non-cancelled reports and evaluated on strictly later days (November 25–30); a training-mean baseline is shown as a comparison. It is not a real-time forecast. No U-Bahn trip-level predictions are fabricated; thin weekday/hour buckets are explicitly unavailable. Rebuild from a newer published month with `python scripts/import_db_archive.py /path/to/data-YYYY-MM.parquet --month YYYY-MM` (requires pyarrow and numpy). No subscription, account or API key. Attribution: Deutsche Bahn / Piet Brömmel; [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Import your own authorized observations through the dashboard using this CSV format:

```csv
date,hour,line,delay,cancelled
2026-12-01,8,S2,7,false
2026-12-01,8,S2,0,true
```

The official HVV [developer API](https://www.hvv.de/de/fahrplaene/abruf-fahrplaninfos/datenabruf) has separate access and reuse rules. The production application uses only the bundled openly licensed datasets; real-time access is out of scope.

## Architecture

```mermaid
flowchart LR
  Browser --> API[HTTP application]
  MCP[MCP client] --> API
  API --> Schedule[GTFS schedule index]
  API --> Ridership[Published passenger counts]
  API --> Core[Shared transit model]
  Core --> Analytics[Historical archive aggregates]
  Core --> Prediction[Historical model]
  Core --> Routing[GTFS-derived graph]
```

The TypeScript backend exports a Fetch API handler. A small Node HTTP adapter serves the static frontend and the API locally. The MCP server uses the official Model Context Protocol TypeScript SDK and shares validated, read-only tools with the REST API. Browser CSV imports remain in memory; MCP delay analytics always use the bundled historical archive.

## Endpoints

- `GET /` — Dashboard
- `GET /api/departures?station=Bergedorf&date=2026-12-27&time=12:00` — scheduled rail departure lookup. Both date and time may be omitted for the current Berlin time.
- `POST /api/tool` — call a read-only tool for the dashboard
- `GET /api/health` — health and timetable validity
- `/mcp` — stateless Streamable HTTP MCP endpoint (modern and legacy protocol clients)

Connect a compatible remote MCP client to `https://hamburg-in-motion.netlify.app/mcp` (production) or `http://localhost:3000/mcp` (local development).

```bash
curl -s https://hamburg-in-motion.netlify.app/api/tool -H 'Content-Type: application/json' \
  -d '{"name":"get_passenger_counts","arguments":{"line":"S1","station":"Barmbek"}}'
```

| MCP tool | Purpose |
| --- | --- |
| `get_open_data_summary` | Official dataset provenance and coverage |
| `get_station_departures` | Scheduled rail departures for station/date/time |
| `get_passenger_counts` | Published average weekday boardings and alightings |
| `get_reachable_stations` | GTFS-derived graph-based travel estimate |
| `get_network_stats` | Sampled historical DB departure metrics |
| `get_line_reliability` | Historical S-Bahn line metrics or unavailable |
| `get_monthly_reliability` | Compare selected monthly departure metrics across archive releases |
| `predict_delay` | Historical delay estimate or insufficient coverage |

## Project layout

- `src/data/`: derived official open datasets and attribution
- `scripts/import_open_data.py`: reproducible offline GTFS/XLSX importer
- `scripts/import_tracker.py`: directional trip geometry, projected stops, dwell times and service instances
- `src/services/tracker.js`, `src/tracker.js`: clock-based train-position interpolation and interactive tracker
- `scripts/refresh_data.py`: automatic catalogue discovery, license/checksum checks and monthly history preservation
- `src/core.ts`: typed network graph, sample generator, analytics and regression
- `src/services/open-data.ts`: service-date timetable lookup and passenger counts
- `src/app.js`, `src/index.html`, `src/style.css`: browser dashboard
- `src/server.ts`: REST and MCP request routing
- `src/node-server.ts`: Node HTTP development server
- `mcp/server.ts`: official SDK server and registered tools
- `mcp/tools.ts`: validated input schemas and shared tool implementations
- `build.mjs`: esbuild frontend and Node bundles
- `test.mjs`: deterministic API, timetable, network, prediction, ridership and MCP checks

## Deploy to Netlify

Import the repository from GitHub and select `main`. The versioned `netlify.toml` supplies the build command, Node 22 runtime and static publish directory, while the TypeScript Netlify Function serves `/api/*` and `/mcp`. The bundled transport datasets are imported at build time; the tracker loads its compact same-origin datasets when opened, and map tiles are fetched from OpenFreeMap or OpenStreetMap by the browser.

- Build: `npm run build`
- Publish: `dist/client`
- Functions: `netlify/functions`
- Health check: [https://hamburg-in-motion.netlify.app/api/health](https://hamburg-in-motion.netlify.app/api/health)
- MCP connection: `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

No secrets or API subscriptions are needed. The refresh workflow checks for new published snapshots. A deployment is only needed when the derived data changes.

## Roadmap

- Monitor the scheduled ingestion workflow and adapt to source-schema changes.
- Improve timed reachability with calendar-aware routing and realistic transfers.
- Add further openly licensed mobility datasets with explicit provenance.
- Broaden historical station coverage and use further suitably licensed observations where available.
- Add actual vehicle positions only when a freely reusable public position feed is available. If desired, implement separately labeled schedule-based position estimates; they are not GPS or live delay data.

## License

Original project source code: [MIT License](LICENSE). Third-party dependencies and transport data retain their respective licenses; HVV derivatives use DL-DE/BY 2.0; DB archive derivatives use CC BY 4.0. MapLibre is BSD-3-Clause; IBM Plex Sans and Fraunces are SIL OFL (licences in `src/fonts`). See [data provenance](src/data/README.md).
