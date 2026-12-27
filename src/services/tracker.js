// Clock-based positions along directional GTFS shapes. No vehicle observations.
const SX=66150,SY=111195,DAY=86400000;
const berlin=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const parts=d=>Object.fromEntries(berlin.formatToParts(d).filter(p=>p.type!=="literal").map(p=>[p.type,+p.value]));
const dateEpoch=d=>{const p=parts(d);return Date.UTC(p.year,p.month-1,p.day)};
// GTFS times are relative to local noon minus 12 hours, including on DST days.
function serviceEpoch(day){const p=parts(new Date(day+12*3600000));return day-(p.hour-12)*3600000}
const dateString=d=>new Date(d).toISOString().slice(0,10);
export function createTracker(data,paths,services,metadata){
  if(data.metadata.sha256!==metadata.sha256)throw Error("Tracker dataset does not match the timetable.");
  const first=Date.parse(metadata.start),last=Date.parse(metadata.end);
  const calendar=services.days.map(days=>new Set(days));
  const tracks=paths.map(points=>{
    const distance=[0];
    for(let i=1;i<points.length;i++){const [x,y]=points[i], [a,b]=points[i-1];distance.push(distance[i-1]+Math.hypot((x-a)*SX,(y-b)*SY))}
    return {points,distance};
  });
  const pointAt=(shape,d)=>{
    const {points,distance}=tracks[shape],target=Math.max(0,Math.min(distance.at(-1),d));let lo=0,hi=distance.length-1;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(distance[mid]<=target)lo=mid;else hi=mid}
    const a=points[lo],b=points[hi],f=(target-distance[lo])/(distance[hi]-distance[lo]||1);
    return {lon:a[0]+(b[0]-a[0])*f,lat:a[1]+(b[1]-a[1])*f,bearing:(Math.atan2((b[0]-a[0])*SX,(b[1]-a[1])*SY)*180/Math.PI+360)%360};
  };
  let cachedDay=null,runs=[];
  function prepare(day){
    if(cachedDay===day)return;
    cachedDay=day;runs=[];
    // Previous service days can extend beyond midnight; next day may begin
    // slightly early at DST transitions under the GTFS time definition.
    const back=Math.max(1,Math.floor(data.metadata.maxEndSeconds/86400));
    for(let d=day-back*DAY;d<=day+DAY;d+=DAY){
      if(d<first||d>last)continue;
      const serviceDay=(d-first)/DAY,epoch=serviceEpoch(d);
      data.patterns.forEach((p,pi)=>{
        const [line,shape,destination,ss,dist,times,instances]=p;
        instances.forEach(([service,start],ri)=>{
          if(!calendar[service].has(serviceDay))return;
          const begin=epoch+start*1000,end=begin+times.at(-1)[1]*1000;
          runs.push({id:dateString(d)+":"+pi+":"+ri,line,shape,destination,ss,dist,times,begin,end,serviceDate:dateString(d)});
        });
      });
    }
  }
  function frame(now=new Date()){
    const t=+now;if(!Number.isFinite(t))throw Error("Invalid observation time.");
    const day=dateEpoch(now);prepare(day);
    const vehicles=[];
    for(const run of runs){
      if(t<run.begin||t>=run.end)continue;
      const seconds=(t-run.begin)/1000,{times,dist,ss}=run;
      let i=0;while(i+1<times.length&&seconds>=times[i+1][0])i++;
      const stopped=seconds<times[i][1]||i===times.length-1;
      const next=Math.min(i+1,times.length-1);
      const ratio=stopped?0:Math.min(1,Math.max(0,(seconds-times[i][1])/(times[next][0]-times[i][1]||1)));
      const distance=dist[i]+(dist[next]-dist[i])*ratio;
      vehicles.push({...pointAt(run.shape,distance),id:run.id,line:run.line,shape:run.shape,destination:run.destination,serviceDate:run.serviceDate,stopped,index:i,nextIndex:stopped?i:next,station:services.stationNames[ss[i]],nextStation:services.stationNames[ss[stopped?i:next]],nextArrival:run.begin+times[stopped?i:next][0]*1000,nextDeparture:run.begin+times[stopped?i:next][1]*1000,origin:services.stationNames[ss[0]],terminal:services.stationNames[ss.at(-1)],end:run.begin+times.at(-1)[0]*1000,progress:dist.at(-1)>dist[0]?(distance-dist[0])/(dist.at(-1)-dist[0]):0,stops:ss.map((s,j)=>({name:services.stationNames[s],arrival:run.begin+times[j][0]*1000,departure:run.begin+times[j][1]*1000}))});
    }
    return {date:dateString(day),available:day>=first&&day<=last||vehicles.length>0,vehicles};
  }
  return {frame,paths};
}
