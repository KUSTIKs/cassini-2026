import { randomUUID } from "node:crypto";
import { PostgresIncidentCoordinationRepository } from "./incident-coordination-repository.js";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { RespondToTaskUseCase } from "../../../application/use-cases/respond-to-task.js";
import { PostgresDirectoryRepository } from "./directory-repository.js";
import { PostgresUserRepository } from "./user-repository.js";
import { SetContactStatusUseCase } from "../../../application/use-cases/alert-person.js";
import { ListOpenTasksUseCase } from "../../../application/use-cases/list-open-tasks.js";
import { PlanTaskRouteUseCase } from "../../../application/use-cases/plan-task-route.js";
import type { User } from "../../../domain/access.js";
import type { ExposedPerson } from "../../../domain/exposure.js";
import { createDb, type Db } from "./client.js";
import { PostgresAlertRepository } from "./alert-repository.js";
import { PostgresAuditRepository, PostgresContactRepository, PostgresTaskRepository } from "./flow3-repositories.js";
import { PostgresRegisterRepository } from "./register-repository.js";
import { PostgresPersonLocationRepository } from "./person-location-repository.js";
import { PostgresRoutingTaskRepository } from "./routing-task-repository.js";
import { PostgresSignalRepository } from "./signal-repository.js";
import { alerts, municipalities, organisations, registeredPeople, taskRoutes, teams } from "./schema.js";

