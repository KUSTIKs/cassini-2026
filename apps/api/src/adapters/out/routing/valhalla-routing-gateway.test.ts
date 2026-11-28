import * as turf from "@turf/turf";
import { describe, expect, it, vi } from "vitest";
import type { LonLat, MultiPolygon } from "../../../domain/geo.js";
import fixture from "./fixtures/valhalla-road-response.json" with { type: "json" };
import { decodePolyline6, ValhallaRoutingGateway } from "./valhalla-routing-gateway.js";

// Mock response builder; decoding itself is checked separately against a captured live road response.
const encode = (points: LonLat[]) => {
  let lat = 0, lng = 0, out = "";
  const integer = (d: number) => {
    let n = d < 0 ? ~(d << 1) : d << 1;
    while (n >= 32) { out += String.fromCharCode((32 | (n & 31)) + 63); n >>>= 5; }
    out += String.fromCharCode(n + 63);
  };
  for (const [x, y] of points) {
    const nextLat = Math.round(y * 1e6), nextLng = Math.round(x * 1e6);
    integer(nextLat - lat); integer(nextLng - lng); lat = nextLat; lng = nextLng;
  }
  return out;
};
const body = (points: LonLat[]) => ({ trip: { status: 0, units: "kilometers", summary: { length: 1.2, time: 180 }, legs: [{ shape: encode(points) }] } });
const response = (json: unknown, status = 200) => new Response(JSON.stringify(json), { status });
const from: LonLat = [17, 50], to: LonLat = [17.01, 50];
const straight: LonLat[] = [from, [17.005, 50], to];
const detour: LonLat[] = [from, [17, 50.002], [17.01, 50.002], to];
const avoid: MultiPolygon = { type: "MultiPolygon", coordinates: [[[[17.004, 49.999], [17.006, 49.999], [17.006, 50.001], [17.004, 50.001], [17.004, 49.999]]]] };

describe("Valhalla road routing", () => {
  it("decodes a captured real road response at polyline6 precision, in longitude/latitude order", async () => {
    const points = decodePolyline6(fixture.trip.legs[0]!.shape);
    expect(points).toHaveLength(202);
    expect(points[0]).toEqual([17.680698, 50.094594]);
    expect(points.at(-1)).toEqual([17.704828, 50.097909]);
    const gateway = new ValhallaRoutingGateway({ fetch: async () => response(fixture) });
    const route = await gateway.route({ from: points[0]!, to: points.at(-1)!, avoid: null });
    expect(route).toMatchObject({ provider: "valhalla", distanceM: 5662, durationS: 420.517 });
    expect(route.line.coordinates).toEqual(points);
  });

  it("excludes the flooded road portions and only accepts a detour clear of the full original area", async () => {
    const requests: Record<string, unknown>[] = [];
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
      requests.push(JSON.parse(init!.body as string));
      return response(body(requests.length === 1 ? straight : detour));
    });
    const route = await new ValhallaRoutingGateway({ fetch: fetcher as typeof fetch }).route({ from, to, avoid });
    expect(requests).toHaveLength(2);
    expect(requests[0]!.costing).toBe("auto");
    expect(requests[0]).not.toHaveProperty("exclude_polygons");
    expect(requests[1]!.exclude_polygons).toBeInstanceOf(Array);
    expect(route.line.coordinates).toEqual(detour);
    expect(turf.booleanIntersects(turf.feature(route.line), turf.multiPolygon(avoid.coordinates))).toBe(false);
  });

  it("rejects a provider that ignores exclusions, without substituting schematic geometry", async () => {
    const fetcher = vi.fn(async () => response(body(straight)));
    await expect(new ValhallaRoutingGateway({ fetch: fetcher }).route({ from, to, avoid })).rejects.toThrow("could not avoid");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("stops on a dry road approach when the destination is in the flood area", async () => {
    const fetcher: typeof fetch = async (_url, init) => {
      const request = JSON.parse(init!.body as string);
      return response(body(request.locations.map((p: { lon: number; lat: number }) => [p.lon, p.lat])));
    };
    const route = await new ValhallaRoutingGateway({ fetch: fetcher }).route({ from, to: [17.005, 50], avoid });
    expect(route.destinationInHazard).toBe(true);
    expect(route.walkRemainingM).toBeGreaterThan(0);
    expect(turf.booleanIntersects(turf.feature(route.line), turf.multiPolygon(avoid.coordinates))).toBe(false);
  });

  it("refuses a flooded start before calling the provider", async () => {
    const fetcher = vi.fn();
    await expect(new ValhallaRoutingGateway({ fetch: fetcher }).route({ from: [17.005, 50], to, avoid })).rejects.toThrow("Crew start");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("reports unavailable routing and no-path responses instead of fabricating a line", async () => {
    await expect(new ValhallaRoutingGateway({ fetch: async () => { throw new Error("offline"); } }).route({ from, to, avoid: null })).rejects.toThrow("unavailable");
    await expect(new ValhallaRoutingGateway({ fetch: async () => response({ error_code: 442 }, 400) }).route({ from, to, avoid: null })).rejects.toThrow("No drivable");
    await expect(new ValhallaRoutingGateway({ fetch: async () => response({}, 429) }).route({ from, to, avoid: null })).rejects.toThrow("HTTP 429");
  });

  it("rejects malformed geometry and distant snapping", async () => {
    expect(() => decodePolyline6("~")).toThrow("Invalid road-route");
    await expect(new ValhallaRoutingGateway({ fetch: async () => response({ trip: {} }) }).route({ from, to, avoid: null })).rejects.toThrow("invalid response");
    await expect(new ValhallaRoutingGateway({ fetch: async () => response(body([[18, 51], [18.01, 51]])) }).route({ from, to, avoid: null })).rejects.toThrow("250 m");
  });
  it("keeps detailed road exclusions within the public provider vertex limit by expanding them conservatively", async () => {
    const circle = turf.circle([17.005, 50], 0.1, { units: "kilometers", steps: 256 });
    const dense: MultiPolygon = { type: "MultiPolygon", coordinates: [circle.geometry.coordinates] };
    const requests: { exclude_polygons?: number[][][] }[] = [];
    const fetcher: typeof fetch = async (_url, init) => {
      requests.push(JSON.parse(init!.body as string));
      return response(body(requests.length === 1 ? straight : detour));
    };
    await new ValhallaRoutingGateway({ fetch: fetcher }).route({ from, to, avoid: dense });
    expect(requests).toHaveLength(2);
    const rings = requests[1]!.exclude_polygons!;
    expect(rings.reduce((n, ring) => n + ring.length, 0)).toBeLessThanOrEqual(95);
    expect(turf.booleanPointInPolygon([17.005, 50], turf.multiPolygon(rings.map((ring) => [ring])))).toBe(true);
  });

});
