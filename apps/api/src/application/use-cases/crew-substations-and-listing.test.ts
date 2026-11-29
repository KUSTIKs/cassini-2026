import { describe, expect, it } from "vitest";
import { InMemoryPersonLocationRepository, InMemoryTaskRepository } from "../../adapters/out/memory/in-memory-routing-repositories.js";
import { krnovPersonLocations, krnovTasks, REPLAY } from "../../adapters/out/memory/krnov-replay.js";
import {
  InMemoryAuditRepository, InMemoryDirectoryRepository, InMemoryRegisterRepository, InMemorySignalRepository,
  InMemorySubstationRepository, InMemoryTaskRepository as InMemoryResponseTasks,
} from "../../adapters/out/memory/repositories.js";
import { openOrUpdateTask } from "../../domain/task.js";
import { krnovReplaySignals } from "../../adapters/out/signals/krnov-replay-signals.js";
import type { User } from "../../domain/access.js";
import type { Substation } from "../../domain/substation.js";
import { ForbiddenError } from "../errors.js";
import { ListCrewSubstationsUseCase } from "./list-crew-substations.js";
import { ListOpenTasksUseCase } from "./list-open-tasks.js";

const KRNOV = "m-krnov";
const officer = (municipalityId: string): User => ({
  id: `officer-${municipalityId}`, name: "Officer", email: null, organisation: "Town hall",
  grants: [{ role: "municipality_officer", municipalityId }],
});
const GRID: User = { ...officer(KRNOV), grants: [{ role: "grid_operator", municipalityId: null }] };
const ADMIN: User = { ...officer(KRNOV), grants: [{ role: "regional_admin", municipalityId: null }] };

// Real OSM substations (data/osm/krnov-substations.overpass.json): the 110/22 kV "Krnov" lies in the Opava's Q100 zone.
const KRNOV_110: Substation = { osmRef: "way/55375417", name: "Krnov", voltagesKv: [110, 22], operator: "ČEZ Distribuce", location: { lng: 17.6821, lat: 50.0823 } };
const FAR_NORTH: Substation = { osmRef: "way/test-north", name: "North", voltagesKv: [22], operator: null, location: { lng: 17.69, lat: 50.12 } };

const setup = async () => {
  const signals = new InMemorySignalRepository();
  await signals.upsert(await krnovReplaySignals());
  const substations = new InMemorySubstationRepository();
  await substations.replaceForMunicipality(KRNOV, [KRNOV_110, FAR_NORTH]);
  return {
    substationsUseCase: new ListCrewSubstationsUseCase(substations, signals),
    list: (() => {
      const routing = [...krnovTasks(KRNOV), ...krnovTasks("m-other").map((t) => ({ ...t, id: `${t.id}-other` }))];
      // The same tasks as the mayor's list created them (the queue reads these; routing adds the route).
      const tasks = new InMemoryResponseTasks();
      const at = new Date("2024-09-12T12:00:00Z");
      for (const t of routing.filter((r) => r.state !== "done"))
        tasks.items.set(t.id, { ...openOrUpdateTask(null, { reason: "needs_help", bring: t.bring }, { id: t.id, alertId: t.alertId, municipalityId: t.municipalityId, personId: t.personId, now: at }), teamId: t.crewId, state: t.state });
      return new ListOpenTasksUseCase({
        routing: new InMemoryTaskRepository(routing), tasks, directory: new InMemoryDirectoryRepository(),
        people: new InMemoryPersonLocationRepository(krnovPersonLocations()), register: new InMemoryRegisterRepository(),
        audit: new InMemoryAuditRepository(), clock: () => at, newId: () => crypto.randomUUID(),
      });
    })(),
  };
};

describe("ListCrewSubstationsUseCase (their substations + signals)", { timeout: 30_000 }, () => {
  it("marks the Krnov substation as in the forecast flood zone once EFAS warns, and the far one as dry", async () => {
    const { substationsUseCase } = await setup();
    const before = await substationsUseCase.execute(officer(KRNOV), { municipalityId: KRNOV, now: REPLAY.normalDay });
    expect(before.map((s) => s.status)).toEqual(["dry", "dry"]);
    const after = await substationsUseCase.execute(officer(KRNOV), { municipalityId: KRNOV, now: REPLAY.crewsDispatched });
    expect(after.find((s) => s.substation.osmRef === KRNOV_110.osmRef)).toMatchObject({ status: "forecast" });
    expect(after.find((s) => s.substation.osmRef === FAR_NORTH.osmRef)).toMatchObject({ status: "dry" });
  });

  it("follows their access rules: other municipalities' officers are refused", async () => {
    const { substationsUseCase } = await setup();
    await expect(substationsUseCase.execute(officer("m-other-town"), { municipalityId: KRNOV, now: REPLAY.crewsDispatched })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("ListOpenTasksUseCase (their roles)", () => {
  it("shows an officer only their own municipality's tasks", async () => {
    const { list } = await setup();
    const views = await list.execute(officer(KRNOV), {});
    expect(views.map((v) => v.task.id).sort()).toEqual(["T-KRN-1", "T-KRN-2", "T-KRN-3"]);
    expect(views.every((v) => v.access.see && !v.access.claim && !v.access.progress)).toBe(true);
  });

  it("shows the regional admin every municipality's tasks without names, and the grid operator none", async () => {
    const { list } = await setup();
    const all = await list.execute(ADMIN, {});
    expect(all.length).toBe(6);
    expect(all.every((v) => v.person === null && (v.access.acknowledge || v.access.assign))).toBe(true);
    expect(await list.execute(GRID, {})).toEqual([]);
  });
});
