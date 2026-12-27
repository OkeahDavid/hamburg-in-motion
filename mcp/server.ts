import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { tools, createToolRunner } from "./tools.js";

// Share the read-only tool implementation with the dashboard REST API.
export function createMcpServer(runTool: ReturnType<typeof createToolRunner>) {
  return createMcpHandler(() => {
    const server = new McpServer({ name: "hamburg-in-motion", version: "0.2.0" });
    for (const [name, definition] of Object.entries(tools)) {
      server.registerTool(name, {
        description: definition.description,
        inputSchema: definition.schema,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: name === "get_station_departures" },
      }, async (args: unknown) => {
        try {
          const result = await runTool(name, args);
          return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
        } catch (error) {
          return { content: [{ type: "text" as const, text: error instanceof Error ? error.message : "Tool unavailable" }], isError: true };
        }
      });
    }
    return server;
  }, { legacy: "stateless", responseMode: "json", maxRequestBodySize: 65536 });
}
