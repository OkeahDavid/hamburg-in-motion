"""Discover and refresh openly licensed Hamburg datasets atomically.

No credentials. Only source catalogues are checked when the data has not changed.
The national source files are temporary; compact derivatives are committed.
Run: python scripts/refresh_data.py [--check-only] [--download-dir PATH].
"""
import argparse
import collections
import datetime as dt
import hashlib
import json
import re
import shutil
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo
import import_db_archive as db
import import_open_data as hvv
import import_rail_shapes as shapes
import import_tracker as tracker

OUT = Path(__file__).resolve().parents[1] / 'src/data'
CKAN = 'https://suche.transparenz.hamburg.de'
GOVDATA = 'https://ckan.govdata.de'
HF = 'https://huggingface.co'
HF_REPO = '/datasets/piebro/deutsche-bahn-data'
HF_PATH = 'monthly_processed_data'
HEADERS = {'User-Agent':'Hamburg-in-Motion/0.3 (open-data refresh)'}
DL_LICENSE = 'dl-de-by-2.0'

def load(p): return json.loads(p.read_text(encoding='utf-8'))
def dump(p, value): p.write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
def get_json(url, attempts=3):
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=15) as response:
                return json.load(response)
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt==attempts-1 or isinstance(error,urllib.error.HTTPError) and error.code<500: raise
            print(f"Catalogue unavailable ({urllib.parse.urlsplit(url).netloc}); retry {attempt+1}/{attempts-1}",flush=True)
            time.sleep(3*(attempt+1))
def download(url, dest, size=None, sha=None):
    if dest.exists() and (size is None or dest.stat().st_size==size) and (sha is None or hvv.digest(dest)==sha):
        return dest
    tmp=dest.with_suffix(dest.suffix+'.part')
    try:
        with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=120) as response, tmp.open('wb') as f:
            shutil.copyfileobj(response,f,1024*1024)
        if size and tmp.stat().st_size!=size: raise ValueError(f'Unexpected file size: {dest.name}')
        if sha and hvv.digest(tmp)!=sha: raise ValueError(f'SHA-256 mismatch: {dest.name}')
        tmp.replace(dest)
    finally:
        tmp.unlink(missing_ok=True)
    return dest

def extras(p): return {r['key']:r['value'] for r in p.get('extras',[])}
def catalogue(q, attempts=3):
    url=CKAN+'/api/3/action/package_search?'+urllib.parse.urlencode({'q':q,'rows':50,'sort':'metadata_modified desc'})
    result=get_json(url,attempts)
    if not result.get('success'): raise ValueError('Hamburg catalogue lookup failed')
    return result['result']['results']
def mirror_package(p):
    # GovData harvests the original Hamburg DCAT metadata. Accept only the
    # Hamburg harvest, official publisher, original link and verified license.
    e=extras(p); resources=p.get('resources',[])
    if e.get('metadata_harvested_portal')!='http://suche.transparenz.hamburg.de/' or e.get('publisher_name')!='Hamburger Verkehrsverbund GmbH' or not resources:
        return None
    if any(r.get('license') not in ('http://dcat-ap.de/def/licenses/dl-by-de/2.0','https://dcat-ap.de/def/licenses/dl-by-de/2.0','http://www.govdata.de/dl-de/by-2-0') for r in resources):return None
    urls=json.loads(e.get('documentation','[]'))
    official_url=next((u for u in urls if urllib.parse.urlsplit(u).netloc=='suche.transparenz.hamburg.de' and urllib.parse.urlsplit(u).path.startswith('/dataset/')),None)
    if not official_url:return None
    name=urllib.parse.urlsplit(official_url).path.rsplit('/',1)[-1]
    converted=[]
    for r in resources:
        ref=urllib.parse.urlsplit(r.get('distribution_ref','')).path
        if not re.fullmatch(r'/dataset/[0-9a-f-]+/resource/[0-9a-f-]+',ref):return None
        converted.append({**r,'id':ref.rsplit('/',1)[-1],'format':r.get('format','').rsplit('/',1)[-1]})
    return {**p,'name':name,'author':'Hamburger Verkehrsverbund GmbH','license_id':DL_LICENSE,'metadata_modified':e.get('modified') or p.get('metadata_modified') or e.get('issued',''),'mirror':True,'resources':converted,'extras':[{'key':k,'value':v} for k,v in {'latestVersion':'true','publishing_date':e.get('issued',''),'temporal_coverage_from':e.get('temporal_start',''),'temporal_coverage_to':e.get('temporal_end','')}.items()]}

