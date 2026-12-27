"""Build timetable-position estimates from the same licensed HVV GTFS snapshot.

Trip shapes are directional. Project platform coordinates onto their ordered
polyline, retaining arrival/departure times and service IDs. Distances are metres
along the simplified shape, not straight-line distances between stations.
"""
import collections, csv, io, json, math, re, sys, zipfile
from pathlib import Path
from import_open_data import ALIASES, seconds, digest
from import_rail_shapes import simplify

OUT = Path(__file__).resolve().parents[1] / 'src/data'
SCALE_X, SCALE_Y = 66150, 111195  # local projection centred on Hamburg

def segment_lengths(pts):
    ds=[0.]
    for (x,y),(xx,yy) in zip(pts,pts[1:]):
        ds.append(ds[-1]+math.hypot((xx-x)*SCALE_X,(yy-y)*SCALE_Y))
    return ds

def project(pts, locations):
    """Minimum-error monotonically ordered projections, including loop routes."""
    ds=segment_lengths(pts)
    prev=[(0.,0.,[])]
    for x,y in locations:
        candidates=[]
        for i,((ax,ay),(bx,by)) in enumerate(zip(pts,pts[1:])):
            dx,dy=(bx-ax)*SCALE_X,(by-ay)*SCALE_Y
            px,py=(x-ax)*SCALE_X,(y-ay)*SCALE_Y
            norm=dx*dx+dy*dy
            if not norm: continue
            t=max(0,min(1,(px*dx+py*dy)/norm))
            error=math.hypot(px-dx*t,py-dy*t)
            if error>180:continue
            along=ds[i]+t*(ds[i+1]-ds[i])
            choices=[(cost+error**2+0.001*(along-before),path+[along]) for before,cost,path in prev if along>=before-0.01]
            if choices:
                cost,path=min(choices,key=lambda p:p[0])
                candidates.append((along,cost,path))
        if not candidates:return None
        prev=candidates
    return [round(x) for x in min(prev,key=lambda p:p[1])[2]]

def main(path):
    network=json.loads((OUT/'network.json').read_text())
    services=json.loads((OUT/'services.json').read_text())
    meta=network['metadata']
    if digest(path)!=meta['sha256']:raise ValueError('Tracker snapshot must match network.json')
    station_index={name:i for i,name in enumerate(services['stationNames'])}
    with zipfile.ZipFile(path) as z:
        def rows(n):
            with z.open(n+'.txt') as f,io.TextIOWrapper(f,encoding='utf-8-sig',newline='') as t:yield from csv.DictReader(t)
        routes={r['route_id']:r['route_short_name'] for r in rows('routes') if r['route_type'] in ('109','402') and re.fullmatch(r'[SU]\d+',r['route_short_name'])}
        trips={t['trip_id']:t for t in rows('trips') if t['route_id'] in routes}
        service_index={s:i for i,s in enumerate(sorted({t['service_id'] for t in trips.values()}))}
        used=collections.defaultdict(list); stopids=set()
        for row in rows('stop_times'):
            if row['trip_id'] in trips:used[row['trip_id']].append(row);stopids.add(row['stop_id'])
        stops={s['stop_id']:s for s in rows('stops') if s['stop_id'] in stopids}
        shapeids={t['shape_id'] for t in trips.values()}
        shapes=collections.defaultdict(list)
        for r in rows('shapes'):
            if r['shape_id'] in shapeids:shapes[r['shape_id']].append((int(r['shape_pt_sequence']),float(r['shape_pt_lon']),float(r['shape_pt_lat'])))
    paths=[];shape_index={};dedup={}
    for sid,vertices in sorted(shapes.items()):
        pts=tuple((round(x,5),round(y,5)) for x,y in simplify([(x,y) for _,x,y in sorted(vertices)]))
        if len(set(pts))<2:continue
        if pts not in dedup:dedup[pts]=len(paths);paths.append(pts)
        shape_index[sid]=dedup[pts]
    cache={};patterns=collections.defaultdict(list);omitted=0;max_end=0
    for tid,t in trips.items():
        si=service_index[t['service_id']]
        if not services['days'][si] or not used[tid]:continue
        times=sorted(used[tid],key=lambda r:int(r['stop_sequence']))
        ids=tuple(r['stop_id'] for r in times)
        if t['shape_id'] not in shape_index or len(ids)<2:omitted+=1;continue
        shape=shape_index[t['shape_id']]
        key=(shape,ids)
        if key not in cache:cache[key]=project(paths[shape],[(float(stops[s]['stop_lon']),float(stops[s]['stop_lat'])) for s in ids])
        dist=cache[key]
        start=seconds(times[0]['arrival_time'])
        timeline=tuple((seconds(r['arrival_time'])-start,seconds(r['departure_time'])-start) for r in times)
        if dist is None or any(a>b or (i and a<timeline[i-1][1]) for i,(a,b) in enumerate(timeline)):
            omitted+=1;continue
        ss=tuple(station_index[ALIASES.get(stops[s]['stop_name'],stops[s]['stop_name'])] for s in ids)
        line=routes[t['route_id']]
        key=(line,shape,t['trip_headsign'] or services['stationNames'][ss[-1]],ss,tuple(dist),timeline)
        patterns[key].append((si,start))
        max_end=max(max_end,start+timeline[-1][1])
    included=sum(len(v) for v in patterns.values())
    if included<0.97*meta['tripTemplates']:raise ValueError(f'Tracker geometry coverage too low: {included}/{meta["tripTemplates"]}')
    # Metadata and calendar shared with published schedule; keep the two large
    # arrays separate so the tracker can be fetched on demand.
    data={'metadata':{'sha256':meta['sha256'],'source':meta['source'],'license':meta['license'],'start':meta['start'],'end':meta['end'],'included':included,'omitted':omitted,'maxEndSeconds':max_end},'patterns':[[*k,sorted(v)] for k,v in sorted(patterns.items())]}
    for name,value in [('tracker-paths.json',paths),('tracker-trips.json',data)]:
        target=OUT/name;target.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n');print(name,target.stat().st_size)
    print(f'Tracker: {included} trips, {omitted} omitted, {len(patterns)} patterns, {len(paths)} directional shapes')
if __name__=='__main__':main(Path(sys.argv[1]))
