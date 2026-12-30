import { METRIC_PAGES, SITE_ORIGIN, referralOrigin } from "../../src/metrics.js";

const TRACK_URL = "https://metrics-hub.netlify.app/api/track";
const MAX_PAYLOAD_LENGTH = 1024;
const DEVICES = new Set(["mobile", "tablet", "desktop"]);
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const reply = status => new Response(null, {
  status,
  headers: { "Cache-Control": "no-store" },
});

export function createMetricsHandler({
  getKey = () => globalThis.Netlify?.env.get("METRICS_HUB_TRACKING_KEY"),
  send = (...args) => fetch(...args),
} = {}) {
  return async request => {
    if (request.method !== "POST") return reply(405);
    if (request.headers.get("origin") !== SITE_ORIGIN ||
        (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return reply(403);
    if (request.headers.get("sec-gpc") === "1" || request.headers.get("dnt") === "1") return reply(204);
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return reply(415);
    if (Number(request.headers.get("content-length")) > MAX_PAYLOAD_LENGTH) return reply(413);

    let data;
    try {
      const body = await request.text();
      if (body.length > MAX_PAYLOAD_LENGTH) return reply(413);
      data = JSON.parse(body);
    } catch {
      return reply(400);
    }
    if (!data || typeof data.page !== "string" || !data.page.startsWith("/#") ||
        !METRIC_PAGES.has(data.page.slice(2)) || typeof data.sessionId !== "string" ||
        !SESSION_ID.test(data.sessionId) || !DEVICES.has(data.deviceType)) return reply(400);

    const key = getKey();
    if (!key) return reply(503);

    try {
      // Forward an allowlisted payload only; no IP, user agent, query strings or station searches.
      const upstream = await send(TRACK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectApiKey: key,
          page: data.page,
          sessionId: data.sessionId,
          deviceType: data.deviceType,
          referrer: typeof data.referrer === "string" ? referralOrigin(data.referrer) : null,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(6000),
      });
      return reply(upstream.ok ? 204 : 502);
    } catch {
      return reply(502);
    }
  };
}

export default createMetricsHandler();
export const config = { path: "/api/metrics" };
