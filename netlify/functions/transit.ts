import { createApiHandler } from "../../src/server.js";

// Public deployments opt in to live lookups only after provider authorization.
const handle = createApiHandler({ liveEnabled: process.env.HVV_LIVE_ENABLED === "true" });

export default function transit(request: Request): Promise<Response> {
  return handle(request);
}

export const config = {
  path: ["/api/departures", "/api/tool", "/api/health", "/mcp"],
};
