import assert from "node:assert/strict";
import { test } from "node:test";
import { routeIsCurrent } from "./route-current.ts";

const route = { provider: "valhalla", basis: "forecast", avoidedSignalIds: ["forecast"] };
const forecast = { basis: "forecast", signals: [{ id: "forecast" }] };
const satellite = { basis: "observed", signals: [{ id: "forecast" }, { id: "satellite" }] };

test("adding satellite water hides the previous forecast-only route", () => {
  assert.equal(routeIsCurrent(route, forecast), true);
  assert.equal(routeIsCurrent(route, satellite), false);
  assert.equal(routeIsCurrent({ ...route, basis: "observed", avoidedSignalIds: ["satellite", "forecast"] }, satellite), true);
});

test("removed signals and changed basis also invalidate saved routes", () => {
  assert.equal(routeIsCurrent(route, { basis: "none", signals: [] }), false);
  assert.equal(routeIsCurrent(route, { ...forecast, basis: "observed" }), false);
});

test("schematic and absent routes are never presented as verified road routes", () => {
  assert.equal(routeIsCurrent({ ...route, provider: "fixture" }, forecast), false);
  assert.equal(routeIsCurrent(null, forecast), false);
});

test("signal membership is checked rather than only the number of signals", () => {
  assert.equal(routeIsCurrent({ ...route, avoidedSignalIds: ["different"] }, forecast), false);
  assert.equal(routeIsCurrent({ ...route, avoidedSignalIds: ["forecast", "forecast"] }, satellite), false);
});
