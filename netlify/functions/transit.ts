import { createApiHandler } from "../../src/server.js";

// Bundled, openly licensed data; no upstream credentials or runtime polling.
const handle = createApiHandler();

export default function transit(request: Request): Promise<Response> {
  return handle(request);
}

export const config = {
  path: ["/api/departures", "/api/tool", "/api/health", "/mcp"],
};