def govdata_catalogue(kind,today):
    q='title:"hvv Fahrplandaten (GTFS)" AND title:'+today[:4] if kind=='gtfs' else 'title:"hvv Fahrgastzahlen"'
    url=GOVDATA+'/api/3/action/package_search?'+urllib.parse.urlencode({'q':q,'rows':100})
    results=get_json(url)
    if not results.get('success'):raise ValueError('GovData catalogue lookup failed')
    return [p for raw in results['result']['results'] if (p:=mirror_package(raw))]
def hvv_catalogues(today,mode):
    if mode!='govdata':
        try:
            return catalogue('title:"Fahrplandaten (GTFS)"',attempts=1),catalogue('title:fahrgastzahlen',attempts=1)
        except (urllib.error.URLError,TimeoutError) as error:
            if isinstance(error,urllib.error.HTTPError) and error.code<500:raise
            if mode=='hamburg':raise
            print('Hamburg catalogue unreachable; checking official GovData harvest instead',flush=True)
    return govdata_catalogue('gtfs',today),govdata_catalogue('ridership',today)

def official(p):
    return p.get('author')=='Hamburger Verkehrsverbund GmbH' and p.get('license_id')==DL_LICENSE and extras(p).get('latestVersion')=='true'
def published(p): return extras(p).get('publishing_date','')[:10]
def source_url(p): return CKAN+'/dataset/'+p['name']
def resource(p, format, label=None):
    matches=[r for r in p['resources'] if r.get('format','').upper()==format and (label is None or re.search(label,r.get('name',''),re.I))]
    if len(matches)!=1: raise ValueError(f'Expected exactly one {format} {label or ""}: {p["name"]}')
    r=matches[0]
    if urllib.parse.urlsplit(r['url']).netloc!='daten.transparenz.hamburg.de' or not r['url'].startswith('https://'): raise ValueError('Unexpected HVV download host')
    return r
def choose_gtfs(items,today):
    eligible=[p for p in items if official(p) and re.match(r'^hvv-fahrplandaten-gtfs-',p['name']) and published(p)<=today and extras(p).get('temporal_coverage_from','')[:10]<=today<=extras(p).get('temporal_coverage_to','')[:10]]
    if not eligible: raise ValueError('No currently valid openly licensed HVV timetable found')
    return max(eligible,key=lambda p:(published(p),p['metadata_modified']))
def choose_ridership(items,today):
    eligible=[(int(m[1]),p) for p in items if official(p) and published(p)<=today and (m:=re.fullmatch(r'hvv Fahrgastzahlen (\d{4})',p['title'],re.I))]
    if not eligible: raise ValueError('No openly licensed annual HVV passenger counts found')
    return max(eligible,key=lambda x:(x[0],published(x[1]),x[1]['metadata_modified']))
def archive_files(items, today):
    return {m[1]:x for x in items if (m:=re.fullmatch(r'monthly_processed_data/data-(\d{4}-\d{2})\.parquet',x.get('path',''))) and m[1]<today[:7] and re.fullmatch(r'[0-9a-f]{64}',x.get('lfs',{}).get('oid',''))}

def month_summary(archive):
    by_line=collections.defaultdict(lambda:[0,0,0,0,0])
    for date,hour,line,*counts in archive['groups']:
        for i,v in enumerate(counts): by_line[line][i]+=v
    meta=archive['metadata']
    if sum(v[0] for v in by_line.values())!=meta['selectedDepartures']: raise ValueError('Archive totals disagree')
    return {'month':meta['month'],'sha256':meta['sha256'],'archiveUrl':meta['archiveUrl'],'stationCount':len(meta['stations']),'recordedDays':len({g[0] for g in archive['groups']}),'lines':{line:[round(n,3) for n in values] for line,values in sorted(by_line.items())}}

