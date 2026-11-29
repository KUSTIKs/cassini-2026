import * as turf from "@turf/turf";
import { beforeEach, describe, expect, it } from "vitest";
import { InMemoryPersonLocationRepository, InMemoryTaskRepository } from "../../adapters/out/memory/in-memory-routing-repositories.js";
import { KRNOV_CREW_START, krnovPersonLocations, krnovTasks, REPLAY } from "../../adapters/out/memory/krnov-replay.js";
import { InMemorySignalRepository } from "../../adapters/out/memory/repositories.js";
import {
  KRNOV_FORECAST_SIGNAL_ID,
  KRNOV_OBSERVED_SIGNAL_ID,
  krnovReplaySignals,
} from "../../adapters/out/signals/krnov-replay-signals.js";
import { FixtureRoutingGateway } from "../../adapters/out/routing/fixture-routing-gateway.js";
import type { User } from "../../domain/access.js";
import type { HazardSignal } from "../../domain/hazard-signal.js";
import { ForbiddenError } from "../errors.js";
import { StartInHazardError, TaskClosedError, TaskNotFoundError } from "../../domain/routing-task.js";
import { PlanTaskRouteUseCase } from "./plan-task-route.js";

// The real efas and gfm plugins on data/flood/, as POST /signals/run would store them.
const signals: HazardSignal[] = await krnovReplaySignals();
const areaOf = (id: string) => signals.find((s) => s.id === id)!.area;

const KRNOV = "m-krnov";
const officer = (municipalityId: string): User => ({
  id: `officer-${municipalityId}`, name: "Officer", email: null, organisation: "Town hall",
  grants: [{ role: "municipality_officer", municipalityId }],
});
const OFFICER = officer(KRNOV);

async function setup() {
  const tasks = new InMemoryTaskRepository(krnovTasks(KRNOV));
  const repo = new InMemorySignalRepository();
  await repo.upsert(signals);
  const plan = new PlanTaskRouteUseCase(
    tasks,
    new InMemoryPersonLocationRepository(krnovPersonLocations()),
    repo,
    new FixtureRoutingGateway(),
    KRNOV_CREW_START,
  );
  return { tasks, plan };
}

describe("PlanTaskRouteUseCase (fixture routing, Krnov replay)", { timeout: 30_000 }, () => {
  let s: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    s = await setup();
  });

  it("before any warning, drives straight there and avoids nothing", async () => {
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.normalDay });
    expect(task.route).toMatchObject({ basis: "none", avoidedSignalIds: [], version: 1, rerouteReason: null });
  });

  it("before the forecast water is due, roads are dry: the route ignores the zone and nobody is cut off", async () => {
    const s = await setup();
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-2", now: REPLAY.crewsDispatched });
    expect(task.route?.basis).toBe("none");
    expect(task.route?.destinationInHazard).toBe(false);
  });

  it("once the forecast water is due, starts at the fixed Krnov crew start and avoids the predicted zone", async () => {
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.waterDue });
    const route = task.route!;
    expect(route.basis).toBe("forecast");
    expect(route.avoidedSignalIds).toEqual([KRNOV_FORECAST_SIGNAL_ID]);
    expect(route.from).toEqual(KRNOV_CREW_START);
    expect(route.line.coordinates[0]).toEqual(KRNOV_CREW_START);
    expect(turf.booleanIntersects(route.line, areaOf(KRNOV_FORECAST_SIGNAL_ID))).toBe(false);
    expect(route.distanceM).toBeGreaterThan(0);
    expect(route.computedAt).toEqual(REPLAY.waterDue);
  });

  it("once the satellite map is in, avoids the observed water AND keeps avoiding the forecast zone", async () => {
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-3", now: REPLAY.satelliteUpdate });
    expect(task.route!.basis).toBe("observed");
    expect(task.route!.avoidedSignalIds).toEqual([KRNOV_FORECAST_SIGNAL_ID, KRNOV_OBSERVED_SIGNAL_ID]);
    expect(turf.booleanIntersects(task.route!.line, areaOf(KRNOV_OBSERVED_SIGNAL_ID))).toBe(false);
    expect(turf.booleanIntersects(task.route!.line, areaOf(KRNOV_FORECAST_SIGNAL_ID))).toBe(false);
  });

  it("when the person is inside the flood zone, drives to the last dry point and reports the rest", async () => {
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-2", now: REPLAY.waterDue });
    const route = task.route!;
    expect(route.destinationInHazard).toBe(true);
    expect(route.to).toEqual(krnovPersonLocations()["P-102"]);
    expect(turf.booleanPointInPolygon(route.endPoint, areaOf(KRNOV_FORECAST_SIGNAL_ID))).toBe(false);
    expect(route.line.coordinates.at(-1)).toEqual(route.endPoint);
    expect(route.walkRemainingM).toBeGreaterThan(0);
  });

  it("uses the phone position when one is given", async () => {
    const from: [number, number] = [17.685, 50.096];
    const task = await s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.waterDue, from });
    expect(task.route!.from).toEqual(from);
  });

  it("stores the route on the task and bumps the version on each re-plan", async () => {
    await s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.waterDue });
    await s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.satelliteUpdate, reason: "test" });
    const saved = await s.tasks.findById("T-KRN-1");
    expect(saved!.route).toMatchObject({ version: 2, basis: "observed", rerouteReason: "test" });
  });

  it("refuses a crew start inside the flood zone", async () => {
    const inside = krnovPersonLocations()["P-102"]!;
    await expect(s.plan.execute(OFFICER, { taskId: "T-KRN-1", now: REPLAY.waterDue, from: inside })).rejects.toBeInstanceOf(
      StartInHazardError,
    );
  });

  it("only lets people who may view the task's municipality route it (their roles, unchanged)", async () => {
    await expect(s.plan.execute(officer("m-elsewhere"), { taskId: "T-KRN-1", now: REPLAY.waterDue })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const admin: User = { ...OFFICER, grants: [{ role: "regional_admin", municipalityId: null }] };
    expect((await s.plan.execute(admin, { taskId: "T-KRN-1", now: REPLAY.waterDue })).route).not.toBeNull();
  });

  it("rejects unknown and finished tasks", async () => {
    await expect(s.plan.execute(OFFICER, { taskId: "nope", now: REPLAY.waterDue })).rejects.toBeInstanceOf(TaskNotFoundError);
    await expect(s.plan.execute(OFFICER, { taskId: "T-KRN-4", now: REPLAY.waterDue })).rejects.toBeInstanceOf(TaskClosedError);
  });
});

