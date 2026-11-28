import { describe, expect, it, vi } from "vitest";
import { InMemoryAlertRepository, InMemoryTaskRepository } from "../../adapters/out/memory/repositories.js";
import type { User } from "../../domain/access.js";
import type { Alert } from "../../domain/alert.js";
import type { Task } from "../../domain/task.js";
import { currentTaskByPerson } from "../alert-people.js";
import { SetTaskProgressUseCase } from "./set-task-progress.js";

const at = new Date("2024-09-12T06:00:00Z");
const officer: User = { id: "officer", name: "Officer", email: null, organisation: "Town", grants: [{ role: "municipality_officer", municipalityId: "town" }] };
const task: Task = { id: "job", alertId: "alert", municipalityId: "town", personId: "person",
  reason: "needs_help", bring: ["oxygen"], state: "open", createdAt: at, updatedAt: at };
const build = () => {
  const tasks = new InMemoryTaskRepository(), alerts = new InMemoryAlertRepository();
  tasks.items.set(task.id, task);
  alerts.items.set(task.alertId, { id: task.alertId, municipalityId: "town", status: "active", openedAt: at, updatedAt: at,
    signalIds: [], substations: [], people: [{ personId: "person", rank: 1, substationRef: "w1", device: "ventilator", backupHours: 2, hoursUntilOutage: 40, hoursLeft: 42, livesAlone: true, mobility: "limited", floor: 0, homeInZone: false, reason: "test" }] } satisfies Alert);
  return { tasks, alerts, useCase: new SetTaskProgressUseCase({ tasks, alerts, clock: () => at }) };
};

describe("crew task progress", () => {
  it("persists en route and completion, including a required trimmed note and who/when", async () => {
    const { tasks, useCase } = build();
    expect(await useCase.execute(officer, { taskId: task.id, state: "en_route" })).toMatchObject({ state: "en_route", bring: ["oxygen"] });
    await expect(useCase.execute(officer, { taskId: task.id, state: "done", note: "  " })).rejects.toThrow("Describe");
    const done = await useCase.execute(officer, { taskId: task.id, state: "done", note: " Delivered oxygen. " });
    expect(done).toMatchObject({ state: "done", completedAt: at, completedBy: officer.id, completionNote: "Delivered oxygen." });
    expect(await tasks.findOpen(task.alertId, task.personId)).toBeNull();
    expect(currentTaskByPerson(await tasks.listByAlert(task.alertId)).get(task.personId)).toEqual(done);
  });

  it("allows direct completion, retries safely and refuses reopening a completed task", async () => {
    const { tasks, useCase } = build();
    const update = vi.spyOn(tasks, "transition");
    await useCase.execute(officer, { taskId: task.id, state: "done", note: "Family collected the person." });
    await useCase.execute(officer, { taskId: task.id, state: "done", note: "Family collected the person." });
    expect(update).toHaveBeenCalledTimes(1);
    await expect(useCase.execute(officer, { taskId: task.id, state: "en_route" })).rejects.toThrow("already completed");
  });

  it("refuses grid users, other towns, closed alerts and unknown tasks", async () => {
    const { tasks, alerts, useCase } = build();
    const update = vi.spyOn(tasks, "transition");
    for (const grants of [[{ role: "grid_operator", municipalityId: null }], [{ role: "municipality_officer", municipalityId: "other" }]] as const)
      await expect(useCase.execute({ ...officer, grants }, { taskId: task.id, state: "en_route" })).rejects.toThrow("role");
    await expect(useCase.execute(officer, { taskId: "missing", state: "en_route" })).rejects.toThrow("not found");
    alerts.items.set(task.alertId, { ...alerts.items.get(task.alertId)!, status: "closed" });
    await expect(useCase.execute(officer, { taskId: task.id, state: "en_route" })).rejects.toThrow("no longer active");
    expect(update).not.toHaveBeenCalled();
  });

  it("reports a concurrent transition instead of overwriting it", async () => {
    const { tasks, useCase } = build();
    vi.spyOn(tasks, "transition").mockResolvedValue(null);
    await expect(useCase.execute(officer, { taskId: task.id, state: "en_route" })).rejects.toThrow("Refresh");
  });

  it("shows a new open task in preference to an earlier completion on the mayor's list", () => {
    const completed = { ...task, state: "done" as const, completionNote: "Delivered oxygen." };
    const reopened = { ...task, id: "new-job" };
    expect(currentTaskByPerson([reopened, completed]).get(task.personId)?.id).toBe("new-job");
  });
});
