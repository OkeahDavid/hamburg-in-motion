import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createApiHandler } from "./dist/server/index.js";

const base = "https://example.test";
const request = (handler, path, body) => handler(new Request(base + path, body === undefined ? {} : {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));
const network=JSON.parse(await readFile("src/data/network.json","utf8"));
const ridership=JSON.parse(await readFile("src/data/ridership.json","utf8"));
const archive=JSON.parse(await readFile("src/data/db-archive.json","utf8"));
const trends=JSON.parse(await readFile("src/data/db-trends.json","utf8"));
const sampleDate=new Date(Date.parse(network.metadata.start)+7*86400000).toISOString().slice(0,10);
const handler = createApiHandler({ now: () => new Date(sampleDate+"T11:00:00Z") });
const tool = (name, args = {}) => request(handler, "/api/tool", { name, arguments: args });

test("frontend bundle and dashboard API", async () => {
  const html = await readFile("dist/client/index.html", "utf8");
  assert.match(html, /Hamburg in Motion/);
  assert.match(html, /Passenger counts/);
  assert.match(html, /src="\/app.js"/);
  assert.ok((await readFile("dist/client/app.js")).length > 10000);
  const stats = await (await tool("get_network_stats")).json();
  assert.equal(stats.count, archive.metadata.selectedDepartures);
  assert.ok(stats.count>10000);
  assert.match(stats.source, /DB historical archive/);
  assert.equal(stats.metadata.month,archive.metadata.month);
  assert.equal(stats.metadata.stations.length,7);
  assert.equal(stats.reported+stats.cancelled,stats.count);
  assert.ok(stats.onTime > 0 && stats.onTime <= 100);
  const reach = await (await tool("get_reachable_stations", { origin: "Bergedorf", minutes: 30 })).json();
  assert.equal(reach.stations[0].station, "Bergedorf");
  assert.ok(reach.stations.length > 1 && reach.stations.every(x => x.minutes <= 30));
  assert.match(reach.source, /GTFS/);
  const line=Object.keys(archive.models).find(l=>archive.models[l].estimates[24+8][1]>=5);
  assert.ok(line);
  const pred = await (await tool("predict_delay", { line, hour: 8, day: 1 })).json();
  assert.equal(pred.available,true);
  assert.ok(Number.isFinite(pred.predictedDelay) && pred.training > pred.test && Number.isFinite(pred.mae));
  assert.equal(pred.holdoutStart,archive.metadata.holdoutStart);
  assert.equal((await (await tool("predict_delay",{line:"U3",hour:8,day:1})).json()).available,false);
  assert.equal((await (await tool("get_line_reliability",{line:"U3"})).json()).available,false);
  assert.equal((await tool("predict_delay", { line: "INVALID", hour: 8, day: 1 })).status, 400);
  assert.equal((await tool("get_network_stats", { unexpected: true })).status, 400);
  assert.equal((await tool("get_reachable_stations", { origin: "__proto__", minutes: 30 })).status, 400);
  assert.equal((await request(handler, "/api/departures?station=Invalid")).status, 400);
  const health = await (await request(handler, "/api/health")).json();
  assert.deepEqual(health,{ok:true,liveEnabled:false,schedule:{validFrom:network.metadata.start,validUntil:network.metadata.end}});
  assert.equal((await tool("get_network_stats", { extra: "x".repeat(66000) })).status, 413);
});

test("published dataset provenance and passenger counts", async () => {
  const summary=await (await tool("get_open_data_summary")).json();
  assert.equal(summary.network.stationCount,Object.keys(network.stations).length);
  assert.ok(summary.network.stationCount>100);
  assert.ok(summary.network.publishedStopNames>=summary.network.stationCount);
  assert.ok(summary.network.lines.includes("S1"));
  assert.ok(summary.network.shapeVariants>100);
  assert.equal(summary.historicalArchive.selectedDepartures,archive.metadata.selectedDepartures);
  const shapes=JSON.parse(await readFile("src/data/rail-shapes.json","utf8"));
  assert.equal(shapes.metadata.sha256,summary.network.sha256);
  assert.deepEqual(Object.keys(shapes.lines).sort(),summary.network.lines.slice().sort());
  const schedules=JSON.parse(await readFile("src/data/schedules.json","utf8"));
  assert.deepEqual(Object.keys(schedules).sort(),summary.network.lines.slice().sort());
  assert.ok(Object.values(shapes.lines).flat().some(path=>path.length>10));
  assert.equal(summary.ridershipRecords,ridership.rows.length);
  assert.match(summary.network.license,/Namensnennung/);
  const counts=await (await tool("get_passenger_counts",{line:"U3",station:"Barmbek"})).json();
  assert.equal(counts.recordCount,1);
  if(ridership.metadata.year===2025) assert.deepEqual(counts.totals,{boardings:33889,alightings:34437});
  assert.equal(counts.metadata.year,ridership.metadata.year);
  assert.match(counts.metadata.coverage,/not unique passengers/);
});

test("scheduled departure board uses the published service calendar", async () => {
  const result=await (await request(handler,"/api/departures?station=Bergedorf")).json();
  assert.equal(result.ok,true);
  assert.equal(result.realTime,false);
  assert.equal(result.requestedDate,sampleDate);
  assert.match(result.requestedTime,/^(12|13):00:00$/);
  assert.ok(result.departures.length>0);
  assert.ok(result.departures.every(r=>network.metadata.lines.includes(r.line)));
  assert.ok(result.departures.every(r=>r.delay===null&&r.estimated===null&&r.secondsUntil>=0&&r.secondsUntil<=10800));
  assert.ok(result.departures.every((r,i)=>!i||r.secondsUntil>=result.departures[i-1].secondsUntil));
  const explicit=await (await tool("get_station_departures",{station:"Bergedorf",date:sampleDate,time:result.requestedTime})).json();
  assert.deepEqual(result.departures,explicit.departures);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:"2027-02-30",time:"12:00"})).status,400);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:"1900-01-01",time:"12:00"})).status,422);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:sampleDate})).status,400);
  const overnight=await (await tool("get_station_departures",{station:"Hauptbahnhof",date:sampleDate,time:"00:00"})).json();
  assert.ok(overnight.departures.some(r=>r.serviceDate===new Date(Date.parse(sampleDate)-86400000).toISOString().slice(0,10)),"GTFS after-midnight services retain previous service date");
});

