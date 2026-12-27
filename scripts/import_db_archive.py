"""Import the free CC BY 4.0 Deutsche Bahn archive (piebro/deutsche-bahn-data).

Usage: python scripts/import_db_archive.py data-2026-11.parquet --month 2026-11
Dependencies: pyarrow, numpy. Download monthly_processed_data/data-YYYY-MM.parquet
from https://huggingface.co/datasets/piebro/deutsche-bahn-data (no account/key).
The website serves aggregates and precomputed model outputs, not the national file.
"""
import argparse, collections, datetime as dt, hashlib, json, calendar, math
from pathlib import Path
import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

OUT=Path(__file__).resolve().parents[1]/'src/data'/'db-archive.json'
STATIONS={'08002547':'Hamburg Airport (Flughafen)','08002548':'Hamburg Dammtor','08098549':'Hamburg Hbf','08098553':'Hamburg-Altona','08002554':'Hamburg-Bergedorf','08098147':'Hamburg-Harburg','08002557':'Hamburg-Neugraben'}
COLS=['eva','station_name','train_type','line_number','departure_planned_time','departure_change_time','departure_is_canceled','has_plan_record','is_additional_stop','is_replacement_train','id']
LINES={'S1','S2','S3','S5','S7'}

def features(dow,hour):
 return [1, int(dow in (0,6)),int(7<=hour<=9 or 16<=hour<=18),math.sin(hour*math.pi/12),math.cos(hour*math.pi/12),math.sin(dow*2*math.pi/7),math.cos(dow*2*math.pi/7)]

def main(path,month):
 year,mo=map(int,month.split('-'));start=dt.date(year,mo,1);end=dt.date(year,mo,calendar.monthrange(year,mo)[1]);
 groups=collections.defaultdict(lambda:[0,0,0,0,0]); train_rows=collections.defaultdict(list); seen=set(); raw=0; unknown=0; sample=[]
 p=pq.ParquetFile(path)
 for batch in p.iter_batches(batch_size=200_000,columns=COLS):
  table=pa.Table.from_batches([batch]);mask=pc.and_(pc.equal(table['train_type'],'S'),pc.is_in(table['eva'],value_set=pa.array(list(STATIONS))))
  for r in table.filter(mask).to_pylist():
   raw+=1; line=r['line_number'];line='S'+line if line and line.isdigit() else line
   planned=r['departure_planned_time']; reported=r['departure_change_time']; cancelled=r['departure_is_canceled']
   if line not in LINES or not planned or not (start<=planned.date()<=end) or not r['has_plan_record'] or r['is_additional_stop'] or r['is_replacement_train'] or not r['id'] or r['id'] in seen:continue
   seen.add(r['id']);date=planned.date();hour=planned.hour;key=(date.isoformat(),hour,line)
   if cancelled is None or (not cancelled and reported is None):unknown+=1;continue
   g=groups[key];g[0]+=1
   if cancelled:g[1]+=1;continue
   delay=max(0,(reported-planned).total_seconds()/60);g[2]+=1;g[3]+=int(delay<3);g[4]+=delay
   dow=(date.weekday()+1)%7;train_rows[line].append((date,dow,hour,delay))
   
 dates=sorted({k[0] for k in groups});
 if len(dates)<20 or sum(g[0] for g in groups.values())<10000:raise ValueError("Archive coverage too sparse or schema changed")
 cutoff=dt.date.fromisoformat(dates[max(1,int(len(dates)*.8))]); models={}
 for line, records in sorted(train_rows.items()):
  tr=[r for r in records if r[0]<cutoff];te=[r for r in records if r[0]>=cutoff]
  if len(tr)<100 or len(te)<30:continue
  # Separate line-specific ridge regressions. Evaluate on strictly later days.
  X=np.array([features(d,h) for _,d,h,_ in tr]); y=np.array([v for *_,v in tr]);reg=np.eye(X.shape[1])*len(tr)*.005;reg[0,0]=0
  w=np.linalg.solve(X.T@X+reg,X.T@y)
  def predict(day,hour):return max(0,float(np.dot(features(day,hour),w)))
  mae=float(np.mean([abs(v-predict(d,h)) for _,d,h,v in te]));baseline=float(np.mean([abs(v-y.mean()) for *_,v in te]));counts=collections.Counter((d,h) for _,d,h,_ in records)
  models[line]={'training':len(tr),'test':len(te),'mae':round(mae,2),'baselineMae':round(baseline,2),'estimates':[[round(predict(d,h),2),counts[(d,h)]] for d in range(7) for h in range(24)]}
 with open(path,'rb') as f:sha=hashlib.file_digest(f,'sha256').hexdigest()
 data={'metadata':{'source':'Deutsche Bahn (via Piet Brömmel / piebro)','url':'https://huggingface.co/datasets/piebro/deutsche-bahn-data','archiveUrl':f'https://huggingface.co/datasets/piebro/deutsche-bahn-data/resolve/main/monthly_processed_data/data-{month}.parquet','license':'CC BY 4.0','licenseUrl':'https://creativecommons.org/licenses/by/4.0/','month':month,'start':start.isoformat(),'end':end.isoformat(),'holdoutStart':cutoff.isoformat(),'stations':list(STATIONS.values()),'lines':sorted(train_rows),'sourceStopRecords':raw,'selectedDepartures':sum(g[0] for g in groups.values()),'unknownDepartureRecords':unknown,'sha256':sha,'coverage':'Seven selected DB station IDs, S-Bahn archive line labels. Planned ordinary departures only; extra/replacement services, duplicate stop IDs, non-departure rows and unknown status are excluded. Reported timetable changes are not GPS-confirmed actual times. Archive gaps and line renumbering can bias results. Not an official network-wide punctuality or reliability statistic.'},'groups':[[date,hour,line,*[round(x,3) for x in g]] for (date,hour,line),g in sorted(groups.items())],'models':models}
 OUT.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n');print(data['metadata']);print({l:{k:v for k,v in m.items() if k!='estimates'} for l,m in models.items()});print(OUT.stat().st_size,'bytes',len(groups),'groups')
if __name__=='__main__':
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('archive',type=Path);p.add_argument('--month',required=True);a=p.parse_args();main(a.archive,a.month)
