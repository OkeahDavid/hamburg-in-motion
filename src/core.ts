/* Shared, dependency-free transit model. Approximate coordinates and travel-time graph, not an official network. */
export const STATIONS: Record<string, [number, number]> = {
 "Altona":[9.935,53.552],"Bahrenfeld":[9.909,53.56],"Othmarschen":[9.885,53.56],"Blankenese":[9.814,53.564],
 "Holstenstraße":[9.949,53.561],"Sternschanze":[9.966,53.563],"Dammtor":[9.989,53.561],"Hauptbahnhof":[10.006,53.552],"Berliner Tor":[10.024,53.553],"Landwehr":[10.036,53.561],"Hasselbrook":[10.057,53.566],"Wandsbeker Chaussee":[10.061,53.571],"Barmbek":[10.044,53.587],"Ohlsdorf":[10.031,53.62],"Airport":[10.007,53.633],"Poppenbüttel":[10.093,53.652],
 "Jungfernstieg":[9.993,53.553],"Stadthausbrücke":[9.983,53.549],"Landungsbrücken":[9.969,53.546],"Reeperbahn":[9.955,53.55],
 "Rothenburgsort":[10.045,53.535],"Tiefstack":[10.08,53.527],"Billwerder-Moorfleet":[10.096,53.515],"Mittlerer Landweg":[10.13,53.506],"Allermöhe":[10.158,53.49],"Nettelnburg":[10.18,53.487],"Bergedorf":[10.207,53.489],"Reinbek":[10.25,53.51],"Aumühle":[10.315,53.528],
 "Hammerbrook":[10.023,53.541],"Veddel":[10.017,53.522],"Wilhelmsburg":[10.007,53.498],"Harburg":[9.991,53.456],"Harburg Rathaus":[9.98,53.46],"Heimfeld":[9.96,53.461],"Neugraben":[9.853,53.474],
 "Kellinghusenstraße":[9.991,53.588],"Eppendorfer Baum":[9.983,53.582],"Hoheluftbrücke":[9.976,53.575],"Schlump":[9.97,53.573],"Eimsbüttel":[9.951,53.58],"Hagenbecks Tierpark":[9.936,53.593],"Niendorf Markt":[9.952,53.62],
 "Steinstraße":[10.005,53.548],"Meßberg":[10.001,53.546],"Rödingsmarkt":[9.987,53.547],"Baumwall":[9.98,53.544],"St. Pauli":[9.97,53.55],"Feldstraße":[9.971,53.557],
 "Lübecker Straße":[10.028,53.559],"Uhlandstraße":[10.03,53.567],"Mundsburg":[10.027,53.571],"Hamburger Straße":[10.038,53.575],"Dehnhaide":[10.041,53.582],
 "Wartenau":[10.038,53.565],"Ritterstraße":[10.05,53.568],"Wandsbek Markt":[10.069,53.572],"Alter Teichweg":[10.064,53.588],"Farmsen":[10.119,53.606],"Volksdorf":[10.162,53.649],
 "Hafencity Universität":[10.011,53.54],"Überseequartier":[9.998,53.541],"Elbbrücken":[10.025,53.535],"Horner Rennbahn":[10.086,53.554],"Billstedt":[10.104,53.54],
 "Langenfelde":[9.939,53.579],"Stellingen":[9.918,53.589],"Eidelstedt":[9.894,53.599],"Elbgaustraße":[9.891,53.61]
};
export const LINES: Record<string, {color: string; headway: number; paths: string[][]}> = {
 S1:{color:"#43c78a",headway:10,paths:[["Blankenese","Othmarschen","Bahrenfeld","Altona","Reeperbahn","Landungsbrücken","Stadthausbrücke","Jungfernstieg","Hauptbahnhof","Berliner Tor","Landwehr","Hasselbrook","Wandsbeker Chaussee","Barmbek","Ohlsdorf","Airport"],["Ohlsdorf","Poppenbüttel"]]},
 S2:{color:"#e06b69",headway:10,paths:[["Altona","Holstenstraße","Sternschanze","Dammtor","Hauptbahnhof","Berliner Tor","Rothenburgsort","Tiefstack","Billwerder-Moorfleet","Mittlerer Landweg","Allermöhe","Nettelnburg","Bergedorf","Reinbek","Aumühle"]]},
 S3:{color:"#ad8df4",headway:10,paths:[["Elbgaustraße","Eidelstedt","Stellingen","Langenfelde","Holstenstraße","Altona","Reeperbahn","Landungsbrücken","Stadthausbrücke","Jungfernstieg","Hauptbahnhof","Hammerbrook","Elbbrücken","Veddel","Wilhelmsburg","Harburg","Harburg Rathaus","Heimfeld","Neugraben"]]},
 U1:{color:"#5e99f5",headway:10,paths:[["Ohlsdorf","Lattenkamp","Hudtwalckerstraße","Kellinghusenstraße","Klosterstern","Hallerstraße","Stephansplatz","Jungfernstieg","Meßberg","Steinstraße","Hauptbahnhof","Lübecker Straße","Wartenau","Ritterstraße","Wandsbeker Chaussee","Wandsbek Markt","Alter Teichweg","Farmsen","Volksdorf"]]},
 U2:{color:"#f17083",headway:5,paths:[["Niendorf Markt","Hagenbecks Tierpark","Lutterothstraße","Osterstraße","Emilienstraße","Schlump","Messehallen","Jungfernstieg","Hauptbahnhof","Berliner Tor","Horner Rennbahn","Billstedt"]]},
 U3:{color:"#f5c46b",headway:5,paths:[["Barmbek","Dehnhaide","Hamburger Straße","Mundsburg","Uhlandstraße","Lübecker Straße","Berliner Tor","Hauptbahnhof","Mönckebergstraße","Rathaus","Rödingsmarkt","Baumwall","Landungsbrücken","St. Pauli","Feldstraße","Sternschanze","Schlump","Hoheluftbrücke","Eppendorfer Baum","Kellinghusenstraße","Sierichstraße","Borgweg","Saarlandstraße","Barmbek"]]},
 U4:{color:"#55d3d5",headway:10,paths:[["Elbbrücken","Hafencity Universität","Überseequartier","Jungfernstieg","Hauptbahnhof","Berliner Tor","Horner Rennbahn","Billstedt"]]}
};
Object.assign(STATIONS,{"Lattenkamp":[9.996,53.599],"Hudtwalckerstraße":[9.996,53.594],"Klosterstern":[9.988,53.583],"Hallerstraße":[9.988,53.575],"Lutterothstraße":[9.943,53.582],"Osterstraße":[9.952,53.576],"Emilienstraße":[9.959,53.572],"Sierichstraße":[10.006,53.59],"Borgweg":[10.015,53.59],"Saarlandstraße":[10.031,53.59],"Stephansplatz":[9.989,53.558],"Messehallen":[9.979,53.559],"Mönckebergstraße":[10.001,53.55],"Rathaus":[9.993,53.55]});
// Selected graph only; travel times estimated from distance with a minimum dwell allowance.
export const lineNames=Object.keys(LINES), stationNames=Object.keys(STATIONS).sort((a,b)=>a.localeCompare(b,"de"));
const distKm=(a: string,b: string)=>Math.hypot((STATIONS[a][0]-STATIONS[b][0])*66,(STATIONS[a][1]-STATIONS[b][1])*111);
export const edges: Record<string, {to: string; line: string; minutes: number}[]> = {};for(const [line,l] of Object.entries(LINES))for(const path of l.paths)for(let i=1;i<path.length;i++){
 const a=path[i-1],b=path[i],minutes=Math.max(2,Math.round(distKm(a,b)*(line[0]==="S"?1.5:2)+1));
 (edges[a]??=[]).push({to:b,line,minutes});(edges[b]??=[]).push({to:a,line,minutes});
}
export function reach(origin: string,max=60){
 if(!Object.hasOwn(STATIONS,origin))throw Error("Unknown station");const best=new Map([[origin+"|",{station:origin,line:"",minutes:0,route:[origin]}]]),queue=[...best.values()],stations: Record<string, {station: string; line: string; minutes: number; route: string[]}> = {};
 while(queue.length){queue.sort((a,b)=>a.minutes-b.minutes);const s=queue.shift()!,key=s.station+"|"+s.line;if(best.get(key)!==s)continue;
 if(!stations[s.station]||stations[s.station].minutes>s.minutes)stations[s.station]=s;
 for(const e of edges[s.station]||[]){const minutes=s.minutes+e.minutes+(s.line===e.line?0:LINES[e.line].headway/2+(s.line?3:0)); if(minutes>max)continue;const k=e.to+"|"+e.line;if(!best.has(k)||best.get(k)!.minutes>minutes){const x={station:e.to,line:e.line,minutes,route:[...s.route,e.to]};best.set(k,x);queue.push(x);}}
 }return Object.values(stations).sort((a,b)=>a.minutes-b.minutes);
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
