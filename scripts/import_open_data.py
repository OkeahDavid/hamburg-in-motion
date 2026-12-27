"""Generate compact, reproducible rail snapshots from official Hamburg open data.

Usage: python scripts/import_open_data.py --gtfs path.zip --s-bahn path.xlsx --u-bahn path.xlsx
Requires openpyxl for the XLSX inputs. The app builds from checked-in derived data;
no data downloads or credentials are required during deployment.
"""
import argparse
import collections
import csv
import datetime as dt
import hashlib
import io
import json
import re
import statistics
import zipfile
from pathlib import Path

import openpyxl

OUT = Path(__file__).resolve().parents[1] / "src/data"
GTFS_URL = "https://suche.transparenz.hamburg.de/dataset/hvv-fahrplandaten-gtfs-aktueller-november-2026-bis-dezember-2027"
RIDERSHIP_URL = "https://suche.transparenz.hamburg.de/dataset/hvv-fahrgastzahlen-2025"
COLORS = {"S1":"#43c78a","S2":"#e06b69","S3":"#ad8df4","S5":"#43a5db","S7":"#e6a14e","U1":"#5e99f5","U2":"#f17083","U3":"#f5c46b","U4":"#55d3d5"}
# Preserve familiar names for existing links, and group the central station's
# S-Bahn and two U-Bahn platforms as a transfer hub in the schematic model.
ALIASES = {"Hamburg Hbf":"Hauptbahnhof","Hauptbahnhof Nord":"Hauptbahnhof","Hauptbahnhof Süd":"Hauptbahnhof","Hamburg Airport (Flughafen)":"Airport","Barmbek(2)":"Barmbek","St.Pauli":"St. Pauli","Dammtor (Messe/CCH)":"Dammtor"}

def day(s):
    return dt.datetime.strptime(s, "%Y%m%d").date()

def seconds(s):
    h,m,sec = map(int,s.split(":"))
    return h*3600 + m*60 + sec

def dump(name, data):
    path = OUT / name
    # Stable compact UTF-8 data with a final newline, convenient for Git.
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    print(f"{name}: {path.stat().st_size:,} bytes")

def digest(path):
    with open(path,"rb") as f: return hashlib.file_digest(f,"sha256").hexdigest()

