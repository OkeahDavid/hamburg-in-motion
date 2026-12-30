# Hamburg in Motion

An independent, open-source public transport observatory for Hamburg. Explore the rail network, follow scheduled trains, and analyse historical service quality using openly licensed transport data.

**[Live app](https://hamburg-in-motion.netlify.app)** · **[Train tracker](https://hamburg-in-motion.netlify.app/#tracker)** · **[Watch the demo (27 sec, MP4)](docs/media/train-tracker-demo.mp4?raw=true)**

[![Train tracker showing scheduled S-Bahn and U-Bahn positions across Hamburg](docs/media/train-tracker.jpg)](https://hamburg-in-motion.netlify.app/#tracker)

*Recorded 27 December 2026. The demo is a time-lapse of the deployed app, following an S2 service at Bergedorf and toward Reinbek.*

| Overview | Train journey | Reliability |
| --- | --- | --- |
| [![Hamburg network and passenger counts](docs/media/overview.jpg)](https://hamburg-in-motion.netlify.app/#overview) | [![S2 journey inspector near Bergedorf](docs/media/train-follow.jpg)](https://hamburg-in-motion.netlify.app/#tracker) | [![Historical punctuality and lateness analytics](docs/media/reliability.jpg)](https://hamburg-in-motion.netlify.app/#analytics) |

## Features

- **Train tracker:** moving train markers on actual rail geometry, line filters, scheduled stops and follow mode.
- **Network explorer:** interactive S-Bahn and U-Bahn routes and scheduled departure boards.
- **Passenger counts:** published station-level weekday boardings and alightings.
- **Reliability and prediction:** historical punctuality, cancellations, monthly trends and experimental delay estimates.
- **Reachability:** explore estimated rail travel times from any station.
- **Developer API:** REST endpoints and eight read-only MCP tools.

Train locations are **timetable-based estimates, not live GPS**. Reliability and prediction use a historical sample of seven DB stations, not network-wide or live observations.

## Tech stack

TypeScript · JavaScript · Python · MapLibre GL · Leaflet · Node.js · esbuild · Model Context Protocol · Netlify

## Getting started

Requires Node.js 22+ and npm. No API credentials or database needed.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Run `npm test` to validate the application.

The production site optionally forwards minimal usage analytics to [Metrics Hub](https://github.com/OkeahDavid/Metrics-hub) via a same-origin Netlify function. Configure the production-only `METRICS_HUB_TRACKING_KEY` secret in Netlify to enable it. No analytics credentials are needed locally; browser privacy signals are respected and session IDs are held in memory only.

## MCP integration

Connect a compatible MCP client via Streamable HTTP:

```text
https://hamburg-in-motion.netlify.app/mcp
```

## Documentation

- [Development, architecture, REST/MCP API and deployment](docs/development.md)
- [Data sources, automated refresh and methodology](docs/data.md)
- [Dataset provenance and reproduction](src/data/README.md)

## Data & license

The project uses openly licensed HVV timetables and passenger counts, attributed to Hamburger Verkehrsverbund GmbH and Freie und Hansestadt Hamburg (DL-DE/BY 2.0), and the [Deutsche Bahn / Piet Brömmel historical archive](https://huggingface.co/datasets/piebro/deutsche-bahn-data) (CC BY 4.0). Public releases are checked twice weekly through GitHub Actions. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

Source code: [MIT](LICENSE). Data and dependencies retain their respective licenses. This independent project is not affiliated with hvv or Deutsche Bahn.
