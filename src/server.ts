import { z } from "zod";
import { createMcpServer } from "../mcp/server.js";
import { createToolRunner, type ServiceOptions } from "../mcp/tools.js";
import { ServiceError } from "./services/open-data.js";
import { networkMetadata } from "./core.js";

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function readJson(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new ServiceError("JSON body required", 400);
  const decoder = new TextDecoder();
  let size = 0, body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) {
        await reader.cancel();
        throw new ServiceError("Request too large", 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    throw new ServiceError("Invalid JSON body", 400);
  } finally { reader.releaseLock(); }
}

export function createApiHandler(options: ServiceOptions = {}) {
  const runTool = createToolRunner(options);
  const mcp = createMcpServer(runTool);
  const payloadSchema = z.strictObject({ name: z.string(), arguments: z.unknown().optional() });
  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname;
    if (path === "/mcp") return mcp.fetch(request);
    if (path === "/api/health" && request.method === "GET") return json({ ok: true, liveEnabled: false, schedule: { validFrom: networkMetadata.start, validUntil: networkMetadata.end } });
    try {
      if (path === "/api/departures" && request.method === "GET") {
        const params = new URL(request.url).searchParams;
        return json(await runTool("get_station_departures", { station: params.get("station"), date: params.get("date") ?? undefined, time: params.get("time") ?? undefined }));
      }
      if (path === "/api/tool" && request.method === "POST") {
        const body = payloadSchema.parse(await readJson(request));
        return json(await runTool(body.name, body.arguments));
      }
    } catch (error) {
      if (error instanceof ServiceError) return json({ ok: false, error: error.message }, error.status);
      if (error instanceof z.ZodError) return json({ ok: false, error: "Invalid tool arguments", issues: error.issues }, 400);
      return json({ ok: false, error: "Internal server error" }, 500);
    }
    return new Response("Not found", { status: 404 });
  };
}
