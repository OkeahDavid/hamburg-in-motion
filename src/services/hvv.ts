import { z } from "zod";
import { STATIONS } from "../core.js";

const providerBase = "https://hvv.efa.de/efa/";
const lookupName: Record<string, string> = {
  Hauptbahnhof: "Hamburg Hauptbahnhof", Airport: "Hamburg Airport",
  Altona: "Hamburg Altona", Bergedorf: "Hamburg Bergedorf", Harburg: "Hamburg Harburg",
};
const locationSchema = z.object({
  name: z.string().optional(), disassembledName: z.string().optional(),
  id: z.union([z.string(), z.number()]).optional(),
  properties: z.object({ stopId: z.union([z.string(), z.number()]).optional() }).optional(),
});
const stopsSchema = z.object({
  locations: z.array(locationSchema).optional(),
  stopFinder: z.object({ points: z.array(locationSchema).optional() }).optional(),
});
const departureSchema = z.object({
  departureTimePlanned: z.string().nullish(),
  departureTimeEstimated: z.string().nullish(),
  transportation: z.object({
    number: z.union([z.string(), z.number()]).optional(),
    description: z.string().optional(),
    destination: z.object({ name: z.string().optional() }).optional(),
  }).optional(),
});
const departuresSchema = z.object({ stopEvents: z.array(departureSchema) });

export class ServiceError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function createHvvService(enabled: boolean, fetcher: typeof fetch = fetch) {
  async function efa(path: string, params: Record<string, string>): Promise<unknown> {
    const response = await fetcher(providerBase + path + "?" + new URLSearchParams(params), {
      headers: { Accept: "application/json" }, signal: AbortSignal.timeout(9000),
    });
    if (!response.ok) throw new Error("HVV EFA returned HTTP " + response.status);
    return response.json();
  }

  async function lookup(station: string) {
    const name = lookupName[station] || "Hamburg " + station;
    const places = stopsSchema.parse(await efa("XML_STOPFINDER_REQUEST", {
      outputFormat: "RapidJSON", locationServerActive: "1", type_sf: "stop", name_sf: name,
    }));
    const locations = places.locations || places.stopFinder?.points || [];
    if (!locations.length) throw new Error("No matching station found by HVV");
    const norm = (s?: string) => (s || "").toLowerCase().replace(/hamburg|\(.*?\)|[^a-zäöüß]/g, "");
    const found = locations.find(x => norm(x.name) === norm(station) || norm(x.disassembledName) === norm(station)) || locations[0];
    const id = found.id || found.properties?.stopId;
    if (!id) throw new Error("No station identifier returned");
    const feed = departuresSchema.parse(await efa("XML_DM_REQUEST", {
      outputFormat: "RapidJSON", stateless: "1", type_dm: "any",
      name_dm: String(id), mode: "direct", useRealtime: "1", limit: "12",
    }));
    return {
      ok: true, source: "HVV EFA (unofficial keyless interface)", station: found.name || name,
      fetchedAt: new Date().toISOString(),
      departures: feed.stopEvents.slice(0, 12).map(x => {
        const planned = x.departureTimePlanned, estimated = x.departureTimeEstimated;
        const used = estimated || planned;
        const p = Date.parse(planned || ""), e = Date.parse(estimated || "");
        return {
          line: String(x.transportation?.number || x.transportation?.description || "—"),
          destination: x.transportation?.destination?.name || "Unknown",
          time: used && Number.isFinite(Date.parse(used))
            ? new Date(used).toLocaleTimeString("en-GB", {timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit"}) : "—",
          delay: Number.isFinite(p) && Number.isFinite(e) ? Math.round((e-p)/60000) : null,
          planned: planned || null, estimated: estimated || null,
        };
      }),
    };
  }

  type Result = Awaited<ReturnType<typeof lookup>>;
  const cache = new Map<string, { at: number; value: Result }>();
  const pending = new Map<string, Promise<Result>>();

  return async (station: string): Promise<Result> => {
    if (!Object.hasOwn(STATIONS, station)) throw new ServiceError("Choose a station in the selected network", 400);
    if (!enabled) throw new ServiceError("Live HVV access is disabled on this deployment pending provider authorization", 503);
    const cached = cache.get(station);
    if (cached && Date.now() - cached.at < 30000) return cached.value;
    const active = pending.get(station);
    if (active) return active;
    const request = lookup(station).then(value => {
      cache.set(station, { at: Date.now(), value });
      return value;
    }).catch(() => {
      throw new ServiceError("HVV EFA lookup failed or returned an unexpected response", 502);
    }).finally(() => pending.delete(station));
    pending.set(station, request);
    return request;
  };
}
