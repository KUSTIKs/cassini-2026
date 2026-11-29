import { describe, expect, it } from "vitest";
import { officerGrant, taskAccess, type RoleGrant, type User } from "./access.js";
import type { Directory } from "./response.js";
import { advanceTask, assignTask, escalateToWaterRescue, openOrUpdateTask, type Task } from "./task.js";

const now = new Date("2024-09-13T10:00:00Z");
const dir: Directory = {
  organisations: [
    { id: "hzs", name: "Regional fire and rescue", kind: "fire_rescue", coverage: "region" },
    { id: "jsdh", name: "Krnov volunteer firefighters", kind: "volunteer_fire", coverage: ["krnov"] },
  ],
  facilities: [],
  teams: [
    { id: "boat", organisationId: "hzs", name: "Water rescue", baseFacilityId: null, capabilities: ["boat", "transport"] },
    { id: "vol", organisationId: "jsdh", name: "Volunteers 1", baseFacilityId: null, capabilities: ["generator"] },
  ],
};
const user = (...grants: RoleGrant[]): User => ({ id: "u", name: "U", email: null, organisation: "", grants });
const responder = (teamId: string) => user({ role: "responder", municipalityId: null, teamId });
const dispatcher = (organisationId: string) => user({ role: "dispatcher", municipalityId: null, organisationId });
const task = (over: Partial<Task> = {}): Task => ({
  ...openOrUpdateTask(null, { reason: "needs_help", bring: ["generator"] }, { id: "t", alertId: "a", municipalityId: "krnov", personId: "p", now }),
  ...over,
});

describe("task access", () => {
  it("lets responders in the area see open tasks without names, and take them", () => {
    expect(taskAccess(responder("vol"), task(), dir)).toEqual({ see: true, details: false, claim: true, assign: false, progress: false, acknowledge: false, accept: false });
  });

  it("shows the person and allows updates only to the team that has the task", () => {
    const t = task({ teamId: "vol", state: "assigned" });
    expect(taskAccess(responder("vol"), t, dir)).toMatchObject({ details: true, progress: false, accept: true, claim: false });
    expect(taskAccess(responder("boat"), t, dir).see).toBe(false);
  });

  it("keeps a cut-off person for teams with a boat", () => {
    const t = escalateToWaterRescue(task({ teamId: "vol", state: "en_route" }), { now, reason: "Road under water", walkRemainingM: 140 });
    expect(taskAccess(responder("vol"), t, dir).claim).toBe(false);
    expect(taskAccess(responder("boat"), t, dir).claim).toBe(true);
  });

  it("limits dispatchers to their area, and names to their own teams' tasks", () => {
    const elsewhere = task({ municipalityId: "jesenik" });
    expect(taskAccess(dispatcher("jsdh"), elsewhere, dir).see).toBe(false);
    expect(taskAccess(dispatcher("hzs"), elsewhere, dir)).toMatchObject({ see: true, acknowledge: true, assign: false, details: false });
    expect(taskAccess(dispatcher("hzs"), task({ teamId: "boat", state: "assigned" }), dir)).toMatchObject({ details: true, progress: false });
  });

  it("lets officers follow their town's tasks without handling them", () => {
    expect(taskAccess(user(officerGrant("krnov")), task(), dir)).toEqual({ see: true, details: false, claim: false, assign: false, progress: false, acknowledge: false, accept: false });
  });
});

describe("task lifecycle", () => {
  it("goes open → assigned → en route → on scene → done, and finishing needs a note", () => {
    let t = assignTask(task(), "vol", now);
    t = advanceTask(t, "en_route", { now, by: "u" });
    t = advanceTask(t, "on_scene", { now, by: "u" });
    expect(() => advanceTask(t, "done", { now, by: "u" })).toThrow();
    t = advanceTask(t, "done", { now, by: "u", note: "Generator delivered" });
    expect(t).toMatchObject({ state: "done", completionNote: "Generator delivered", completedBy: "u" });
  });

  it("can't start before a team has it, and can't go back", () => {
    expect(() => advanceTask(task(), "en_route", { now, by: "u" })).toThrow(/team first/);
    const t = advanceTask(assignTask(task(), "vol", now), "on_scene", { now, by: "u" });
    expect(() => advanceTask(t, "en_route", { now, by: "u" })).toThrow();
  });

  it("hands a cut-off person to water rescue: back in the queue, unassigned", () => {
    const t = escalateToWaterRescue(assignTask(task(), "vol", now), { now, reason: "Route ends in the water", walkRemainingM: 140 });
    expect(t).toMatchObject({ state: "open", teamId: null, escalation: { kind: "water_rescue", walkRemainingM: 140 } });
  });
});

describe("following a municipality's response picture", () => {
  it("is open to coordinators of the town and to members of organisations that cover it", async () => {
    const { canFollowResponse } = await import("./access.js");
    expect(canFollowResponse(responder("vol"), "krnov", dir)).toBe(true);
    expect(canFollowResponse(responder("vol"), "jesenik", dir)).toBe(false);
    expect(canFollowResponse(dispatcher("hzs"), "jesenik", dir)).toBe(true);
    expect(canFollowResponse(user(officerGrant("krnov")), "krnov", dir)).toBe(true);
    expect(canFollowResponse(user({ role: "grid_operator", municipalityId: null }), "krnov", dir)).toBe(true);
  });
});
