"""Extract licensed GTFS rail geometry and route colours for the interactive map.

Usage: python scripts/import_rail_shapes.py /path/to/GTFS.zip
Keeps all published variants, simplifying at roughly 15 metres for web display.
The source is HVV; the result retains the same DL-DE/BY 2.0 licence.
"""
import collections, csv, hashlib, io, json, math, re, sys, zipfile
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / 'src/data'

def simplify(pts, tolerance=0.00015):
    if len(pts) <= 2: return pts
    ax,ay=pts[0]; bx,by=pts[-1]; vx=(bx-ax)*0.595; vy=by-ay; norm=vx*vx+vy*vy
    distances=[]
    for x,y in pts[1:-1]:
        dx=(x-ax)*0.595; dy=y-ay
        t=max(0,min(1,(dx*vx+dy*vy)/norm)) if norm else 0
        distances.append((dx-t*vx)**2+(dy-t*vy)**2)
    i=max(range(len(distances)),key=distances.__getitem__)
    if distances[i]<=tolerance*tolerance:return [pts[0],pts[-1]]
    return simplify(pts[:i+2],tolerance)[:-1]+simplify(pts[i+1:],tolerance)

def main(path):
    network=json.loads((OUT/'network.json').read_text())
    with open(path,'rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
    if digest!=network['metadata']['sha256']: raise ValueError('GTFS snapshot must match network.json')
    with zipfile.ZipFile(path) as z:
        def rows(n):
            with z.open(n+'.txt') as f,io.TextIOWrapper(f,encoding='utf-8-sig',newline='') as t:yield from csv.DictReader(t)
        routes={r['route_id']:r for r in rows('routes') if r['route_type'] in ('109','402') and re.fullmatch(r'[SU]\d+',r['route_short_name'])}
        colors={r['route_short_name']:'#'+(r['route_text_color'] if r['route_short_name']=='U3' else r['route_color']).lower() for r in routes.values() if re.fullmatch(r'[0-9A-Fa-f]{6}',r['route_text_color'] if r['route_short_name']=='U3' else r['route_color'])}
        ids=collections.defaultdict(set)
        for t in rows('trips'):
            if t['route_id'] in routes and t.get('shape_id'):ids[t['shape_id']].add(routes[t['route_id']]['route_short_name'])
        points=collections.defaultdict(list)
        for r in rows('shapes'):
            if r['shape_id'] in ids:points[r['shape_id']].append((int(r['shape_pt_sequence']),float(r['shape_pt_lon']),float(r['shape_pt_lat'])))
    lines=collections.defaultdict(list); seen=collections.defaultdict(set)
    for sid,vertices in sorted(points.items()):
        pts=[(x,y) for _,x,y in sorted(vertices)]
        coords=tuple((round(x,5),round(y,5)) for x,y in simplify(pts))
        # Remove duplicate whole trajectories and their reverse equivalents.
        if len(set(coords))<2:continue
        canonical=min(coords,coords[::-1])
        for line in sorted(ids[sid]):
            if canonical in seen[line]:continue
            seen[line].add(canonical);lines[line].append(coords)
    if set(lines)!=set(network['lines']):raise ValueError('Missing route geometry')
    for line, color in colors.items():network['lines'][line]['color']=color
    network['metadata']['shapeVariants']=sum(map(len,lines.values()))
    (OUT/'network.json').write_text(json.dumps(network,ensure_ascii=False,separators=(',',':'))+'\n')
    data={'metadata':{'source':network['metadata']['source'],'url':network['metadata']['url'],'license':network['metadata']['license'],'sha256':digest,'description':'Published GTFS shapes simplified to approximately 17 m; route variants are not necessarily active on the selected date. U3 uses its published yellow text colour.'},'lines':dict(sorted(lines.items()))}
    target=OUT/'rail-shapes.json';target.write_text(json.dumps(data,separators=(',',':'))+'\n');print('Rail shapes:',sum(map(len,lines.values())), 'variants',sum(len(p) for paths in lines.values() for p in paths),'vertices',target.stat().st_size,'bytes',colors)
if __name__=='__main__':main(Path(sys.argv[1]))
