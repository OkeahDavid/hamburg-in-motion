# Open-data provenance

The HVV timetable, network, shape, train tracker and ridership JSON files are derivatives of the following public datasets. They are licensed under **Datenlizenz Deutschland – Namensnennung – Version 2.0**, not the repository's MIT source-code license. License: https://www.govdata.de/dl-de/by-2-0.

| Dataset | Required attribution | Source |
|---|---|---|
| HVV GTFS, 22 Dec 2026 through 11 Dec 2027 | Hamburger Verkehrsverbund GmbH | [Transparenzportal Hamburg](https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-dezember-2026-bis-dezember-2027) |
| HVV passenger counts 2025 | Freie und Hansestadt Hamburg | [Transparenzportal Hamburg](https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025) |

Changes: filtered GTFS to S-Bahn and U-Bahn, grouped central transfer hubs, averaged platform coordinates, reduced trip patterns into compact schedule and service indices, calculated median directional adjacent-stop travel times, used modeled headways for approximate reachability. Extracted the rail passenger-count spreadsheets, summed directional boardings and alightings and combined the U3 Barmbek rows as instructed. Route coordinates from GTFS shapes are simplified to approximately 17 m and deduplicated; U3 uses its published yellow text colour. No raw passenger identities are included.

The original file checksums and dataset identifiers are stored in `network.json` and `ridership.json`.

## Rebuild the snapshots

Download the original ZIP and S-Bahn/U-Bahn XLSX files linked on the source pages. Then run:

```bash
python -m pip install openpyxl
python scripts/import_open_data.py \
  --gtfs /path/to/GTFS.zip \
  --s-bahn /path/to/S-Bahn-2025.xlsx \
  --u-bahn /path/to/U-Bahn-2025.xlsx
python scripts/import_rail_shapes.py /path/to/GTFS.zip
python scripts/import_tracker.py /path/to/GTFS.zip
npm test
```

The checked-in derived files make builds deterministic. The latest source URLs, dates and checksums are authoritative in each JSON metadata object. The scheduled workflow uses `scripts/refresh_data.py` to discover and validate releases, and only commits changed derivatives. If a replacement dataset changes schema, line labels or date validity, review the importer, schedule imports, tests and documentation before publishing. The published rail graph uses modeled wait/transfer durations and a union of published service variants (not necessarily every variant on any given day). Passenger figures are published average weekdays in 2025 and coverage is limited to the reported rows; S2 uses data through August 2025. They must not be interpreted as unique passengers, live crowding or delay statistics. Schedule times are local Berlin wall-clock times; around daylight-saving transitions they do not distinguish ambiguous repeated clock times.

## Train tracker

`tracker-paths.json` contains deduplicated **directional** simplified GTFS shapes; `tracker-trips.json` contains compact trip patterns linking a shape to station indices, along-shape platform distances (metres), arrival/departure offsets and service-index/start-time pairs. Platform coordinates are projected monotonically onto the route to preserve travel direction, including loops. The importer refuses a mismatched source checksum and rejects imports below 97% trip coverage; the current release matches all 9,998 trip templates. Positions are derived from scheduled times and route geometry (constant speed between stops); they are not GPS, actual departures, delays, cancellations or specific rolling-stock assignments. Clock conversion follows GTFS local noon minus 12 hours. Both derivatives are covered by the same HVV attribution and licence above.

## Historical DB archive

`db-archive.json` is a derivative of [piebro/deutsche-bahn-data](https://huggingface.co/datasets/piebro/deutsche-bahn-data), CC BY 4.0, attribution **Deutsche Bahn / Piet Brömmel**. November 2026, seven selected station IDs; source checksum, exact dates and exclusions are embedded in metadata. The published file stores additive departure aggregates (date, planned hour, archive line label, record count, cancellations, reported non-cancelled, fewer than three minutes late, sum of nonnegative reported lateness), plus per-line precomputed ridge-model estimates and chronological validation metrics. It does not contain raw nationwide records. See [data sources and methodology](../../docs/data.md#historical-db-archive-no-credentials) for the limits of reported times and incomplete coverage.

```bash
python -m pip install pyarrow numpy
python scripts/import_db_archive.py data-2026-11.parquet --month 2026-11
```

`db-trends.json` retains per-month per-line additive aggregates and source checksums across releases using the same seven-station selection. The latest-month full aggregate and model remain in `db-archive.json`. The original monthly Parquet release is publicly downloadable; no credentials required. Model estimates are evaluated against a training-mean baseline and are unavailable where coverage is too thin. The application does not pretend the sample is official network-wide reliability.
