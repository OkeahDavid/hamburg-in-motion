export const SITE_ORIGIN = "https://hamburg-in-motion.netlify.app";
export const METRIC_PAGES = new Set(["overview", "network", "tracker", "ridership", "analytics", "predict", "reach", "mcp"]);

export function referralOrigin(value) {
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.origin === SITE_ORIGIN || url.origin.length > 255) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function deviceType(ua = "") {
  if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) return "tablet";
  return /mobile|android|iphone|ipod|blackberry|iemobile|opera mini|windows phone|webos/i.test(ua) ? "mobile" : "desktop";
}

// A random ID is retained in memory only, for the current document's lifetime.
export function createPageTracker({
  origin = globalThis.location?.origin,
  referrer = globalThis.document?.referrer,
  navigator = globalThis.navigator,
  randomUUID = () => globalThis.crypto.randomUUID(),
  send = (...args) => globalThis.fetch(...args),
} = {}) {
  let sessionId, previousPage;
  return function trackPage(page) {
    if (origin !== SITE_ORIGIN || !METRIC_PAGES.has(page) || previousPage === page ||
        navigator?.globalPrivacyControl === true || [navigator?.doNotTrack, globalThis.doNotTrack].some(value => value === "1" || value === "yes")) return;
    try {
      sessionId ??= randomUUID();
      const payload = {
        page: "/#" + page,
        sessionId,
        deviceType: deviceType(navigator?.userAgent),
        referrer: previousPage ? null : referralOrigin(referrer),
      };
      previousPage = page;
      return Promise.resolve(send("/api/metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
      })).catch(() => undefined);
    } catch {
      // Analytics is best-effort and must never disrupt the application.
    }
  };
}
