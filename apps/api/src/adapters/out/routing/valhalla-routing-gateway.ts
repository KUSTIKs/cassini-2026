import * as turf from "@turf/turf";
import { z } from "zod";
import type { RouteRequest, RouteResult, RoutingGateway } from "../../../application/ports/out/routing-gateway.js";
import type { LineString, LonLat, MultiPolygon } from "../../../domain/geo.js";
import { RouteNotFoundError, RoutingUnavailableError, StartInHazardError } from "../../../domain/routing-task.js";
import { findLastDryPoint } from "./last-dry-point.js";

type Options = { baseUrl?: string; timeoutMs?: number; fetch?: typeof globalThis.fetch };
const ResponseBody = z.object({
  trip: z.object({
    status: z.literal(0), units: z.literal("kilometers"),
    summary: z.object({ length: z.number().nonnegative(), time: z.number().nonnegative() }),
    legs: z.array(z.object({ shape: z.string().min(2) })).min(1),
  }),
});

/** Valhalla's encoded route geometry uses six decimal places and latitude first. */
export const decodePolyline6 = (encoded: string): LonLat[] => {
  let cursor = 0, lat = 0, lng = 0;
  const read = () => {
    let value = 0, shift = 0, byte: number;
    do {
      if (cursor >= encoded.length || shift > 30) throw new RoutingUnavailableError("Invalid road-route geometry.");
      byte = encoded.charCodeAt(cursor++) - 63;
      if (byte < 0 || byte > 63) throw new RoutingUnavailableError("Invalid road-route geometry.");
      value |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return value & 1 ? ~(value >>> 1) : value >>> 1;
  };
  const points: LonLat[] = [];
  while (cursor < encoded.length) {
    lat += read(); lng += read();
    const p: LonLat = [lng / 1e6, lat / 1e6];
    if (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) throw new RoutingUnavailableError("Invalid road-route coordinates.");
    points.push(p);
  }
  if (points.length < 2) throw new RoutingUnavailableError("Road router returned no usable route.");
  return points;
};

export class ValhallaRoutingGateway implements RoutingGateway {
  private readonly fetch: typeof globalThis.fetch;
  constructor(private readonly options: Options = {}) {
    this.fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async route({ from, to, avoid }: RouteRequest): Promise<RouteResult> {
    if (avoid && turf.booleanPointInPolygon(from, avoid))
      throw new StartInHazardError("Crew start is inside the flood area.");
    const inHazard = avoid !== null && turf.booleanPointInPolygon(to, avoid);
    let candidates: LonLat[] = [to];
    let approach: LineString | null = null;
    if (inHazard && avoid) {
      // This normal route is only used to find a dry road approach; it is never returned as a flood-safe route.
      approach = (await this.directions(from, to, null)).line;
      const dry = findLastDryPoint(approach, avoid, to, 75);
      if (!dry) throw new RouteNotFoundError("No dry road approach to this address.");
      const alongM = turf.length(turf.feature(approach), { units: "meters" });
      const tailGap = turf.distance(approach.coordinates.at(-1)!, to, { units: "meters" });
      candidates = [dry.point, ...[100, 250, 500, 1000].map((back) =>
        turf.along(turf.feature(approach!), Math.max(0, alongM - dry.walkRemainingM + tailGap - back), { units: "meters" }).geometry.coordinates as LonLat)];
    }

    for (const target of candidates) {
      try {
        const result = await this.dryDirections(from, target, avoid);
        // Check the returned road geometry against the original, full-resolution hazard areas.
        // This also catches a provider that ignores/clamps exclusions or snaps across the boundary.
        if (avoid && turf.booleanIntersects(turf.feature(result.line), turf.multiPolygon(avoid.coordinates))) {
          if (inHazard) continue;
          throw new RouteNotFoundError("The returned road route crosses a flood area. No verified dry route is available.");
        }
        const endPoint = result.line.coordinates.at(-1)! as LonLat;
        if (turf.distance(result.line.coordinates[0]!, from, { units: "meters" }) > 250 ||
            turf.distance(endPoint, target, { units: "meters" }) > 250) {
          if (inHazard) continue;
          throw new RouteNotFoundError("No accessible road within 250 m of the requested start or destination.");
        }
        const gap = turf.distance(endPoint, to, { units: "meters" });
        return { ...result, endPoint, destinationInHazard: inHazard,
          walkRemainingM: inHazard || gap > 25 ? Math.round(gap) : null, provider: "valhalla" };
      } catch (error) {
        if (!(error instanceof RouteNotFoundError) || !inHazard) throw error;
      }
    }
    throw new RouteNotFoundError("Flooded roads block the approach to this address. No verified dry driving route is available.");
  }

  /**
   * The public service limits exclusion circumference. Exclude flooded portions of candidate roads,
   * then re-route and validate against the FULL hazard area. A detour crossing a different flooded
   * road adds that road's wet portion too. We only return a route once every segment is clear.
   */
  private async dryDirections(from: LonLat, to: LonLat, avoid: MultiPolygon | null) {
    let excluded: MultiPolygon | null = null;
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 7; attempt++) {
      const candidate = await this.directions(from, to, excluded);
      if (!avoid || !turf.booleanIntersects(turf.feature(candidate.line), turf.multiPolygon(avoid.coordinates)))
        return candidate;
      const key = JSON.stringify(candidate.line.coordinates);
      if (seen.has(key)) throw new RouteNotFoundError("The road router could not avoid the flooded road. No verified dry route is available.");
      seen.add(key);
      const corridor = turf.buffer(turf.feature(candidate.line), 25, { units: "meters" });
      if (!corridor) break;
      const wetRoad = turf.intersect(turf.featureCollection([corridor, turf.multiPolygon(avoid.coordinates)]));
      if (!wetRoad) break;
      const padded = turf.buffer(wetRoad, 10, { units: "meters" });
      if (!padded) break;
      const combined: ReturnType<typeof turf.union> = excluded ? turf.union(turf.featureCollection([turf.multiPolygon(excluded.coordinates), padded])) : padded;
      if (!combined) break;
      excluded = combined.geometry.type === "Polygon" ?
        { type: "MultiPolygon", coordinates: [combined.geometry.coordinates] } : combined.geometry;
    }
    throw new RouteNotFoundError("No verified dry road route was found after checking alternative roads.");
  }

  private async directions(from: LonLat, to: LonLat, exclude: MultiPolygon | null) {
    // The public endpoint allows at most 100 exclusion vertices. Convex hulls (then boxes if
    // necessary) expand exclusions rather than cutting away flooded road portions.
    let rings = exclude?.coordinates.map((polygon) => polygon[0]!) ?? [];
    if (rings.reduce((n, ring) => n + ring.length, 0) > 95 && exclude) {
      rings = exclude.coordinates.map((polygon) => turf.convex(turf.polygon(polygon))!.geometry.coordinates[0]!);
      if (rings.reduce((n, ring) => n + ring.length, 0) > 95)
        rings = exclude.coordinates.map((polygon) => turf.envelope(turf.polygon(polygon)).geometry.coordinates[0]!);
      if (rings.reduce((n, ring) => n + ring.length, 0) > 95)
        rings = [turf.envelope(turf.multiPolygon(exclude.coordinates)).geometry.coordinates[0]!];
    }
    let response: Response;
    try {
      response = await this.fetch(`${(this.options.baseUrl ?? "https://valhalla1.openstreetmap.de").replace(/\/$/, "")}/route`, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          locations: [from, to].map(([lon, lat]) => ({ lon, lat, search_cutoff: 250 })),
          costing: "auto", units: "kilometers", directions_options: { units: "kilometers" },
          ...(rings.length ? { exclude_polygons: rings } : {}),
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 15000),
      });
    } catch {
      throw new RoutingUnavailableError("Road routing is unavailable. Try again; no schematic route will be substituted.");
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = body as { error_code?: number; error?: string } | null;
      if (error?.error_code === 442 || error?.error_code === 171 || error?.error_code === 167 || error?.error_code === 176)
        throw new RouteNotFoundError("No drivable road route was found with the current flood exclusions.");
      throw new RoutingUnavailableError(`Road routing failed (HTTP ${response.status}). Try again later.`);
    }
    const parsed = ResponseBody.safeParse(body);
    if (!parsed.success) throw new RoutingUnavailableError("Road router returned an invalid response.");
    const coordinates = parsed.data.trip.legs.flatMap((leg, index) => {
      const decoded = decodePolyline6(leg.shape);
      return index ? decoded.slice(1) : decoded;
    });
    return { line: { type: "LineString" as const, coordinates }, distanceM: parsed.data.trip.summary.length * 1000,
      durationS: parsed.data.trip.summary.time };
  }
}
