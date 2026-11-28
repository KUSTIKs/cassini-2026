import { describe, expect, it } from "vitest";
import { createMunicipality } from "../../../domain/municipality.js";
import { krnovTasks } from "./krnov-replay.js";
import { InMemoryMunicipalityRepository } from "./repositories.js";
import { ReplayTaskRepository } from "./replay-task-repository.js";

const krnov = (id: string) =>
  createMunicipality(
    { name: "Krnov", region: "Moravian-Silesian", contact: { name: "Duty officer", phone: "+420 123 456 789" } },
    { id, now: new Date("2024-09-01T00:00:00Z") },
  );

describe("ReplayTaskRepository", () => {
  it("has no tasks until an admin sets up a municipality named Krnov", async () => {
    const repo = new ReplayTaskRepository(new InMemoryMunicipalityRepository(), krnovTasks);
    expect(await repo.findOpen()).toEqual([]);
    expect(await repo.findById("T-KRN-1")).toBeNull();
  });

  it("attaches the replay tasks to that municipality's real id", async () => {
    const municipalities = new InMemoryMunicipalityRepository();
    await municipalities.create(krnov("m-123"));
    const repo = new ReplayTaskRepository(municipalities, krnovTasks);
    const open = await repo.findOpen();
    expect(open.map((t) => t.id)).toEqual(["T-KRN-1", "T-KRN-2", "T-KRN-3"]);
    expect(open.every((t) => t.municipalityId === "m-123")).toBe(true);
    const t = (await repo.findById("T-KRN-1"))!;
    await repo.save({ ...t, state: "en_route" });
    expect((await repo.findById("T-KRN-1"))!.state).toBe("en_route");
  });
});
