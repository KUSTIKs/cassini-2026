import { describe, expect, it } from "vitest";
import { substationFloodStatus } from "./crew-substations.js";
import type { Area } from "./geo.js";
import type { HazardSignal } from "./hazard-signal.js";
import type { Substation } from "./substation.js";

const square = (x: number, y: number, d: number): Area => ({
  type: "Polygon",
  coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]],
});
const signal = (over: Partial<HazardSignal> & Pick<HazardSignal, "id" | "stage" | "area">): HazardSignal => ({
  sourceId: over.id.split(":")[0]!,
  kind: "flood",
  issuedAt: new Date("2024-09-12T06:00:00Z"),
  expectedAt: null,
  expiresAt: null,
  confidence: "high",
  provenance: { label: `label ${over.id}`, euSpace: "copernicus" },
  ...over,
});
const substation = (osmRef: string, lng: number, lat: number): Substation => ({
  osmRef, name: osmRef, voltagesKv: [22], operator: "ČEZ Distribuce", location: { lng, lat },
});

const forecast = signal({ id: "efas:opava", stage: "forecast", area: square(17.6, 50.0, 0.1), expectedAt: new Date("2024-09-14T00:00:00Z") });
const observed = signal({ id: "gfm:15", stage: "observed", area: square(17.6, 50.0, 0.02), issuedAt: new Date("2024-09-15T05:00:00Z") });
const inBoth = substation("way/1", 17.61, 50.01);
const forecastOnly = substation("way/2", 17.65, 50.05);
const dry = substation("way/3", 17.9, 50.3);

describe("substationFloodStatus", () => {
  it("is dry before any warning", () => {
    const out = substationFloodStatus([inBoth], [forecast, observed], new Date("2024-09-11T00:00:00Z"));
    expect(out[0]).toMatchObject({ status: "dry", expectedAt: null, signalIds: [] });
  });

  it("marks substations inside the forecast zone with when the water is expected", () => {
    const out = substationFloodStatus([inBoth, forecastOnly, dry], [forecast, observed], new Date("2024-09-13T00:00:00Z"));
    expect(out.map((s) => s.status)).toEqual(["forecast", "forecast", "dry"]);
    expect(out[0]!.expectedAt).toEqual(new Date("2024-09-14T00:00:00Z"));
    expect(out[0]!.signalIds).toEqual(["efas:opava"]);
  });

  it("marks observed water as observed, and keeps the forecast where the satellite saw nothing", () => {
    const out = substationFloodStatus([inBoth, forecastOnly, dry], [forecast, observed], new Date("2024-09-15T12:00:00Z"));
    expect(out.map((s) => s.status)).toEqual(["observed", "forecast", "dry"]);
    expect(out[0]!.signalIds).toEqual(["efas:opava", "gfm:15"]);
  });
});
