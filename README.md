# Hamburg in Motion

An independent public transport observatory for Hamburg, Germany, combining a rail network explorer, reliability analytics, a delay prediction model, a travel-time graph search and an MCP server.

**Live demo:** [hamburg-in-motion.netlify.app](https://hamburg-in-motion.netlify.app)

**Remote MCP endpoint:** `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

> Portfolio prototype. Historical records and moving vehicle markers are synthetic. Network coverage, coordinates and travel-time estimates are approximate. Not affiliated with hvv or Deutsche Bahn.

## Quick start

Requirements: Node.js 22+ and npm. Install the locked Node dependencies first. The demo modules do not need API credentials.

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

| Module | Implementation |
| --- | --- |
| Observatory | Synthetic dataset, CSV import/export, line/day/hour analytics |
| Network map | Interactive canvas with simulated vehicle markers and optional on-demand HVV departures |
| Delay prediction | Ridge regression with chronological 80/20 split and baseline MAE |
| Reachability | Dijkstra shortest-path graph with estimated journey/wait/transfer times |
| MCP | Official TypeScript MCP SDK over Streamable HTTP, with five read-only tools |

## Data and APIs

The project ships with 10,374 reproducibly generated demo records, explicitly marked as synthetic. It does not collect persistent data or automate polling. Import your own authorized observations through the dashboard using the following CSV format:

```csv
date,hour,line,delay,cancelled
2026-12-01,8,S2,7,false
2026-12-01,8,S2,0,true
```

Departures are fetched on demand from the publicly documented, unofficial HVV EFA interface. Availability may change; verify permission and usage terms before redistributing, archiving or polling. No simulated departures are returned when the upstream service fails. The live adapter is tested against mock responses automatically.

- [HVV developer information](https://www.hvv.de/de/fahrplaene/abruf-fahrplaninfos/datenabruf)
- [DB API Marketplace](https://developers.deutschebahn.com/)
- [EFA provider documentation](https://github.com/NerdySoftPaw/openpublictransport/blob/main/docs/providers/hvv.md)

## Architecture

```mermaid
flowchart LR
  Browser --> Worker[HTTP application]
  MCP[MCP client] --> Worker
  Worker --> Core[Shared transit model]
  Worker --> EFA[HVV EFA]
  Core --> Analytics
  Core --> Prediction
  Core --> Routing
```

The TypeScript backend exports a Fetch API handler. A small Node HTTP adapter serves the static frontend and the API locally. The MCP server uses the official Model Context Protocol TypeScript SDK and shares validated, read-only tools with the REST API. Browser CSV imports remain in memory; MCP analytics always use the bundled demo records.

## Endpoints

- `GET /` — Dashboard
- `GET /api/departures?station=Bergedorf` — live on-demand departure lookup
- `POST /api/tool` — call a read-only tool for the dashboard
- `GET /api/health` — health and live-provider availability
- `/mcp` — stateless Streamable HTTP MCP endpoint (modern and legacy protocol clients)

Connect a compatible remote MCP client to `https://hamburg-in-motion.netlify.app/mcp` (production) or `http://localhost:3000/mcp` (local development) over Streamable HTTP. The server supports modern protocol discovery and legacy initialization via the SDK. No API credentials are needed for demo tools.

Example REST request:

```bash
curl -s http://localhost:3000/api/tool -H 'Content-Type: application/json' \
  -d '{"name":"get_network_stats","arguments":{}}'
```

The five MCP tools are `get_network_stats`, `get_line_reliability`, `predict_delay`, `get_reachable_stations` and `get_station_departures`. Test both protocol eras using the official client with `npm test`.

## Project layout

- `src/core.ts`: typed network graph, sample generator, analytics and regression
- `src/app.js`, `src/index.html`, `src/style.css`: browser dashboard
- `src/services/hvv.ts`: validated live provider adapter with short-lived in-memory cache
- `src/server.ts`: REST and MCP request routing
- `src/node-server.ts`: Node HTTP development server
- `mcp/server.ts`: official SDK server and registered tools
- `mcp/tools.ts`: validated input schemas and shared tool implementations
- `build.mjs`: esbuild frontend and Node bundles
- `test.mjs`: deterministic API, routing, prediction, MCP protocol and mocked live adapter checks

## Deploy to Netlify

Import this repository from GitHub in Netlify and select the `main` branch. The versioned `netlify.toml` supplies the build command, Node 22 runtime and static publish directory, while the TypeScript Netlify Function serves `/api/*` and `/mcp`. The dashboard and MCP endpoint share the same deployed origin.

- Build: `npm run build`
- Publish: `dist/client`
- Functions: `netlify/functions`
- Health check: [https://hamburg-in-motion.netlify.app/api/health](https://hamburg-in-motion.netlify.app/api/health)
- MCP connection: `https://hamburg-in-motion.netlify.app/mcp` (Streamable HTTP)

All demo features work without secrets. Live HVV requests are deliberately disabled by default on public deployments until provider authorization and applicable usage terms have been confirmed. Once authorized, set the Netlify environment variable `HVV_LIVE_ENABLED=true` for the Functions runtime, then redeploy. The local development server enables on-demand lookups by default; set `HVV_LIVE_ENABLED=false` to skip them. No synthetic results are substituted for unavailable live data.

## Roadmap

- Obtain appropriate official data access and clarify storage/redistribution rights.
- Replace synthetic history with real observations using a persistent time-series store.
- Import authoritative GTFS schedules and improve routing.
- Add true vehicle positions if available from an authorized source.
- Validate a model on real out-of-sample observations.
- Add authentication, rate limiting, monitoring and a production ingestion schedule before collecting or serving actual transport observations at scale.

## License

The project's original source code is licensed under the [MIT License](LICENSE), with the same copyright attribution as the author's other open-source projects. Third-party dependencies and transport data retain their respective licenses and provider usage terms. The MIT license does not grant rights to use, retain or redistribute third-party transport data.
