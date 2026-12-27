# Data sources and methodology

The project bundles compact, reproducible derivative rail datasets. No unofficial live endpoint or credential-dependent service is used. Data is published as reproducible release snapshots. A scheduled GitHub Actions workflow checks for new source releases on Mondays and Thursdays, imports and validates changed datasets, and commits only actual changes to trigger the connected Netlify deployment. The DB and HVV source checks run independently; Hamburg catalogue timeouts fall back to the official GovData harvest of the same original datasets, transient archive catalogue failures are retried, and the last good data is kept for any failed source while validated changes from the other may still be deployed. The map uses the free public OpenFreeMap basemap (OpenStreetMap / OpenMapTiles) in the browser. If WebGL or the vector basemap is unavailable, Leaflet renders standard OpenStreetMap raster tiles following the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). If neither basemap is available, offline published rail shapes remain available.

- [HVV rail/bus/ferry timetable snapshot, December 2026–December 2027](https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-dezember-2026-bis-dezember-2027), published 22 December 2026. **Attribution: Hamburger Verkehrsverbund GmbH.** The app extracts S-Bahn and U-Bahn only (grouped rail stations, published line labels and trip templates; see the app and data metadata for current counts). Validity: 22 December 2026–11 December 2027.
- [HVV passenger counts 2025](https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025), published 2 June 2026. **Attribution: Freie und Hansestadt Hamburg.** The app extracts the rail spreadsheets, sums directions and combines the two U3 Barmbek rows per source. Counts are extrapolated average Monday–Friday daily boardings and alightings; S2 is based on the period through August 2025. These are not unique people or current crowding.

Both HVV datasets are published under the [Datenlizenz Deutschland – Namensnennung – Version 2.0](https://www.govdata.de/dl-de/by-2-0). The transformed JSON retains source links, license, attribution and original file SHA-256 checksums. See [data provenance](../src/data/README.md) for reproduction instructions and limitations.

The departure board respects GTFS calendar exceptions and after-midnight service times. It looks up actual **scheduled** rail trips for the requested Berlin date and time, not live arrivals; future schedules may have changed since publication. The network merges the central station's three names and the two Barmbek names into transfer hubs, averages their published platform coordinates, overlays simplified published GTFS route geometry on OpenFreeMap, and uses median directed running times in the reachability graph. Transfer and waiting times remain modeled; reachability is not a time-specific journey planner.

The **train tracker** uses the current Europe/Berlin time and computes active trips from the same GTFS service calendar, including overnight services and calendar exceptions. Each directional shape is matched to its ordered platform stops; vehicles interpolate by distance along the shape between scheduled departure and arrival, remain stationary during published dwell times, and disappear at the end of their scheduled trip. These are estimated positions, not observed vehicles: delays, cancellations, rolling stock and GPS are not available. The map uses Leaflet with standard OpenStreetMap raster tiles; train positions are calculated locally with no additional service or API key. Both tracker datasets are refreshed with the network snapshot.

### Automated refresh (no credentials)

[Refresh open transport data](../.github/workflows/refresh-data.yml) runs at 04:17 UTC every Monday and Thursday, and can be run manually from GitHub Actions. It queries Hamburg's public CKAN catalogue and the public Hugging Face archive catalogue, checks release and licensing metadata, verifies the archive SHA-256, imports only changed source files, and runs the app tests before a normal push to `main`. The current deployment remains intact on failures. The workflow never stores nationwide Parquet files or raw GTFS ZIPs in Git; only compact derived data is committed. A changed schema or invalid release fails closed and needs review. The workflow uses the built-in short-lived repository token and a standard GitHub-hosted runner; no paid API or external credentials are required.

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
