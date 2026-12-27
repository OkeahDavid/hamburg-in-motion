import network from "./data/network.json";

export const networkMetadata = network.metadata;
export const STATIONS: Record<string, [number, number]> = network.stations as unknown as Record<string, [number, number]>;
export const LINES: Record<string, {color: string; headway: number; paths: string[][]}> = network.lines;
export const lineNames = Object.keys(LINES);
export const stationNames = Object.keys(STATIONS).sort((a,b)=>a.localeCompare(b,"de"));
export const edges: Record<string, {to: string; line: string; minutes: number}[]> = {};
// Directed adjacency and median scheduled inter-station times from GTFS.
for (const [a,b,line,minutes] of network.edges as unknown as [string,string,string,number][]) {
  (edges[a] ??= []).push({to:b,line,minutes});
}
export function reach(origin: string,max=60){
 if(!Object.hasOwn(STATIONS,origin))throw Error("Unknown station");const best=new Map([[origin+"|",{station:origin,line:"",minutes:0,route:[origin]}]]),queue=[...best.values()],stations: Record<string, {station: string; line: string; minutes: number; route: string[]}> = {};
 while(queue.length){queue.sort((a,b)=>a.minutes-b.minutes);const s=queue.shift()!,key=s.station+"|"+s.line;if(best.get(key)!==s)continue;
 if(!stations[s.station]||stations[s.station].minutes>s.minutes)stations[s.station]=s;
 for(const e of edges[s.station]||[]){const minutes=s.minutes+e.minutes+(s.line===e.line?0:LINES[e.line].headway/2+(s.line?3:0)); if(minutes>max+1e-8)continue;const k=e.to+"|"+e.line;if(!best.has(k)||best.get(k)!.minutes>minutes){const x={station:e.to,line:e.line,minutes,route:[...s.route,e.to]};best.set(k,x);queue.push(x);}}
 }return Object.values(stations).sort((a,b)=>a.minutes-b.minutes).map(x=>({...x,minutes:Math.round(x.minutes*10)/10}));
}
function rng(seed: number){return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}}
export interface TransitRecord { date: string; hour: number; line: string; delay: number; cancelled: boolean }
function demoRecords(): TransitRecord[]{const random=rng(43922),rows=[],base=Date.UTC(2026,11,1);for(let d=0;d<26;d++)for(let h=5;h<24;h++)for(let j=0;j<lineNames.length;j++)for(let n=0;n<3;n++){
 const line=lineNames[j],day=new Date(base+d*864e5).getUTCDay(),rush=h>=7&&h<=9||h>=16&&h<=18,weekend=day===0||day===6,stress=(rush&&!weekend?2.7:0)+(j<3?2.1:0)+(day===1?1.2:0),cancelled=random()<.012+stress*.004;
 const delay=Math.max(0,Math.round((random()-.45)*5+stress+(random()>.91?random()*14:0)));
 rows.push({date:new Date(base+d*864e5).toISOString().slice(0,10),hour:h,line,delay,cancelled});
 }return rows}
export function analytics(rows: TransitRecord[]){const agg=(r: TransitRecord[])=>({count:r.length,onTime:r.length?Math.round(r.filter(x=>!x.cancelled&&x.delay<5).length/r.length*1000)/10:null,avg:r.filter(x=>!x.cancelled).length?Math.round(r.filter(x=>!x.cancelled).reduce((a,b)=>a+b.delay,0)/r.filter(x=>!x.cancelled).length*10)/10:null,cancelled:r.filter(x=>x.cancelled).length});return {...agg(rows),lines:lineNames.map(line=>({line,...agg(rows.filter(r=>r.line===line))})),days:[...new Set(rows.map(r=>r.date))].sort().map(date=>({date,...agg(rows.filter(r=>r.date===date))})),hours:Array.from({length:24},(_,hour)=>({hour,...agg(rows.filter(r=>r.hour===hour))})).filter(x=>x.count)}}
function features(line: string,hour: number,day: number){return [1,...lineNames.map(l=>+(l===line)),+(hour>=7&&hour<=9||hour>=16&&hour<=18),+(day===0||day===6),+(day===1),Math.sin(hour*Math.PI/12),Math.cos(hour*Math.PI/12)]}
export function train(rows: TransitRecord[]){const valid=rows.filter(x=>!x.cancelled).sort((a,b)=>a.date.localeCompare(b.date)||a.hour-b.hour),split=Math.floor(valid.length*.8),tr=valid.slice(0,split),te=valid.slice(split),weights=Array<number>(features("S1",0,0).length).fill(0);
 if(tr.length<20||te.length<5)return null;
 for(let epoch=0;epoch<130;epoch++){let g=weights.map(()=>0);for(const r of tr){const x=features(r.line,r.hour,new Date(r.date+"T12:00Z").getUTCDay()),p=weights.reduce((s,w,i)=>s+w*x[i],0),err=p-r.delay;for(let i=0;i<g.length;i++)g[i]+=err*x[i];}for(let i=0;i<g.length;i++)weights[i]-=.15*(g[i]/tr.length+.003*weights[i]);}
 const estimate=(line: string,hour: number,day: number)=>Math.max(0,weights.reduce((s,w,i)=>s+w*features(line,hour,day)[i],0));
 const baseline=tr.reduce((s,r)=>s+r.delay,0)/tr.length,mae=te.reduce((s,r)=>s+Math.abs(r.delay-estimate(r.line,r.hour,new Date(r.date+"T12:00Z").getUTCDay())),0)/te.length,baseMae=te.reduce((s,r)=>s+Math.abs(r.delay-baseline),0)/te.length;
 return {estimate,mae:Math.round(mae*100)/100,baselineMae:Math.round(baseMae*100)/100,training:tr.length,test:te.length};
}
export const DEMO=demoRecords();
export function predict(line: string,hour: number,day: number,rows=DEMO){if(!lineNames.includes(line)||!Number.isInteger(hour)||hour<0||hour>23||!Number.isInteger(day)||day<0||day>6)throw Error("Invalid line, hour or weekday");const model=train(rows);if(!model)throw Error("Not enough records to train");return {line,hour,day,predictedDelay:Math.round(model.estimate(line,hour,day)*10)/10,mae:model.mae,baselineMae:model.baselineMae,training:model.training,test:model.test}}
export function parseCSV(input: string): TransitRecord[]{let lines=input.trim().replace(/^\uFEFF/,"").split(/\r?\n/);if(lines.shift()?.trim()!=="date,hour,line,delay,cancelled")throw Error("CSV header must be date,hour,line,delay,cancelled");if(lines.length>50000)throw Error("Maximum 50,000 rows");return lines.filter(Boolean).map((s,i)=>{const [date,h,l,d,c,...rest]=s.split(",");const hour=Number(h),delay=Number(d);if(rest.length||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||!lineNames.includes(l)||!Number.isInteger(hour)||hour<0||hour>23||!d?.trim()||!Number.isFinite(delay)||delay<0||!/^(true|false|0|1)$/.test(c))throw Error("Invalid row "+(i+2));return {date,hour,line:l,delay,cancelled:c==="true"||c==="1"}})}