describe("PlanTaskRouteUseCase: cut-off people go to water rescue", () => {
  const build = async (route: () => Promise<never> | Promise<Awaited<ReturnType<FixtureRoutingGateway["route"]>>>, capabilities: Array<"boat" | "generator">) => {
    const { InMemoryDirectoryRepository, InMemoryTaskRepository: ResponseTasks } = await import("../../adapters/out/memory/repositories.js");
    const { openOrUpdateTask } = await import("../../domain/task.js");
    const directory = new InMemoryDirectoryRepository();
    directory.organisations.set("hzs", { id: "hzs", name: "Fire service", kind: "fire_rescue", coverage: "region" });
    directory.teams.set("crew-krnov-1", { id: "crew-krnov-1", organisationId: "hzs", name: "Krnov crew", baseFacilityId: null, capabilities });
    const response = new ResponseTasks();
    const t = krnovTasks(KRNOV)[0]!;
    response.items.set(t.id, { ...openOrUpdateTask(null, { reason: "needs_help", bring: ["generator"] }, { id: t.id, alertId: t.alertId, municipalityId: KRNOV, personId: t.personId, now: REPLAY.waterDue }), teamId: "crew-krnov-1", state: "assigned" });
    const repo = new InMemorySignalRepository();
    await repo.upsert(signals);
    const plan = new PlanTaskRouteUseCase(new InMemoryTaskRepository(krnovTasks(KRNOV)), new InMemoryPersonLocationRepository(krnovPersonLocations()), repo,
      { route } as never, KRNOV_CREW_START, { tasks: response, directory, newId: () => crypto.randomUUID() });
    return { plan, response, id: t.id };
  };
  const wet = async () => ({ line: { type: "LineString" as const, coordinates: [[17.68, 50.09], [17.69, 50.08]] as [number, number][] },
    distanceM: 900, durationS: 120, endPoint: [17.69, 50.08] as [number, number], destinationInHazard: true, walkRemainingM: 140, provider: "test" });

  it("hands the task over when the drive ends in the water, unless the team has a boat", async () => {
    const noBoat = await build(wet, ["generator"]);
    await noBoat.plan.execute(OFFICER, { taskId: noBoat.id, now: REPLAY.satelliteUpdate });
    expect(await noBoat.response.get(noBoat.id)).toMatchObject({ state: "open", teamId: null, escalation: { kind: "water_rescue", walkRemainingM: 140 } });
    expect(noBoat.response.eventLog.map((e) => e.text)).toEqual(["Cut off: The road ends 140 m short, in the water. Handed to water rescue."]);

    const boat = await build(wet, ["boat"]);
    await boat.plan.execute(OFFICER, { taskId: boat.id, now: REPLAY.satelliteUpdate });
    expect((await boat.response.get(boat.id))!.escalation).toBeNull();
  });

  it("hands it over when no dry road leads there at all", async () => {
    const { RouteNotFoundError } = await import("../../domain/routing-task.js");
    const blocked = await build(async () => { throw new RouteNotFoundError("blocked"); }, ["generator"]);
    await expect(blocked.plan.execute(OFFICER, { taskId: blocked.id, now: REPLAY.satelliteUpdate })).rejects.toBeInstanceOf(RouteNotFoundError);
    expect(await blocked.response.get(blocked.id)).toMatchObject({ state: "open", escalation: { reason: "No dry road leads there" } });
  });
});