def main(args):
    today=args.as_of or dt.datetime.now(ZoneInfo('Europe/Berlin')).date().isoformat()
    network=load(OUT/'network.json')['metadata']; passengers=load(OUT/'ridership.json')['metadata']; latest=load(OUT/'db-archive.json')
    trend_path=OUT/'db-trends.json'
    months={m['month']:m for m in load(trend_path)['months']} if trend_path.exists() else {}
    months[latest['metadata']['month']]=month_summary(latest)
    gnew=newrider=False;gtfs=gr=rider=None;missing=[];files={}
    if args.source in ("all","hvv"):
        gtfs_items,rider_items=hvv_catalogues(today,args.catalogue)
        gtfs=choose_gtfs(gtfs_items,today)
        rider_year,rider=choose_ridership(rider_items,today)
        gnew=source_url(gtfs)!=network['url'] or not all((OUT/f).exists() for f in ('tracker-paths.json','tracker-trips.json'))
        # CKAN's GTFS resource "hash" is sometimes just its byte length.
        gr=resource(gtfs,'ZIP')
        gnew=gnew or (network.get('resourceId') is not None and network['resourceId']!=gr['id']) or (not gtfs.get("mirror") and network.get("resourceModified") is not None and network["resourceModified"]!=gr.get("metadata_modified"))
        if published(gtfs)<network.get('published',network['start']) or rider_year<passengers['year']: raise ValueError('Refusing to downgrade release')
        sr,ur=resource(rider,'XLSX',r'S[-_ ]?Bahn'),resource(rider,'XLSX',r'U[-_ ]?Bahn')
        newrider=(rider_year>passengers['year'] or source_url(rider)!=passengers['url'] or {sr.get('hash'),ur.get('hash')}!=set(passengers['sha256'].values()))
        print('HVV:',gtfs['name'],published(gtfs),'update:',gnew)
        print('Passenger counts:',rider_year,'update:',newrider)
    if args.source in ("all","db"):
        info=get_json(HF+"/api"+HF_REPO)
        if info.get("private") or info.get("gated") or info.get("cardData",{}).get("license")!="cc-by-4.0":raise ValueError("DB archive no longer confirmed public under CC BY 4.0")
        files=archive_files(get_json(HF+'/api'+HF_REPO+'/tree/main/'+HF_PATH+'?recursive=false&expand=false'),today)
        if not files or max(files)<latest['metadata']['month']: raise ValueError('Archive catalogue unexpectedly older than bundled data')
        wanted=sorted(set(sorted(files)[-3:])|{m for m in files if m>=min(months)})
        missing=[m for m in wanted if months.get(m,{}).get('sha256')!=files[m]['lfs']['oid']]
        print('Archive: latest',max(files),'months to import:',missing)
    if args.check_only:return
    with tempfile.TemporaryDirectory() as work:
        stage=Path(work)/'data';stage.mkdir()
        cache=args.download_dir or Path(work)/'downloads';cache.mkdir(parents=True,exist_ok=True)
        for f in OUT.glob('*.json'): shutil.copy2(f,stage/f.name)
        hvv.OUT=stage;shapes.OUT=stage;tracker.OUT=stage;db.OUT=stage/'db-archive.json'
        if gnew:
            f=download(gr['url'],cache/Path(urllib.parse.urlsplit(gr['url']).path).name,gr.get('size'))
            hvv.compile_gtfs(f,source_url(gtfs),published(gtfs))
            n=load(stage/'network.json')
            if not n['metadata']['start']<=today<=n['metadata']['end'] or n['metadata']['start']<network['start'] or n['metadata']['stationCount']<100: raise ValueError('Unexpected GTFS coverage')
            n['metadata']['resourceId']=gr['id']
            n['metadata']['resourceModified']=None if gtfs.get('mirror') else gr.get('metadata_modified')
            dump(stage/'network.json',n)
            shapes.main(f)
            tracker.main(f)
        elif gr and not gtfs.get('mirror') and network.get('resourceId')==gr['id'] and not network.get('resourceModified'):
            n=load(stage/'network.json');n['metadata']['resourceModified']=None if gtfs.get('mirror') else gr.get('metadata_modified');dump(stage/'network.json',n)
        if newrider:
            downloads=[download(r['url'],cache/Path(urllib.parse.urlsplit(r['url']).path).name,r.get('size'),r.get('hash') if re.fullmatch(r'[0-9a-f]{64}',r.get('hash','')) else None) for r in [sr,ur]]
            hvv.compile_ridership(downloads,source_url(rider),rider_year,published(rider))
        for month in missing:
            entry=files[month]; file=download(HF+HF_REPO+'/resolve/main/'+entry['path'],cache/Path(entry['path']).name,entry['size'],entry['lfs']['oid'])
            db.OUT=stage/'month-import.json'; db.main(file,month)
            data=load(db.OUT); months[month]=month_summary(data)
            if month>=latest['metadata']['month']:latest=data
            db.OUT.unlink()
        dump(stage/'db-archive.json',latest)
        dump(stage/'db-trends.json',{'metadata':{'source':latest['metadata']['source'],'url':latest['metadata']['url'],'license':latest['metadata']['license'],'licenseUrl':latest['metadata']['licenseUrl'],'stations':latest['metadata']['stations'],'fields':['departures','cancelled','reportedNonCancelled','under3MinLate','sumLatenessMinutes']},'months':[months[m] for m in sorted(months)]})
        # Complete all source validation before altering the working data.
        for f in stage.glob('*.json'):
            if not f.name.startswith('schedule-'): shutil.copy2(f,OUT/f.name)
        if (OUT/'schedules.json').exists():
            for f in OUT.glob('schedule-*.json'): f.unlink()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--catalogue',choices=['auto','hamburg','govdata'],default='auto');p.add_argument('--source',choices=['all','hvv','db'],default='all');p.add_argument('--check-only',action='store_true');p.add_argument('--download-dir',type=Path);p.add_argument('--as-of');main(p.parse_args())