test("monthly trends preserve real archive history and reconcile with the newest snapshot",async()=>{
  const data=await (await tool("get_monthly_reliability")).json();
  assert.ok(data.months.length>=3);
  assert.deepEqual(data.months.map(m=>m.month),trends.months.map(m=>m.month));
  assert.equal(data.months.at(-1).month,archive.metadata.month);
  assert.equal(data.months.at(-1).count,archive.metadata.selectedDepartures);
  assert.ok(data.months.every(m=>m.count===m.reported+m.cancelled&&m.recordedDays>=20&&m.onTime>0&&m.onTime<=100));
  const latest=await (await tool("get_network_stats")).json();
  assert.equal(data.months.at(-1).onTime,latest.onTime);
  assert.equal(data.months.at(-1).avg,latest.avg);
  const line=await (await tool("get_monthly_reliability",{line:"S7"})).json();
  assert.ok(line.months.every(m=>m.count<=data.months.find(a=>a.month===m.month).count));
});

for (const mode of ["legacy", "modern"]) {
  test("official MCP client: " + mode, async () => {
    const client = new Client({ name: "test-client", version: "1.0.0" }, { versionNegotiation: { mode: mode === "modern" ? { pin: "2026-07-28" } : "legacy" } });
    const transport = new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      fetch: (input, init) => handler(new Request(input, init)),
    });
    try {
      await client.connect(transport);
      assert.equal(client.getProtocolEra(), mode);
      const catalog = await client.listTools();
      assert.equal(catalog.tools.length, 8);
      assert.ok(catalog.tools.every(t => t.annotations?.readOnlyHint));
      const result = await client.callTool({ name: "get_open_data_summary", arguments: {} });
      assert.equal(JSON.parse(result.content[0].text).network.stationCount,network.metadata.stationCount);
      const invalid = await client.callTool({ name: "predict_delay", arguments: { line: "bad", hour: 5, day: 3 } });
      assert.equal(invalid.isError, true);
      const board = await client.callTool({ name: "get_station_departures", arguments: { station: "Bergedorf",date:sampleDate,time:"12:00" } });
      assert.equal(JSON.parse(board.content[0].text).realTime,false);
      assert.ok(JSON.parse(board.content[0].text).departures.length>0);
    } finally { await client.close(); }
  });
}

