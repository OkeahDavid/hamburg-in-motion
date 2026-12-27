# Hamburg in Motion

An independent public transport observatory for Hamburg, Germany, combining a rail network explorer, reliability analytics, a delay prediction model, a travel-time graph search and an MCP server.

> Portfolio prototype. Historical records and moving vehicle markers are synthetic. Network coverage, coordinates and travel-time estimates are approximate. Not affiliated with hvv or Deutsche Bahn.

## Quick start

Requirements: Node.js 22+ and npm. No production dependencies or API credentials are required.

```bash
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
| Network map | Interactive canvas with simulated vehicle markers and on-demand HVV departures |
| Delay prediction | Ridge regression with chronological 80/20 split and baseline MAE |
| Reachability | Dijkstra shortest-path graph with estimated journey/wait/transfer times |
| MCP | Stateless JSON-RPC endpoint with five read-only tools |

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

The dependency-free worker exports a Fetch API handler. The Node development server wraps it with a local HTTP server; the same handler can be deployed as a compatible Worker. Browser CSV imports remain in memory; MCP analytics always use the bundled demo records.

## Endpoints

- `GET /` — Dashboard
- `GET /api/departures?station=Bergedorf` — live on-demand departure lookup
- `POST /api/tool` — call a read-only tool for the dashboard
- `POST /mcp` — MCP JSON-RPC

Example:

```bash
curl -s http://localhost:3000/mcp -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Project layout

- `src/core.js`: selected network graph, sample generator, analytics and regression
- `src/app.js`: interactive frontend
- `src/index.html`, `src/style.css`: markup and styling
- `src/server.js`: API and MCP handlers
- `build.mjs`: dependency-free Worker bundle
- `server.mjs`: local HTTP development server
- `test.mjs`: deterministic API, routing, prediction and live adapter checks

## Roadmap

- Obtain appropriate official data access and clarify storage/redistribution rights.
- Replace synthetic history with real observations using a persistent time-series store.
- Import authoritative GTFS schedules and improve routing.
- Add true vehicle positions if available from an authorized source.
- Validate a model on real out-of-sample observations.
- Add authentication, rate limiting, monitoring and a production ingestion schedule before public deployment.

## License

The project's original source code is licensed under the [MIT License](LICENSE), with the same copyright attribution as the author's other open-source projects. Third-party dependencies and transport data retain their respective licenses and provider usage terms. The MIT license does not grant rights to use, retain or redistribute third-party transport data.
