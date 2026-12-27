import { z } from "zod";
import { analytics, DEMO, lineNames, stationNames, predict, reach } from "../src/core.js";
import { createHvvService, ServiceError } from "../src/services/hvv.js";

export const sampleLabel = "Synthetic demonstration records; not observed public transport data";
export const tools = {
  get_network_stats: {
    description: "Summarize synthetic demonstration delay and cancellation records.",
    schema: z.strictObject({}),
  },
  get_line_reliability: {
    description: "Retrieve demo reliability metrics for a selected rail line.",
    schema: z.strictObject({ line: z.enum(lineNames) }),
  },
  predict_delay: {
    description: "Estimate mean delay using regression trained on synthetic demonstration records; experimental only.",
    schema: z.strictObject({ line: z.enum(lineNames), hour: z.number().int().min(0).max(23), day: z.number().int().min(0).max(6).describe("Sunday=0, Saturday=6") }),
  },
  get_reachable_stations: {
    description: "Estimate station reachability using an approximate network graph, not official routing.",
    schema: z.strictObject({ origin: z.enum(stationNames), minutes: z.number().int().min(1).max(120) }),
  },
  get_station_departures: {
    description: "Look up current departures from the unofficial HVV EFA interface when enabled. Reports source errors without substituting simulated data.",
    schema: z.strictObject({ station: z.enum(stationNames) }),
  },
} as const;

export interface ServiceOptions {
  liveEnabled: boolean;
  fetchImpl?: typeof fetch;
}

export function createToolRunner(options: ServiceOptions) {
  const liveDepartures = createHvvService(options.liveEnabled, options.fetchImpl);
  return async function runTool(name: unknown, args: unknown = {}) {
    switch (name) {
      case "get_network_stats": {
        tools[name].schema.parse(args);
        const a = analytics(DEMO);
        return { source: sampleLabel, count: a.count, onTime: a.onTime, avg: a.avg, cancelled: a.cancelled, lines: a.lines };
      }
      case "get_line_reliability": {
        const { line } = tools[name].schema.parse(args);
        return { source: sampleLabel, ...analytics(DEMO).lines.find(l => l.line === line) };
      }
      case "predict_delay": {
        const { line, hour, day } = tools[name].schema.parse(args);
        return { source: sampleLabel, ...predict(line, hour, day) };
      }
      case "get_reachable_stations": {
        const { origin, minutes } = tools[name].schema.parse(args);
        return { source: "Approximate selected network; not an official timetable", origin, minutes, stations: reach(origin, minutes) };
      }
      case "get_station_departures": {
        const { station } = tools[name].schema.parse(args);
        return liveDepartures(station);
      }
      default: throw new ServiceError("Unknown tool", 400);
    }
  };
}
