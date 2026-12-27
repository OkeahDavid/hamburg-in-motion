import { z } from "zod";
import { analytics, DEMO, lineNames, stationNames, networkMetadata, predict, reach } from "../src/core.js";
import { scheduledDepartures, passengerCounts, ridershipMetadata, ridershipRows, ServiceError } from "../src/services/open-data.js";

export const sampleLabel = "Synthetic demonstration records; not observed public transport data";
const boardSchema = z.strictObject({
  station: z.enum(stationNames),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Local service date YYYY-MM-DD; omit both date and time for current Berlin time"),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/).optional().describe("Local Berlin wall-clock time HH:MM"),
});
export const tools = {
  get_open_data_summary: {
    description: "Summarize authoritative open GTFS rail network and historical passenger-count datasets, validity and attribution.",
    schema: z.strictObject({}),
  },
  get_network_stats: {
    description: "Summarize synthetic demonstration delay and cancellation records, not measured reliability.",
    schema: z.strictObject({}),
  },
  get_line_reliability: {
    description: "Retrieve demo reliability metrics for a selected rail line; synthetic, not observed performance.",
    schema: z.strictObject({ line: z.enum(lineNames) }),
  },
  predict_delay: {
    description: "Estimate mean delay using regression trained on synthetic demonstration records; experimental only.",
    schema: z.strictObject({ line: z.enum(lineNames), hour: z.number().int().min(0).max(23), day: z.number().int().min(0).max(6).describe("Sunday=0, Saturday=6") }),
  },
  get_reachable_stations: {
    description: "Estimate rail station reachability from GTFS-derived connections and median running times with modeled waits; not a timed journey planner.",
    schema: z.strictObject({ origin: z.enum(stationNames), minutes: z.number().int().min(1).max(120) }),
  },
  get_station_departures: {
    description: "Look up scheduled S-Bahn and U-Bahn departures from the published HVV GTFS timetable, respecting service dates. No realtime data or delay values.",
    schema: boardSchema,
  },
  get_passenger_counts: {
    description: "Retrieve published 2025 average weekday boardings and alightings per rail station and line. Not real-time occupancy or unique passengers.",
    schema: z.strictObject({ line: z.enum([...new Set(ridershipRows.map(r=>r.line))]).optional(), station: z.string().min(1).max(100).optional() }),
  },
} as const;

export interface ServiceOptions { now?: () => Date }

export function createToolRunner(options: ServiceOptions = {}) {
  return async function runTool(name: unknown, args: unknown = {}) {
    switch (name) {
      case "get_open_data_summary": {
        tools[name].schema.parse(args);
        return { network:networkMetadata, ridership:ridershipMetadata, ridershipRecords:ridershipRows.length, realTime:false };
      }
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
        return { source: "HVV GTFS-derived graph; median scheduled segment times plus modeled waiting and transfers, not time-specific routing", sourceUrl:networkMetadata.url, origin, minutes, stations: reach(origin, minutes) };
      }
      case "get_station_departures":
        return scheduledDepartures(tools[name].schema.parse(args),options.now?.());
      case "get_passenger_counts":
        return passengerCounts(tools[name].schema.parse(args));
      default: throw new ServiceError("Unknown tool", 400);
    }
  };
}
