import { STATIONS, networkMetadata } from "../core.js";
import services from "../data/services.json";
import scheduleS1 from "../data/schedule-S1.json";
import scheduleS2 from "../data/schedule-S2.json";
import scheduleS3 from "../data/schedule-S3.json";
import scheduleS5 from "../data/schedule-S5.json";
import scheduleS7 from "../data/schedule-S7.json";
import scheduleU1 from "../data/schedule-U1.json";
import scheduleU2 from "../data/schedule-U2.json";
import scheduleU3 from "../data/schedule-U3.json";
import scheduleU4 from "../data/schedule-U4.json";
import ridership from "../data/ridership.json";

export class ServiceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export const ridershipMetadata = ridership.metadata;
export const ridershipRows = ridership.rows;
type Pattern = [destination:string, stops:number[], offsets:number[], pickups:number[], overrides:[number,string][], runs:[number,number][]];
const schedules = {S1:scheduleS1,S2:scheduleS2,S3:scheduleS3,S5:scheduleS5,S7:scheduleS7,U1:scheduleU1,U2:scheduleU2,U3:scheduleU3,U4:scheduleU4} as unknown as Record<string,Pattern[]>;
const serviceDays = services.days.map(days=>new Set(days));
const DAY = 86400;
const startDay = Date.parse(networkMetadata.start)/1000/DAY;
const endDay = Date.parse(networkMetadata.end)/1000/DAY;
const berlin = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const dayString = (n:number)=>new Date(n*DAY*1000).toISOString().slice(0,10);
function localNow(now:Date) {
  const values=Object.fromEntries(berlin.formatToParts(now).map(p=>[p.type,p.value]));
  return {date:`${values.year}-${values.month}-${values.day}`,time:`${values.hour}:${values.minute}:${values.second}`};
}
function dateNumber(date:string) {
  const n=Date.parse(date)/1000/DAY;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(n) || dayString(n)!==date) throw new ServiceError("Invalid calendar date",400);
  return n;
}
function clockSeconds(time:string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) throw new ServiceError("Invalid time (use HH:MM)",400);
  const [h,m,s=0]=time.split(":").map(Number);
  return h*3600+m*60+s;
}
function clockText(s:number) {
  const h=Math.floor(s/DAY)===0?Math.floor(s/3600):Math.floor((s%DAY)/3600);
  return String(h).padStart(2,"0")+":"+String(Math.floor(s%3600/60)).padStart(2,"0");
}

export interface BoardArgs {station:string; date?:string; time?:string}
interface Departure {line:string; destination:string; date:string; time:string; serviceDate:string; plannedLocal:string; delay:null; estimated:null; secondsUntil:number}
export function scheduledDepartures(args:BoardArgs, now=new Date()) {
  if (!Object.hasOwn(STATIONS,args.station)) throw new ServiceError("Choose a station in the published rail network",400);
  const current = localNow(now);
  if ((args.date===undefined)!==(args.time===undefined)) throw new ServiceError("Provide both date and time or neither",400);
  const date = args.date ?? current.date;
  const time = args.time ?? current.time;
  const requestedDay = dateNumber(date), requestedTime=clockSeconds(time);
  if (requestedDay<startDay || requestedDay>endDay) throw new ServiceError(`The timetable snapshot is valid ${networkMetadata.start} to ${networkMetadata.end}; choose a date in that period`,422);
  const station = services.stationNames.indexOf(args.station);
  const results:Departure[]=[];
  // GTFS service times can exceed 24:00. Search previous service days and
  // next day for a board crossing midnight, respecting calendar exceptions.
  const window=3*3600;
  const previousDays = Math.ceil(networkMetadata.maxDepartureSeconds/DAY);
  for (const [line,patterns] of Object.entries(schedules)) {
    for (const [destination,stops,offsets,pickups,overrides,runs] of patterns) {
      for (const i of pickups) {
        if (stops[i]!==station) continue;
        for (const [service,first] of runs) {
          for (let d=Math.max(startDay,requestedDay-previousDays);d<=Math.min(endDay,requestedDay+1);d++) {
            if (!serviceDays[service].has(d-startDay)) continue;
            const sec=first+offsets[i];
            const delta=(d-requestedDay)*DAY+sec-requestedTime;
            if (delta<0 || delta>window) continue;
            const departureDay=d+Math.floor(sec/DAY);
            const departureTime=clockText(sec);
            results.push({line,destination:overrides.find(o=>o[0]===i)?.[1]||destination,date:dayString(departureDay),time:departureTime,serviceDate:dayString(d),plannedLocal:dayString(departureDay)+"T"+departureTime,delay:null,estimated:null,secondsUntil:delta});
          }
        }
      }
    }
  }
  results.sort((a,b)=>a.secondsUntil-b.secondsUntil||a.line.localeCompare(b.line)||a.destination.localeCompare(b.destination));
  return {ok:true,source:"HVV open GTFS timetable (scheduled only)",attribution:networkMetadata.source,sourceUrl:networkMetadata.url,license:networkMetadata.license,licenseUrl:networkMetadata.licenseUrl,
    station:args.station,requestedDate:date,requestedTime:time,timeZone:"Europe/Berlin",realTime:false,validFrom:networkMetadata.start,validUntil:networkMetadata.end,windowMinutes:180,
    departures:results.slice(0,12)};
}

export function passengerCounts(args:{line?:string;station?:string}) {
  const rows=ridershipRows.filter(r=>(!args.line||r.line===args.line)&&(!args.station||r.station.toLowerCase()===args.station.toLowerCase()));
  const totals=rows.reduce((s,r)=>({boardings:s.boardings+r.boardings,alightings:s.alightings+r.alightings}),{boardings:0,alightings:0});
  return {metadata:ridershipMetadata,filters:args,recordCount:rows.length,totals,rows:rows.slice().sort((a,b)=>b.boardings+b.alightings-a.boardings-a.alightings)};
}
