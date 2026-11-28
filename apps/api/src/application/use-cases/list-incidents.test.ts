import { describe, expect, it, vi } from "vitest";
import { InMemoryAlertRepository, InMemoryContactRepository, InMemoryMunicipalityRepository, InMemoryTaskRepository } from "../../adapters/out/memory/repositories.js";
import { officerGrant, type User } from "../../domain/access.js";
import type { Alert } from "../../domain/alert.js";
import type { ExposedPerson } from "../../domain/exposure.js";
import { createMunicipality } from "../../domain/municipality.js";
import { ListIncidentsUseCase } from "./list-incidents.js";

const at = new Date("2024-09-12T06:00:00Z");
const user = (...grants: User["grants"]): User => ({ id: "u", name: "Officer", email: null, organisation: "Town", grants });
const person = (id: string, hours: number): ExposedPerson => ({
  personId: id, rank: 1, substationRef: "w1", device: "ventilator", backupHours: 2,
  hoursUntilOutage: Math.max(0, hours - 2), hoursLeft: hours, livesAlone: true,
  mobility: "limited", floor: 0, homeInZone: false, reason: "ventilator",
});
const build = async () => {
  const deps = {
    municipalities: new InMemoryMunicipalityRepository(), alerts: new InMemoryAlertRepository(),
    contacts: new InMemoryContactRepository(), tasks: new InMemoryTaskRepository(),
  };
  for (const [id, name, hours] of [["a", "Krnov", 20], ["b", "Jeseník", 5]] as const) {
    await deps.municipalities.create(createMunicipality({
      name, region: "Region", contact: { name: "Officer", phone: "+420 123 456 789" },
    }, { id, now: at }));
    const alert: Alert = {
      id: `alert-${id}`, municipalityId: id, status: "active", openedAt: at, updatedAt: at, signalIds: [],
      substations: [{ osmRef: "w1", hoursUntilOutage: hours - 2, signalIds: [] }],
      people: [person(`person-${id}`, hours)],
    };
    await deps.alerts.save(alert);
  }
  return { ...deps, list: new ListIncidentsUseCase(deps) };
};

describe("incidents overview", () => {
  it("filters municipality grants before reading incidents and returns no personal details", async () => {
    const deps = await build();
    const read = vi.spyOn(deps.alerts, "listByMunicipality");
    const list = await deps.list.execute(user(officerGrant("a")));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "alert-a", municipalityName: "Krnov", people: 1, notContacted: 1 });
    expect(read.mock.calls).toEqual([["a"]]);
    expect(list[0]).not.toHaveProperty("personId");
    expect(list[0]).not.toHaveProperty("details");
    read.mockClear();
    expect(await deps.list.execute(user())).toEqual([]);
    expect(read).not.toHaveBeenCalled();
  });

  it("lets regional and grid roles compare incidents by shortest remaining time, excluding closed alerts", async () => {
    const deps = await build();
    for (const role of ["regional_admin", "grid_operator"] as const)
      expect((await deps.list.execute(user({ role, municipalityId: null }))).map((i) => i.id)).toEqual(["alert-b", "alert-a"]);
    await deps.alerts.save({ ...(await deps.alerts.get("alert-b"))!, status: "closed" });
    expect((await deps.list.execute(user(officerGrant("a"), officerGrant("b")))).map((i) => i.id)).toEqual(["alert-a"]);
  });

  it("summarizes the latest call outcomes, counts open tasks and removes away people from urgency", async () => {
    const deps = await build();
    const alert = (await deps.alerts.get("alert-a"))!;
    await deps.alerts.save({ ...alert, people: [person("away", 1), person("help", 10), person("retry", 20)] });
    await deps.contacts.append({ alertId: alert.id, personId: "away", state: "away", at, by: "u", bring: [], note: null });
    await deps.contacts.append({ alertId: alert.id, personId: "help", state: "not_reached", at, by: "u", bring: [], note: null });
    await deps.contacts.append({ alertId: alert.id, personId: "help", state: "needs_help", at: new Date(at.getTime() + 1000), by: "u", bring: ["oxygen"], note: null });
    await deps.contacts.append({ alertId: alert.id, personId: "retry", state: "not_reached", at, by: "u", bring: [], note: null });
    for (const state of ["open", "done"] as const)
      await deps.tasks.save({ id: state, alertId: alert.id, municipalityId: "a", personId: "help", reason: "needs_help", bring: ["oxygen"], state,
        teamId: null, assignedAt: null, escalation: null, createdAt: at, updatedAt: at, completionNote: null, completedAt: null, completedBy: null });
    expect((await deps.list.execute(user(officerGrant("a"))))[0]).toMatchObject({
      people: 3, shortestHoursLeft: 10, needsHelp: 1, notReached: 1, notContacted: 0, openTasks: 1,
    });
    for (const personId of ["help", "retry"])
      await deps.contacts.append({ alertId: alert.id, personId, state: "away", at: new Date(at.getTime() + 2000), by: "u", bring: [], note: null });
    expect((await deps.list.execute(user(officerGrant("a"))))[0]!.shortestHoursLeft).toBeNull();
  });
});