test("train tracker uses the same GTFS release, service calendar, shape and stop times",async()=>{
  const {createTracker}=await import("./src/services/tracker.js");
  const data=JSON.parse(await readFile("src/data/tracker-trips.json","utf8"));
  const paths=JSON.parse(await readFile("src/data/tracker-paths.json","utf8"));
  const services=JSON.parse(await readFile("src/data/services.json","utf8"));
  assert.equal(data.metadata.sha256,network.metadata.sha256);
  assert.equal(data.metadata.included+data.metadata.omitted,network.metadata.tripTemplates);
  assert.ok(data.metadata.included>=network.metadata.tripTemplates*.97);
  const tracker=createTracker(data,paths,services,network.metadata);
  const now=new Date(sampleDate+"T11:00:00Z");
  const a=tracker.frame(now),b=tracker.frame(new Date(+now+10000));
  assert.equal(a.available,true);
  assert.ok(a.vehicles.length>30);
  assert.ok(new Set(a.vehicles.map(v=>v.line)).size>=6);
  assert.equal(new Set(a.vehicles.map(v=>v.id)).size,a.vehicles.length);
  for(const v of a.vehicles){
    assert.ok(v.lat>53&&v.lat<54.5&&v.lon>8.5&&v.lon<11.5);
    assert.ok(v.progress>=0&&v.progress<=1);
    assert.ok(v.bearing>=0&&v.bearing<360);
    assert.ok(v.stops.every((s,i)=>s.arrival<=s.departure&&(!i||s.arrival>=v.stops[i-1].departure)));
  }
  assert.ok(a.vehicles.some(v=>!v.stopped&&b.vehicles.some(w=>w.id===v.id&&Math.hypot(w.lat-v.lat,w.lon-v.lon)>.00001)));
  assert.equal(tracker.frame(new Date("1900-01-01T12:00Z")).available,false);
  assert.equal(tracker.frame(new Date("1900-01-01T12:00Z")).vehicles.length,0);
  const overnight=tracker.frame(new Date(sampleDate+"T00:00:00+01:00"));
  assert.ok(overnight.vehicles.some(v=>v.serviceDate<overnight.date));
  assert.equal(await readFile("dist/client/tracker-trips.json","utf8"),await readFile("src/data/tracker-trips.json","utf8"));
});

test("tracker holds position during dwell and follows bends rather than straight lines",async()=>{
  const {createTracker}=await import("./src/services/tracker.js");
  const meta={sha256:"test",start:"2027-01-01",end:"2027-01-02"};
  const data={metadata:{sha256:"test",maxEndSeconds:180},patterns:[["U3",0,"C",[0,1,2],[0,1112,1773],[[0,0],[60,90],[150,180]],[[0,0]]]]};
  const tracker=createTracker(data,[[[10,53.55],[10,53.56],[10.01,53.56]]],{days:[[0]],stationNames:["A","B","C"]},meta);
  const start=Date.parse("2026-12-31T23:00:00Z"),get=s=>tracker.frame(new Date(start+s*1000)).vehicles[0];
  const a=get(30),b=get(65),c=get(85),d=get(120);
  assert.equal(a.lon,10);assert.ok(a.lat>53.55&&a.lat<53.56);
  assert.equal(b.stopped,true);assert.equal(c.stopped,true);assert.equal(b.station,"B");
  assert.deepEqual([b.lon,b.lat],[c.lon,c.lat]);
  assert.ok(d.lon>10&&d.lat===53.56);
  assert.equal(get(180),undefined);
  assert.equal(tracker.frame(new Date(start+86400000+30000)).vehicles.length,0);
});
