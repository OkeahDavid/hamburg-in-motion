import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createApiHandler } from "./dist/server/index.js";

const base = "https://example.test";
const request = (handler, path, body) => handler(new Request(base + path, body === undefined ? {} : {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));
const disabled = createApiHandler({ liveEnabled: false });
const tool = (name, args = {}) => request(disabled, "/api/tool", { name, arguments: args });

test("frontend bundle and dashboard API", async () => {
  const html = await readFile("dist/client/index.html", "utf8");
  assert.match(html, /Hamburg in Motion/);
  assert.match(html, /src="\/app.js"/);
  assert.ok((await readFile("dist/client/app.js")).length > 10000);
  const stats = await (await tool("get_network_stats")).json();
  assert.equal(stats.count, 10374);
  assert.match(stats.source, /Synthetic/);
  assert.ok(stats.onTime > 0 && stats.onTime <= 100);
  const reach = await (await tool("get_reachable_stations", { origin: "Bergedorf", minutes: 30 })).json();
  assert.equal(reach.stations[0].station, "Bergedorf");
  assert.ok(reach.stations.length > 1 && reach.stations.every(x => x.minutes <= 30));
  const pred = await (await tool("predict_delay", { line: "S2", hour: 8, day: 1 })).json();
  assert.ok(Number.isFinite(pred.predictedDelay) && pred.training > pred.test && Number.isFinite(pred.mae));
  assert.equal((await tool("predict_delay", { line: "INVALID", hour: 8, day: 1 })).status, 400);
  assert.equal((await tool("get_network_stats", { unexpected: true })).status, 400);
  assert.equal((await tool("get_reachable_stations", { origin: "__proto__", minutes: 30 })).status, 400);
  assert.equal((await request(disabled, "/api/departures?station=Invalid")).status, 400);
  assert.equal((await request(disabled, "/api/departures?station=Bergedorf")).status, 503);
  assert.deepEqual(await (await request(disabled, "/api/health")).json(), { ok: true, liveEnabled: false });
  assert.equal((await tool("get_network_stats", { extra: "x".repeat(66000) })).status, 413);
});

for (const mode of ["legacy", "modern"]) {
  test("official MCP client: " + mode, async () => {
    const client = new Client({ name: "test-client", version: "1.0.0" }, { versionNegotiation: { mode: mode === "modern" ? { pin: "2026-07-28" } : "legacy" } });
    const transport = new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
      fetch: (input, init) => disabled(new Request(input, init)),
    });
    try {
      await client.connect(transport);
      assert.equal(client.getProtocolEra(), mode);
      const catalog = await client.listTools();
      assert.equal(catalog.tools.length, 5);
      assert.ok(catalog.tools.every(t => t.annotations?.readOnlyHint));
      const result = await client.callTool({ name: "get_network_stats", arguments: {} });
      assert.equal(JSON.parse(result.content[0].text).count, 10374);
      const invalid = await client.callTool({ name: "predict_delay", arguments: { line: "bad", hour: 5, day: 3 } });
      assert.equal(invalid.isError, true);
      const live = await client.callTool({ name: "get_station_departures", arguments: { station: "Bergedorf" } });
      assert.equal(live.isError, true);
    } finally { await client.close(); }
  });
}

test("mock HVV adapter, cache, realtime and scheduled records", async () => {
  let calls = 0;
  const handler = createApiHandler({ liveEnabled: true, fetchImpl: async url => {
    calls++;
    return Response.json(String(url).includes("STOPFINDER") ?
      { locations: [{ id: "123", name: "Hamburg Bergedorf" }] } :
      { stopEvents: [
        { departureTimePlanned: "2026-12-27T12:00:00Z", departureTimeEstimated: "2026-12-27T12:07:00Z", transportation: { number: "S2", destination: { name: "Altona" } } },
        { departureTimePlanned: "2026-12-27T12:10:00Z" },
      ] });
  } });
  const result = await (await request(handler, "/api/departures?station=Bergedorf")).json();
  assert.equal(result.departures[0].delay, 7);
  assert.equal(result.departures[0].line, "S2");
  assert.equal(result.departures[1].delay, null);
  await request(handler, "/api/departures?station=Bergedorf");
  assert.equal(calls, 2);
  const failed = createApiHandler({ liveEnabled: true, fetchImpl: async () => new Response(null, { status: 500 }) });
  assert.equal((await request(failed, "/api/departures?station=Bergedorf")).status, 502);
});