def compile_gtfs(path, source_url=GTFS_URL, published=None):
    with zipfile.ZipFile(path) as z:
        def rows(name):
            with z.open(name+".txt") as raw, io.TextIOWrapper(raw,encoding="utf-8-sig",newline="") as text:
                yield from csv.DictReader(text)
        feed = next(rows("feed_info"))
        start, end = day(feed["feed_start_date"]),day(feed["feed_end_date"])
        routes = {r["route_id"]:r["route_short_name"] for r in rows("routes")
                  if r["route_type"] in ("109","402") and re.fullmatch(r"[SU]\d+",r["route_short_name"])}
        trips = {t["trip_id"]:t for t in rows("trips") if t["route_id"] in routes}
        service_ids = sorted({t["service_id"] for t in trips.values()})
        service_index = {s:i for i,s in enumerate(service_ids)}
        calendars = {s:set() for s in service_ids}
        for c in rows("calendar"):
            if c["service_id"] not in calendars: continue
            d=day(c["start_date"]); last=day(c["end_date"])
            while d<=last:
                if c[("monday","tuesday","wednesday","thursday","friday","saturday","sunday")[d.weekday()]]=="1":
                    calendars[c["service_id"]].add((d-start).days)
                d+=dt.timedelta(days=1)
        for c in rows("calendar_dates"):
            if c["service_id"] in calendars:
                n=(day(c["date"])-start).days
                if c["exception_type"]=="1": calendars[c["service_id"]].add(n)
                elif c["exception_type"]=="2": calendars[c["service_id"]].discard(n)
        used = collections.defaultdict(list)
        stopids=set()
        for row in rows("stop_times"):
            if row["trip_id"] in trips:
                used[row["trip_id"]].append(row)
                stopids.add(row["stop_id"])
        stopinfo={s["stop_id"]:s for s in rows("stops") if s["stop_id"] in stopids}
    points=collections.defaultdict(list)
    for s in stopinfo.values():
        points[ALIASES.get(s["stop_name"],s["stop_name"])].append((float(s["stop_lon"]),float(s["stop_lat"])))
    stations=sorted(points)
    station_index={name:i for i,name in enumerate(stations)}
    coords={name:[round(statistics.mean(p[i] for p in points[name]),6) for i in range(2)] for name in stations}
    patterns=collections.defaultdict(lambda: collections.defaultdict(list))
    # Median scheduled travel time for adjacent station pairs, by direction.
    times=collections.defaultdict(list)
    line_edges=collections.defaultdict(set)
    max_departure=0
    for tid,t in trips.items():
        sid=t["service_id"]
        if not calendars[sid] or not used[tid]: continue
        stops=sorted(used[tid],key=lambda x:int(x["stop_sequence"]))
        route=routes[t["route_id"]]; origin=seconds(stops[0]["departure_time"])
        ss=[station_index[ALIASES.get(stopinfo[s["stop_id"]]["stop_name"],stopinfo[s["stop_id"]]["stop_name"])] for s in stops]
        offsets=[seconds(s["departure_time"])-origin for s in stops]
        # Capture stop-specific destination overrides and pickup restriction.
        pickup=[i for i,s in enumerate(stops) if s["pickup_type"]!="1" and i<len(stops)-1]
        dest_overrides=tuple((i,s["stop_headsign"]) for i,s in enumerate(stops) if s["stop_headsign"])
        key=(t["trip_headsign"] or stations[ss[-1]], tuple(ss), tuple(offsets), tuple(pickup), dest_overrides)
        patterns[route][key].append((service_index[sid],origin))
        max_departure=max(max_departure,origin+offsets[-1])
        for i in range(1,len(ss)):
            if ss[i-1]==ss[i]: continue
            sec=seconds(stops[i]["arrival_time"])-seconds(stops[i-1]["departure_time"])
            if sec>0:
                times[(route,ss[i-1],ss[i])].append(sec)
                line_edges[route].add(tuple(sorted((ss[i-1],ss[i]))))
    lines={line:{"color":COLORS.get(line,"#90a4ae"),"headway":5 if line.startswith("U") else 10,
                 "paths":[[stations[a],stations[b]] for a,b in sorted(line_edges[line])]}
           for line in sorted(patterns)}
    edges=[[stations[a],stations[b],line,max(0.5,round(statistics.median(v)/60,1))]
           for (line,a,b),v in sorted(times.items())]
    metadata={"source":"Hamburger Verkehrsverbund GmbH","url":source_url,"published":published or start.isoformat(),"license":"Datenlizenz Deutschland – Namensnennung – Version 2.0","licenseUrl":"https://www.govdata.de/dl-de/by-2-0","start":start.isoformat(),"end":end.isoformat(),"version":feed["feed_version"],"sha256":digest(path),"publishedStopNames":len({s["stop_name"] for s in stopinfo.values()}),"stationCount":len(stations),"lines":list(lines),"tripTemplates":sum(len(runs) for groups in patterns.values() for runs in groups.values()),"maxDepartureSeconds":max_departure}
    dump("network.json",{"metadata":metadata,"stations":coords,"lines":lines,"edges":edges})
    dump("services.json",{"stationNames":stations,"days":[sorted(calendars[s]) for s in service_ids]})
    dump("schedules.json",{line:[[dest,list(ss),list(offsets),list(pickups),list(overrides),sorted(runs)] for (dest,ss,offsets,pickups,overrides),runs in sorted(groups.items())] for line,groups in sorted(patterns.items())})

def compile_ridership(files, source_url=RIDERSHIP_URL, year=2025, published=None):
    entries=[]
    for f in files:
        ws=openpyxl.load_workbook(f,read_only=True,data_only=True).active
        line=None
        for row in ws.values:
            name=row[0]
            if not isinstance(name,str): continue
            if name.startswith("Linie:"):
                line=name.split(":")[1].strip().rstrip("*")
                continue
            if not line or len(row)<5 or not all(isinstance(v,(int,float)) and not isinstance(v,bool) for v in row[1:5]): continue
            # Workbook provides directional boarding/alighting values. Combine
            # both directions, including both U3 Barmbek rows as instructed.
            station=name.rstrip("*").strip()
            entries.append((line,station,int(row[1]+row[3]),int(row[2]+row[4])))
    totals=collections.defaultdict(lambda:[0,0])
    for line,station,b,a in entries:
        totals[(line,station)][0]+=b; totals[(line,station)][1]+=a
    if not totals or len(totals)<100: raise ValueError("Incomplete passenger-count spreadsheet or changed schema")
    dump("ridership.json",{"metadata":{"source":"Freie und Hansestadt Hamburg","publisher":"Hamburger Verkehrsverbund GmbH","url":source_url,"published":published or "2026-06-02","license":"Datenlizenz Deutschland – Namensnennung – Version 2.0","licenseUrl":"https://www.govdata.de/dl-de/by-2-0","year":year,"period":"Average weekday (Monday–Friday)"+("; S2 uses the period through August 2025 only" if year==2025 else ""),"coverage":"Published rail station/line rows, extrapolated from automated passenger counts; not unique passengers or live occupancy. U3 Barmbek rows combined per source.","sha256":{f.name:digest(f) for f in files}},"rows":[{"line":line,"station":station,"boardings":b,"alightings":a} for (line,station),(b,a) in sorted(totals.items())]})

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--gtfs",type=Path,required=True)
    p.add_argument("--s-bahn",type=Path,required=True)
    p.add_argument("--u-bahn",type=Path,required=True)
    a=p.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    compile_gtfs(a.gtfs)
    compile_ridership([a.s_bahn,a.u_bahn])
