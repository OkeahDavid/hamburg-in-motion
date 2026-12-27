# Hamburg in Motion

An independent, open-source public transport observatory for Hamburg, Germany, combining a rail network explorer, published schedules and passenger counts, reliability analytics, delay prediction, reachability and a Model Context Protocol (MCP) server.

**Live demo:** [hamburg-in-motion.netlify.app](https://hamburg-in-motion.netlify.app)

**Remote MCP endpoint:** `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

> The map, scheduled departures and historical passenger counts use official open data. Delay and cancellation history is synthetic unless you import your own authorized records. There is no live delay, GPS or vehicle occupancy feed. Not affiliated with hvv or Deutsche Bahn.

## Quick start

Requirements: Node.js 22+ and npm. No API credentials, database or external downloads are needed to run the application.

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
| Network map | Interactive rail station network and scheduled departure board | HVV GTFS snapshot |
| Passenger counts | Filterable 2025 weekday boarding and alighting counts | Published historical observations |
| Reliability | CSV import/export, line/day/hour analytics | Synthetic by default or user-imported |
| Delay prediction | Ridge regression with chronological 80/20 split and baseline MAE | Synthetic by default or user-imported |
| Reachability | Dijkstra graph search using median scheduled edge times, modeled waits and transfers | GTFS-derived estimate |
| MCP | Official TypeScript SDK over Streamable HTTP, seven read-only tools | Open data and labeled demo analytics |

## Data and APIs

The project bundles compact, reproducible derivative rail datasets. No unofficial live endpoint is used and no automatic polling or credential-dependent service is required.

- [HVV rail/bus/ferry timetable snapshot, November 2026–December 2027](https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-aktueller-november-2026-bis-dezember-2027), published 25 November 2026. **Attribution: Hamburger Verkehrsverbund GmbH.** The app extracts S-Bahn and U-Bahn only (153 grouped station names, nine published line labels, 12,850 trip templates). Validity: 20 November 2026–11 December 2027.
- [HVV passenger counts 2025](https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025), published 2 June 2026. **Attribution: Freie und Hansestadt Hamburg.** The app extracts the rail spreadsheets, sums directions and combines the two U3 Barmbek rows per source. Counts are extrapolated average Monday–Friday daily boardings and alightings; S2 is based on the period through August 2025. These are not unique people or current crowding.

Both datasets are published under the [Datenlizenz Deutschland – Namensnennung – Version 2.0](https://www.govdata.de/dl-de/by-2-0). The transformed JSON retains source links, license, attribution and original file SHA-256 checksums. See [data provenance](src/data/README.md) for reproduction instructions and limitations.

The departure board respects GTFS calendar exceptions and after-midnight service times. It looks up actual **scheduled** rail trips for the requested Berlin date and time, not live arrivals; future schedules may have changed since publication. The network merges the central station's three names and the two Barmbek names into transfer hubs, averages their published platform coordinates, connects neighboring scheduled stops with straight segments, and uses median directed running times. Transfer and waiting times remain modeled; reachability is not a time-specific journey planner.

The reliability and prediction modules ship with 13,338 reproducibly generated demo records, explicitly marked as synthetic. They do not represent measured punctuality or train a model on published passenger counts. Import your own authorized observations through the dashboard using this CSV format:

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
  Core --> Analytics[Demo analytics]
  Core --> Prediction[Demo prediction]
  Core --> Routing[GTFS-derived graph]
```

The TypeScript backend exports a Fetch API handler. A small Node HTTP adapter serves the static frontend and the API locally. The MCP server uses the official Model Context Protocol TypeScript SDK and shares validated, read-only tools with the REST API. Browser CSV imports remain in memory; MCP delay analytics always use the bundled demo records.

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
| `get_network_stats` | Synthetic reliability metrics |
| `get_line_reliability` | Synthetic per-line reliability |
| `predict_delay` | Experimental delay estimate from synthetic records |

## Project layout

- `src/data/`: derived official open datasets and attribution
- `scripts/import_open_data.py`: reproducible offline GTFS/XLSX importer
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

Import the repository from GitHub and select `main`. The versioned `netlify.toml` supplies the build command, Node 22 runtime and static publish directory, while the TypeScript Netlify Function serves `/api/*` and `/mcp`. The bundled data is imported at build time; nothing is fetched from a provider at runtime.

- Build: `npm run build`
- Publish: `dist/client`
- Functions: `netlify/functions`
- Health check: [https://hamburg-in-motion.netlify.app/api/health](https://hamburg-in-motion.netlify.app/api/health)
- MCP connection: `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

No secrets or API subscriptions are needed. Update the published timetable snapshot before it expires or when service changes.

## Roadmap

- Refresh the GTFS and passenger-count snapshots when newer data is published.
- Improve timed reachability with calendar-aware routing and realistic transfers.
- Add further openly licensed mobility datasets with explicit provenance.
- Replace synthetic reliability records only if suitably licensed observations become available.

## License

Original project source code: [MIT License](LICENSE). Third-party dependencies and transport data retain their respective licenses; the derived data uses DL-DE/BY 2.0, not MIT. See [data provenance](src/data/README.md).
