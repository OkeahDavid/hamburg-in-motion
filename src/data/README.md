# Open-data provenance

All JSON files in this directory are derivatives of the following public datasets. They are licensed under **Datenlizenz Deutschland – Namensnennung – Version 2.0**, not the repository's MIT source-code license. License: https://www.govdata.de/dl-de/by-2-0.

| Dataset | Required attribution | Source |
|---|---|---|
| HVV GTFS, 20 Nov 2026 through 11 Dec 2027 | Hamburger Verkehrsverbund GmbH | [Transparenzportal Hamburg](https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-aktueller-november-2026-bis-dezember-2027) |
| HVV passenger counts 2025 | Freie und Hansestadt Hamburg | [Transparenzportal Hamburg](https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025) |

Changes: filtered GTFS to S-Bahn and U-Bahn, grouped central transfer hubs, averaged platform coordinates, reduced trip patterns into compact schedule and service indices, calculated median directional adjacent-stop travel times, used modeled headways for approximate reachability. Extracted the rail passenger-count spreadsheets, summed directional boardings and alightings and combined the U3 Barmbek rows as instructed. No raw passenger identities or historical delay observations are included.

The original file checksums and dataset identifiers are stored in `network.json` and `ridership.json`.

## Rebuild the snapshots

Download the original ZIP and S-Bahn/U-Bahn XLSX files linked on the source pages. Then run:

```bash
python -m pip install openpyxl
python scripts/import_open_data.py \
  --gtfs /path/to/GTFS.zip \
  --s-bahn /path/to/S-Bahn-2025.xlsx \
  --u-bahn /path/to/U-Bahn-2025.xlsx
npm test
```

The checked-in derived files make builds deterministic. If a replacement dataset changes schema, line labels or date validity, review the importer, schedule imports, tests and documentation before publishing. The published rail graph is a schematic: straight connections, modeled wait/transfer durations, and a union of published service variants (not necessarily every variant on any given day). Passenger figures are published average weekdays in 2025 and coverage is limited to the reported rows; S2 uses data through August 2025. They must not be interpreted as unique passengers, live crowding or delay statistics. Schedule times are local Berlin wall-clock times; around daylight-saving transitions they do not distinguish ambiguous repeated clock times.
