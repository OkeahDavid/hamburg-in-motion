import { z } from "zod";
import { lineNames, stationNames, networkMetadata, reach } from "../src/core.js";
import { scheduledDepartures, passengerCounts, ridershipMetadata, ridershipRows, ServiceError } from "../src/services/open-data.js";

import { archiveAnalytics, archiveMetadata, archivePredict, archiveSource, monthlyReliability, trendMetadata, trendMonths, trendLines } from "../src/services/archive.js";
const archiveLineNames = [...new Set([...lineNames,...archiveMetadata.lines,...trendLines])];
const boardSchema = z.strictObject({
  station: z.enum(stationNames),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Local service date YYYY-MM-DD; omit both date and time for current Berlin time"),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/).optional().describe("Local Berlin wall-clock time HH:MM"),
});
export const tools = {
  get_open_data_summary: {
    description: "Summarize authoritative open GTFS rail network and historical passenger-count and DB archive datasets, validity and attribution.",
    schema: z.strictObject({}),
  },
  get_network_stats: {
    description: "Summarize sampled historical DB S-Bahn departure punctuality and cancellation records. Not official network-wide reliability.",
    schema: z.strictObject({}),
  },
  get_monthly_reliability: {
    description: "Compare historical monthly departure sample metrics; missing line-month samples are unavailable, not zero delay. Not official network-wide reliability.",
    schema: z.strictObject({line:z.enum(trendLines).optional()}),
  },
  get_line_reliability: {
    description: "Retrieve historical DB S-Bahn sample metrics for a selected line; explicitly unavailable for U-Bahn.",
    schema: z.strictObject({ line: z.enum(archiveLineNames) }),
  },
  predict_delay: {
    description: "Estimate historical mean lateness using line-specific regression trained on the DB archive. Not a live forecast; limited sample coverage.",
    schema: z.strictObject({ line: z.enum(archiveLineNames), hour: z.number().int().min(0).max(23), day: z.number().int().min(0).max(6).describe("Sunday=0, Saturday=6") }),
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
    description: "Retrieve published average weekday boardings and alightings per rail station and line. Not real-time occupancy or unique passengers.",
    schema: z.strictObject({ line: z.enum([...new Set(ridershipRows.map(r=>r.line))]).optional(), station: z.string().min(1).max(100).optional() }),
  },
} as const;

export interface ServiceOptions { now?: () => Date }

export function createToolRunner(options: ServiceOptions = {}) {
  return async function runTool(name: unknown, args: unknown = {}) {
    switch (name) {
      case "get_open_data_summary": {
        tools[name].schema.parse(args);
        return { network:networkMetadata, ridership:ridershipMetadata, ridershipRecords:ridershipRows.length, historicalArchive:archiveMetadata, historicalMonths:trendMonths, realTime:false };
      }
      case "get_network_stats": {
        tools[name].schema.parse(args);
        const a = archiveAnalytics();
        return { source: archiveSource, metadata:archiveMetadata, count: a.count, reported:a.reported, onTime: a.onTime, avg: a.avg, cancelled: a.cancelled, lines: a.lines };
      }
      case "get_monthly_reliability": {
        const {line}=tools[name].schema.parse(args);
        return {source:archiveSource,metadata:trendMetadata,filter:line||"all",months:monthlyReliability(line)};
      }
      case "get_line_reliability": {
        const { line } = tools[name].schema.parse(args);
        const result=archiveAnalytics(line).lines.find(l=>l.line===line);
        return result?.count ? {available:true,source:archiveSource,metadata:archiveMetadata,...result} : {available:false,source:archiveSource,line,reason:"No archived departure observations for this line"};
      }
      case "predict_delay": {
        const { line, hour, day } = tools[name].schema.parse(args);
        return archivePredict(line, hour, day);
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
