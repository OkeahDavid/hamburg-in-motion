import archive from "../data/db-archive.json";
export const archiveMetadata = archive.metadata;
export const archiveLines = Object.keys(archive.models);
export const archiveSource = "DB historical archive — selected Hamburg S-Bahn departures (CC BY 4.0)";
type Group = [string,number,string,number,number,number,number,number];
const groups = archive.groups as Group[];
export function archiveGroups(line="all",days=99999) {
  const dates=[...new Set(groups.map(g=>g[0]))].sort();
  const start=dates[Math.max(0,dates.length-days)] ?? archiveMetadata.start;
  return groups.filter(g=>(line==="all"||g[2]===line)&&g[0]>=start);
}
function aggregate(rows: Group[]) {
  const [count,cancelled,reported,onTime,delay]=rows.reduce<number[]>((s,r)=>s.map((v,i)=>v+Number(r[i+3])),[0,0,0,0,0]);
  return {count,cancelled,reported,onTime:reported?Math.round(onTime/reported*1000)/10:null,avg:reported?Math.round(delay/reported*10)/10:null};
}
export function archiveAnalytics(line="all",days=99999) {
  const rows=archiveGroups(line,days);
  return {...aggregate(rows),lines:archiveMetadata.lines.map(line=>({line,...aggregate(rows.filter(g=>g[2]===line))})),days:[...new Set(rows.map(g=>g[0]))].sort().map(date=>({date,...aggregate(rows.filter(g=>g[0]===date))})),hours:Array.from({length:24},(_,hour)=>({hour,...aggregate(rows.filter(g=>g[1]===hour))})).filter(g=>g.count)};
}
export function archivePredict(line:string,hour:number,day:number) {
  const model=archive.models[line as keyof typeof archive.models];
  if(!model || !Number.isInteger(day)||day<0||day>6||!Number.isInteger(hour)||hour<0||hour>23) return {available:false,reason:"No historical prediction model for this selection",source:archiveSource,line,hour,day,metadata:archiveMetadata};
  const [predictedDelay,sampleCount]=model.estimates[day*24+hour];
  const evaluation={mae:model.mae,baselineMae:model.baselineMae,training:model.training,test:model.test,sampleCount,holdoutStart:archiveMetadata.holdoutStart};
  if(sampleCount<5)return {available:false,reason:"Fewer than five reported departures in this weekday/hour bucket",source:archiveSource,line,hour,day,...evaluation};
  return {available:true,source:archiveSource,line,hour,day,predictedDelay:Math.round(predictedDelay*10)/10,...evaluation,baselineBetter:model.baselineMae<model.mae};
}
