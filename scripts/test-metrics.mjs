import assert from "node:assert/strict";
import { test } from "node:test";
import { createPageTracker, METRIC_PAGES, SITE_ORIGIN } from "../src/metrics.js";
import { createMetricsHandler } from "../netlify/functions/metrics.mjs";

const SESSION = "a0000000-0000-4000-8000-000000000001";
const KEY = "test-only-ingestion-key";
const request = (data, options = {}) => new Request(SITE_ORIGIN + "/api/metrics", {
  method: "POST",
  headers: { origin: SITE_ORIGIN, "content-type": "application/json", ...options.headers },
  body: JSON.stringify(data),
  ...Object.fromEntries(Object.entries(options).filter(([key]) => key !== "headers")),
});
const valid = { page: "/#tracker", sessionId: SESSION, deviceType: "mobile", referrer: "https://example.test/secret?query=private" };

test("page tracker sends each distinct section navigation with a per-document session", async () => {
  const events = [];
  const track = createPageTracker({
    origin: SITE_ORIGIN,
    navigator: { userAgent: "Mozilla/5.0 (Android 17; Mobile)" },
    referrer: "https://example.test/private?secret=ignored",
    randomUUID: () => SESSION,
    send: async (url, opts) => { events.push([url, opts, JSON.parse(opts.body)]); return new Response(null, {status:204}); },
  });
  for (const section of METRIC_PAGES) {
    await track(section);
    await track(section);
  }
  await track("overview");
  await track("bad");
  assert.equal(events.length, METRIC_PAGES.size + 1);
  assert.deepEqual(events[0][2], {page:"/#overview",sessionId:SESSION,deviceType:"mobile",referrer:"https://example.test"});
  assert.ok(events.slice(1).every(event => event[2].referrer === null && event[2].sessionId === SESSION));
  assert.ok(events.every(([url, opts]) => url === "/api/metrics" && opts.credentials === "omit" && opts.keepalive));
});

test("browser privacy preferences and nonproduction domains disable tracking", async () => {
  for (const extra of [{navigator:{doNotTrack:"1"}},{navigator:{globalPrivacyControl:true}},{origin:"http://localhost:3000"}]) {
    let events = 0;
    const track = createPageTracker({origin:SITE_ORIGIN,randomUUID:()=>SESSION,send:()=>{events++;},...extra});
    assert.equal(track("tracker"), undefined);
    assert.equal(events,0);
  }
});

test("analytics errors never break page navigation", async () => {
  const track = createPageTracker({origin:SITE_ORIGIN, navigator:{}, randomUUID:()=>SESSION, send:()=>Promise.reject(new Error("network"))});
  await assert.doesNotReject(() => track("tracker"));
});

test("proxy sends only the allowed analytics fields and server-only key", async () => {
  let payload;
  const handle = createMetricsHandler({getKey:()=>KEY,send:async(url,opts)=>{
    assert.equal(url,"https://metrics-hub.netlify.app/api/track");
    payload=JSON.parse(opts.body);
    assert.equal(opts.redirect,"error");
    return new Response('{"success":true}');
  }});
  const result = await handle(request({...valid, userAgent:"private", ip:"private", city:"private", country:"private"}));
  assert.equal(result.status,204);
  assert.equal(await result.text(),"");
  assert.deepEqual(payload,{projectApiKey:KEY,page:valid.page,sessionId:SESSION,deviceType:"mobile",referrer:"https://example.test"});
  assert.equal(result.headers.get("cache-control"),"no-store");
});

test("proxy denies unsupported requests, honors privacy signals and never forwards invalid data", async () => {
  const handle = createMetricsHandler({getKey:()=>KEY,send:()=>assert.fail("Unexpected outbound request")});
  assert.equal((await handle(new Request(SITE_ORIGIN+"/api/metrics"))).status,405);
  assert.equal((await handle(request(valid,{headers:{origin:"https://unrelated.test"}}))).status,403);
  assert.equal((await handle(request(valid,{headers:{"sec-fetch-site":"cross-site"}}))).status,403);
  assert.equal((await handle(request(valid,{headers:{"sec-gpc":"1"}}))).status,204);
  assert.equal((await handle(request(valid,{headers:{dnt:"1"}}))).status,204);
  assert.equal((await handle(request(valid,{headers:{"content-type":"text/plain"}}))).status,415);
  assert.equal((await handle(request({...valid,page:"/#station-search?secret"}))).status,400);
  assert.equal((await handle(request({...valid,sessionId:"persistent-user-id"}))).status,400);
  assert.equal((await handle(request({...valid,deviceType:"other"}))).status,400);
  assert.equal((await handle(request({...valid,extra:"x".repeat(1100)}))).status,413);
});

test("unconfigured and unavailable Metrics Hub cannot expose secret or block the app", async () => {
  const missing = createMetricsHandler({getKey:()=>undefined,send:()=>assert.fail("Unexpected outbound request")});
  assert.equal((await missing(request(valid))).status,503);
  const rejected = createMetricsHandler({getKey:()=>KEY,send:async()=>new Response(KEY,{status:401})});
  const result = await rejected(request(valid));
  assert.equal(result.status,502);
  assert.equal(await result.text(),"");
});
