# Development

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
- Add actual vehicle positions only when a freely reusable public position feed is available; the current schedule-based estimates are not GPS or live delay data.
