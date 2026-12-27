import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createApiHandler } from "./dist/server/index.js";

const base = "https://example.test";
const request = (handler, path, body) => handler(new Request(base + path, body === undefined ? {} : {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));
const handler = createApiHandler({ now: () => new Date("2026-12-27T11:00:00Z") });
const tool = (name, args = {}) => request(handler, "/api/tool", { name, arguments: args });

test("frontend bundle and dashboard API", async () => {
  const html = await readFile("dist/client/index.html", "utf8");
  assert.match(html, /Hamburg in Motion/);
  assert.match(html, /Passenger counts/);
  assert.match(html, /src="\/app.js"/);
  assert.ok((await readFile("dist/client/app.js")).length > 10000);
  const stats = await (await tool("get_network_stats")).json();
  assert.equal(stats.count, 96759);
  assert.match(stats.source, /DB historical archive/);
  assert.equal(stats.metadata.month,"2026-11");
  assert.equal(stats.metadata.stations.length,7);
  assert.equal(stats.reported+stats.cancelled,stats.count);
  assert.ok(stats.onTime > 0 && stats.onTime <= 100);
  const reach = await (await tool("get_reachable_stations", { origin: "Bergedorf", minutes: 30 })).json();
  assert.equal(reach.stations[0].station, "Bergedorf");
  assert.ok(reach.stations.length > 1 && reach.stations.every(x => x.minutes <= 30));
  assert.match(reach.source, /GTFS/);
  const pred = await (await tool("predict_delay", { line: "S7", hour: 8, day: 1 })).json();
  assert.equal(pred.available,true);
  assert.ok(Number.isFinite(pred.predictedDelay) && pred.training > pred.test && Number.isFinite(pred.mae));
  assert.equal(pred.holdoutStart,"2026-11-25");
  assert.equal((await (await tool("predict_delay",{line:"U3",hour:8,day:1})).json()).available,false);
  assert.equal((await (await tool("get_line_reliability",{line:"U3"})).json()).available,false);
  assert.equal((await tool("predict_delay", { line: "INVALID", hour: 8, day: 1 })).status, 400);
  assert.equal((await tool("get_network_stats", { unexpected: true })).status, 400);
  assert.equal((await tool("get_reachable_stations", { origin: "__proto__", minutes: 30 })).status, 400);
  assert.equal((await request(handler, "/api/departures?station=Invalid")).status, 400);
  const health = await (await request(handler, "/api/health")).json();
  assert.deepEqual(health,{ok:true,liveEnabled:false,schedule:{validFrom:"2026-11-20",validUntil:"2027-12-11"}});
  assert.equal((await tool("get_network_stats", { extra: "x".repeat(66000) })).status, 413);
});

test("published dataset provenance and passenger counts", async () => {
  const summary=await (await tool("get_open_data_summary")).json();
  assert.equal(summary.network.stationCount,153);
  assert.equal(summary.network.publishedStopNames,156);
  assert.ok(summary.network.lines.includes("S7"));
  assert.equal(summary.network.shapeVariants,324);
  assert.equal(summary.historicalArchive.selectedDepartures,96759);
  const shapes=JSON.parse(await readFile("src/data/rail-shapes.json","utf8"));
  assert.equal(shapes.metadata.sha256,summary.network.sha256);
  assert.equal(Object.keys(shapes.lines).length,9);
  assert.ok(Object.values(shapes.lines).flat().some(path=>path.length>10));
  assert.equal(summary.ridershipRecords,183);
  assert.match(summary.network.license,/Namensnennung/);
  const counts=await (await tool("get_passenger_counts",{line:"U3",station:"Barmbek"})).json();
  assert.equal(counts.recordCount,1);
  assert.deepEqual(counts.totals,{boardings:33889,alightings:34437});
  assert.equal(counts.metadata.year,2025);
  assert.match(counts.metadata.coverage,/not unique passengers/);
});

test("scheduled departure board uses the published service calendar", async () => {
  const result=await (await request(handler,"/api/departures?station=Bergedorf")).json();
  assert.equal(result.ok,true);
  assert.equal(result.realTime,false);
  assert.equal(result.requestedDate,"2026-12-27");
  assert.equal(result.requestedTime,"12:00:00");
  assert.ok(result.departures.length>0);
  assert.deepEqual(result.departures.slice(0,3).map(r=>[r.line,r.destination,r.secondsUntil]),[["S2","Altona",378],["S2","Aumühle",384],["S2","Altona",978]]);
  assert.ok(result.departures.every(r=>r.delay===null&&r.estimated===null&&r.secondsUntil>=0&&r.secondsUntil<=10800));
  assert.ok(result.departures.every((r,i)=>!i||r.secondsUntil>=result.departures[i-1].secondsUntil));
  const explicit=await (await tool("get_station_departures",{station:"Bergedorf",date:"2026-12-27",time:"12:00"})).json();
  assert.deepEqual(result.departures,explicit.departures);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:"2027-02-30",time:"12:00"})).status,400);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:"2028-01-01",time:"12:00"})).status,422);
  assert.equal((await tool("get_station_departures",{station:"Bergedorf",date:"2026-12-27"})).status,400);
  const overnight=await (await tool("get_station_departures",{station:"Hauptbahnhof",date:"2026-12-27",time:"00:00"})).json();
  assert.ok(overnight.departures.some(r=>r.serviceDate==="2026-12-26"),"GTFS after-midnight services retain previous service date");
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
      assert.equal(catalog.tools.length, 7);
      assert.ok(catalog.tools.every(t => t.annotations?.readOnlyHint));
      const result = await client.callTool({ name: "get_open_data_summary", arguments: {} });
      assert.equal(JSON.parse(result.content[0].text).network.stationCount,153);
      const invalid = await client.callTool({ name: "predict_delay", arguments: { line: "bad", hour: 5, day: 3 } });
      assert.equal(invalid.isError, true);
      const board = await client.callTool({ name: "get_station_departures", arguments: { station: "Bergedorf",date:"2026-12-27",time:"12:00" } });
      assert.equal(JSON.parse(board.content[0].text).realTime,false);
      assert.ok(JSON.parse(board.content[0].text).departures.length>0);
    } finally { await client.close(); }
  });
}
