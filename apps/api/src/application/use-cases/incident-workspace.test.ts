import { describe, expect, it, vi } from "vitest";
import { InMemoryAlertRepository, InMemoryAuditRepository, InMemoryContactRepository, InMemoryDirectoryRepository, InMemoryMunicipalityRepository, InMemoryTaskRepository, InMemoryUserRepository } from "../../adapters/out/memory/repositories.js";
import { InMemoryIncidentCoordinationRepository } from "../../adapters/out/memory/incident-coordination-repository.js";
import type { User } from "../../domain/access.js";
import { createMunicipality } from "../../domain/municipality.js";
import { openOrUpdateTask } from "../../domain/task.js";
import { GetIncidentWorkspaceUseCase, UpdateIncidentCoordinationUseCase } from "./incident-workspace.js";
import { RespondToTaskUseCase } from "./respond-to-task.js";

const now = new Date("2024-09-12T06:00:00Z");
const user = (id: string, grants: User["grants"]): User => ({ id, name: id, grants, email: null, organisation: "Demo" });
const officer = user("officer", [{ role: "municipality_officer", municipalityId: "town" }]);
const dispatch = user("dispatch", [{ role: "dispatcher", municipalityId: null, organisationId: "fire" }]);
const responder = user("responder", [{ role: "responder", municipalityId: null, teamId: "crew" }]);
const grid = user("grid", [{ role: "grid_operator", municipalityId: null }]);

const build = async () => {
  const deps = { alerts: new InMemoryAlertRepository(), municipalities: new InMemoryMunicipalityRepository(),
    tasks: new InMemoryTaskRepository(), contacts: new InMemoryContactRepository(), users: new InMemoryUserRepository(),
    directory: new InMemoryDirectoryRepository(), coordination: new InMemoryIncidentCoordinationRepository(),
    audit: new InMemoryAuditRepository(), clock: () => now, newId: () => crypto.randomUUID() };
  await deps.municipalities.create(createMunicipality({ name: "Town", region: "Region", contact: { name: "Officer", phone: "+420 123 456 789" } }, { id: "town", now }));
  await deps.alerts.save({ id: "alert", municipalityId: "town", status: "active", openedAt: now, updatedAt: now, signalIds: [], people: [], substations: [] });
  await deps.directory.saveOrganisation({ id: "fire", name: "Fire service", kind: "fire_rescue", coverage: ["town"] });
  await deps.directory.saveOrganisation({ id: "ambulance", name: "Ambulance", kind: "ambulance", coverage: ["town"] });
  await deps.directory.saveTeam({ id: "crew", organisationId: "fire", name: "Fire crew", baseFacilityId: null, capabilities: ["generator"] });
  await deps.directory.saveTeam({ id: "other", organisationId: "ambulance", name: "Other crew", baseFacilityId: null, capabilities: ["transport"] });
  for (const u of [officer, dispatch, responder, grid]) await deps.users.create(u);
  await deps.tasks.save(openOrUpdateTask(null, { reason: "needs_help", bring: ["generator"] }, { id: "task", alertId: "alert", municipalityId: "town", personId: "private-person", now }));
  return { ...deps, get: new GetIncidentWorkspaceUseCase(deps), coordinate: new UpdateIncidentCoordinationUseCase(deps), respond: new RespondToTaskUseCase(deps) };
};