/** Opt in with TEST_DATABASE_URL against a migrated database. Every write rolls back. */
describe.skipIf(!process.env.TEST_DATABASE_URL)("Postgres: mayor-to-crew task flow", () => {
  it("shares tasks and locations, persists routes without overwriting supplies, and cascades reset", async () => {
    const root = createDb(process.env.TEST_DATABASE_URL!);
    const municipalityId = randomUUID(), alertId = randomUUID(), personId = randomUUID(), otherPersonId = randomUUID();
    const now = new Date("2024-09-12T06:00:00Z");
    const officer: User = { id: randomUUID(), name: "Test officer", email: null, organisation: "Town",
      grants: [{ role: "municipality_officer", municipalityId }] };
    const orgId = randomUUID(), teamId = randomUUID();
    const responder: User = { id: randomUUID(), name: "Test responder", email: null, organisation: "Fire service",
      grants: [{ role: "responder", municipalityId: null, teamId }] };
    const rollback = new Error("rollback test");
    try {
      await expect(root.db.transaction(async (tx) => {
        const db = tx as unknown as Db;
        await tx.insert(municipalities).values({ id: municipalityId, name: "Test town", region: "Test region",
          contactName: "Test officer", contactPhone: "+420 000 000 000", createdAt: now });
        const entries = [personId, otherPersonId].map((id): ExposedPerson => ({
          personId: id, rank: 1, substationRef: "w1", device: "ventilator", backupHours: 2, hoursUntilOutage: 40,
          hoursLeft: 42, livesAlone: true, floor: 0, mobility: "limited", homeInZone: false, reason: "test",
        }));
        await tx.insert(alerts).values({ id: alertId, municipalityId, status: "active", openedAt: now, updatedAt: now,
          signalIds: [], substations: [], people: entries });
        await tx.insert(registeredPeople).values([personId, otherPersonId].map((id) => ({
          id, municipalityId, externalRef: id, fullName: "Synthetic test person", address: "Synthetic address",
          lng: 17.705, lat: 50.099, device: "ventilator" as const, backupHours: 2, livesAlone: true, floor: 0,
          mobility: "limited" as const, phone: "+420 000 000 000", substationRef: "w1", importedAt: now,
        })));
        const deps = {
          alerts: new PostgresAlertRepository(db), register: new PostgresRegisterRepository(db),
          contacts: new PostgresContactRepository(db), tasks: new PostgresTaskRepository(db), audit: new PostgresAuditRepository(db),
          clock: () => now, newId: randomUUID,
        };
        await tx.insert(organisations).values({ id: orgId, name: "Test fire service", kind: "fire_rescue", coverage: "region" });
        await tx.insert(teams).values({ id: teamId, organisationId: orgId, name: "Test crew", baseFacilityId: null, capabilities: ["generator", "oxygen"] });
        const directory = new PostgresDirectoryRepository(db);
        const calls = new SetContactStatusUseCase(deps);
        const routingTasks = new PostgresRoutingTaskRepository(db);
        const locations = new PostgresPersonLocationRepository(db);
        const list = new ListOpenTasksUseCase({ routing: routingTasks, tasks: deps.tasks, directory, people: locations, register: deps.register, audit: deps.audit, clock: deps.clock, newId: deps.newId });
        const created = await calls.execute(officer, { alertId, personId, state: "needs_help", bring: ["oxygen"] });
        const taskId = created.task!.id;
        const own = (await list.execute(officer, {})).find((v) => v.task.id === taskId)!;
        // The officer follows the task; names in the queue are for the team that has it.
        expect(own).toMatchObject({ task: { id: taskId, bring: ["oxygen"] }, person: null, access: { see: true, claim: false } });
        expect(own.destination![0]).toBeCloseTo(17.705);
        const respond = new RespondToTaskUseCase({ tasks: deps.tasks, directory, audit: deps.audit, users: new PostgresUserRepository(db), clock: deps.clock, newId: deps.newId });
        const beforeClaim = (await deps.tasks.get(taskId))!;
        await respond.execute(responder, { taskId, action: "claim" });
        expect((await deps.tasks.get(taskId))?.acknowledgement?.organisationId).toBe(orgId);
        expect((await deps.tasks.get(taskId))?.acceptance?.at).toEqual(now);
        expect(await deps.tasks.replace(beforeClaim, beforeClaim, [])).toBe(false);
        const coordination = new PostgresIncidentCoordinationRepository(db);
        const coordinated = { alertId, coordinatorId: officer.id, summary: "Prioritise oxygen", version: 1,
          events: [{ id: randomUUID(), actorId: officer.id, at: now, text: "Started coordinating" }] };
        expect(await coordination.save(0, coordinated)).toBe(true);
        expect(await coordination.save(0, coordinated)).toBe(false);
        expect(await coordination.get(alertId)).toEqual(coordinated);
        const mine = (await list.execute(responder, {})).find((v) => v.task.id === taskId)!;
        expect(mine.person).toMatchObject({ fullName: "Synthetic test person" });
        expect((await deps.audit.listByAlert(alertId)).some((e) => e.action === "view_person" && e.userId === responder.id)).toBe(true);
        expect((await deps.tasks.events({ taskId })).map((e) => e.kind)).toEqual(["created", "accepted"]);
        const other: User = { ...officer, grants: [{ role: "municipality_officer", municipalityId: randomUUID() }] };
        expect(await list.execute(other, {})).not.toEqual(expect.arrayContaining([expect.objectContaining({ task: expect.objectContaining({ id: taskId }) })]));
        const grid: User = { ...officer, grants: [{ role: "grid_operator", municipalityId: null }] };
        // The grid operator holds the register, not the response: no tasks in their queue.
        expect((await list.execute(grid, {})).some((v) => v.task.id === taskId)).toBe(false);

        const plan = new PlanTaskRouteUseCase(routingTasks, locations, new PostgresSignalRepository(db), {
          route: async ({ from, to }) => ({ line: { type: "LineString", coordinates: [from, to] },
            distanceM: 1000, durationS: 120, endPoint: to, destinationInHazard: false, walkRemainingM: null, provider: "test" }),
        }, [17.68, 50.10]);
        const routed = await plan.execute(officer, { taskId, now });
        expect(routed.route!.to[0]).toBeCloseTo(17.705);
        expect((await new PostgresRoutingTaskRepository(db).findById(taskId))!.route).toEqual(routed.route);

        // A stale routing save must not overwrite supplies added by a later call.
        await calls.execute(officer, { alertId, personId, state: "needs_help", bring: ["generator"] });
        await routingTasks.save(routed);
        expect((await deps.tasks.findOpen(alertId, personId))!.bring).toEqual(["oxygen", "generator"]);
        expect((await routingTasks.findById(taskId))!.bring).toEqual(["oxygen", "generator"]);
        for (let i = 0; i < 3; i++) await calls.execute(officer, { alertId, personId: otherPersonId, state: "not_reached" });
        const door = (await list.execute(officer, {})).find((v) => v.task.personId === otherPersonId)!;
        expect(door.task.bring).toEqual(["door_check"]);
        await expect(respond.execute(officer, { taskId, action: "start" })).rejects.toThrow();
        await respond.execute(responder, { taskId, action: "start" });
        expect((await routingTasks.findById(taskId))!.state).toBe("en_route");
        await respond.execute(responder, { taskId, action: "finish", note: "Delivered oxygen and confirmed backup." });
        const completed = (await new PostgresTaskRepository(db).get(taskId))!;
        expect(completed).toMatchObject({ state: "done", teamId, completedBy: responder.id, completedAt: now,
          completionNote: "Delivered oxygen and confirmed backup." });
        expect((await deps.audit.listByAlert(alertId)).some((e) => e.action === "status_change" && e.userId === responder.id)).toBe(true);
        expect((await routingTasks.findOpen()).some((t) => t.id === taskId)).toBe(false);
        await expect(plan.execute(officer, { taskId, now })).rejects.toThrow("done");
        await tx.update(alerts).set({ status: "closed" }).where(eq(alerts.id, alertId));
        expect(await routingTasks.findById(door.task.id)).toBeNull();
        await tx.delete(alerts).where(eq(alerts.id, alertId));
        expect((await coordination.get(alertId)).version).toBe(0);
        expect(await tx.select().from(taskRoutes).where(eq(taskRoutes.taskId, taskId))).toHaveLength(0);
        throw rollback;
      })).rejects.toBe(rollback);
      expect(await root.db.select().from(municipalities).where(eq(municipalities.id, municipalityId))).toHaveLength(0);
    } finally { await root.close(); }
  });
});