describe("incident coordination and acknowledgement", () => {
  it("distinguishes dispatch acknowledgement, assignment, team acceptance and progress", async () => {
    const d = await build();
    const act = (actor: User, action: Parameters<typeof d.respond.execute>[1]) => d.respond.execute(actor, action);
    expect((await d.get.execute(officer, "alert")).attention.awaitingAcknowledgement).toBe(1);
    await expect(act(dispatch, { taskId: "task", action: "assign", teamId: "crew" })).rejects.toThrow();
    await act(dispatch, { taskId: "task", action: "acknowledge", organisationId: "fire" });
    expect((await d.get.execute(officer, "alert")).attention).toMatchObject({ awaitingAcknowledgement: 0, awaitingAssignment: 1 });
    await expect(act(dispatch, { taskId: "task", action: "assign", teamId: "other" })).rejects.toThrow();
    await act(dispatch, { taskId: "task", action: "assign", teamId: "crew" });
    expect((await d.get.execute(officer, "alert")).attention.awaitingAcceptance).toBe(1);
    await expect(act(dispatch, { taskId: "task", action: "accept" })).rejects.toThrow();
    await expect(act(responder, { taskId: "task", action: "start" })).rejects.toThrow();
    await act(responder, { taskId: "task", action: "accept", etaMinutes: 25 });
    const accepted = await d.tasks.get("task");
    expect(accepted?.acceptance?.expectedArrivalAt).toEqual(new Date(now.getTime() + 25 * 60_000));
    await act(responder, { taskId: "task", action: "start" });
    const v = await d.get.execute(officer, "alert");
    expect(v.attention).toMatchObject({ awaitingAcceptance: 0, inProgress: 1 });
    expect(v.participants).toEqual([{ id: "fire", name: "Fire service", requests: 1, accepted: 1 }]);
    expect((await d.tasks.events({ taskId: "task" })).map(e => e.kind)).toEqual(["acknowledged", "assigned", "accepted", "status"]);
  });

  it("makes retries idempotent and rejects concurrent acknowledgements even at a frozen clock", async () => {
    const d = await build();
    const original = (await d.tasks.get("task"))!;
    await d.respond.execute(dispatch, { taskId: "task", action: "acknowledge", organisationId: "fire" });
    await d.respond.execute(dispatch, { taskId: "task", action: "acknowledge", organisationId: "fire" });
    expect(await d.tasks.replace(original, { ...original, teamId: "other" }, [])).toBe(false);
    expect(await d.tasks.events({ taskId: "task" })).toHaveLength(1);
  });

  it("keeps self-claim explicit acceptance and resets ownership for rescue", async () => {
    const d = await build();
    await d.respond.execute(responder, { taskId: "task", action: "claim" });
    expect((await d.tasks.get("task"))?.acceptance).toBeTruthy();
    await d.respond.execute(responder, { taskId: "task", action: "cannot_reach", note: "Bridge blocked" });
    expect(await d.tasks.get("task")).toMatchObject({ acknowledgement: null, acceptance: null, teamId: null, state: "open" });
  });

  it("requires fresh acceptance after reassignment and refuses another organisation's claim", async () => {
    const d = await build();
    await d.respond.execute(responder, { taskId: "task", action: "claim" });
    await d.directory.saveTeam({ id: "relief", organisationId: "fire", name: "Relief crew", baseFacilityId: null, capabilities: ["generator"] });
    await d.respond.execute(dispatch, { taskId: "task", action: "assign", teamId: "relief" });
    expect(await d.tasks.get("task")).toMatchObject({ teamId: "relief", acceptance: null, state: "assigned" });
    await expect(d.respond.execute(responder, { taskId: "task", action: "start" })).rejects.toThrow();
    const outsider = user("outsider", [{ role: "responder", municipalityId: null, teamId: "other" }]);
    await d.tasks.save(openOrUpdateTask(null, { reason: "needs_help", bring: ["oxygen"] }, { id: "unassigned", alertId: "alert", municipalityId: "town", personId: "p2", now }));
    await d.respond.execute(dispatch, { taskId: "unassigned", action: "acknowledge", organisationId: "fire" });
    await expect(d.respond.execute(outsider, { taskId: "unassigned", action: "claim" })).rejects.toThrow();
  });

  it("restricts coordination and preserves an explicit handover journal under a version guard", async () => {
    const d = await build();
    await expect(d.coordinate.execute(dispatch, "alert", { action: "coordinate", expectedVersion: 0 })).rejects.toThrow();
    const first = await d.coordinate.execute(officer, "alert", { action: "coordinate", expectedVersion: 0 });
    expect(first.coordinatorId).toBe(officer.id);
    const admin = user("admin", [{ role: "regional_admin", municipalityId: null }]);
    await expect(d.coordinate.execute(admin, "alert", { action: "coordinate", expectedVersion: 0 })).rejects.toThrow(/changed/);
    const second = await d.coordinate.execute(admin, "alert", { action: "coordinate", expectedVersion: first.version });
    expect(second.events.map(e => e.text)).toEqual(["Started coordinating the incident", "Took over incident coordination"]);
    vi.spyOn(d.coordination, "save").mockResolvedValueOnce(false);
    await expect(d.coordinate.execute(admin, "alert", { action: "summary", expectedVersion: second.version, summary: "Prioritise oxygen" })).rejects.toThrow(/changed/);
  });

  it("keeps names and request details out of the grid view, and refuses out-of-area and closed writes", async () => {
    const d = await build();
    const v = await d.get.execute(grid, "alert");
    expect(v.requests).toEqual([]);
    expect(v.participants).toEqual([]);
    const otherOfficer = user("other", [{ role: "municipality_officer", municipalityId: "elsewhere" }]);
    await expect(d.get.execute(otherOfficer, "alert")).rejects.toThrow();
    await expect(d.respond.execute(officer, { taskId: "task", action: "acknowledge", organisationId: "fire" })).rejects.toThrow();
    await d.alerts.save({ ...(await d.alerts.get("alert"))!, status: "closed" });
    await expect(d.respond.execute(dispatch, { taskId: "task", action: "acknowledge", organisationId: "fire" })).rejects.toThrow(/active/);
    await expect(d.coordinate.execute(officer, "alert", { action: "coordinate", expectedVersion: 0 })).rejects.toThrow(/closed/);
  });
});
