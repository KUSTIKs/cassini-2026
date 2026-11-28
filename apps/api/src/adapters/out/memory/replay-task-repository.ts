import type { MunicipalityRepository } from "../../../application/ports/out/municipality-repository.js";
import type { TaskRepository } from "../../../application/ports/out/routing-task-repository.js";
import type { Task } from "../../../domain/routing-task.js";
import { InMemoryTaskRepository } from "./in-memory-routing-repositories.js";

/**
 * DRIVEN ADAPTER for the replay demo: the crew's tasks, in memory, attached to the real municipality.
 * Municipalities get their id when an admin creates them (the team's setup flow), so the replay tasks
 * wait until a municipality with this name exists, then take its id. Until then: no tasks.
 * Replaced by a Postgres repository once Flow 3 creates tasks from alerts.
 */
export class ReplayTaskRepository implements TaskRepository {
  private store: InMemoryTaskRepository | null = null;

  constructor(
    private readonly municipalities: MunicipalityRepository,
    private readonly seed: (municipalityId: string) => Task[],
    private readonly municipalityName = "Krnov",
  ) {}

  async findById(id: string) {
    return (await this.ready())?.findById(id) ?? null;
  }

  async findOpen(filter: { crewId?: string } = {}) {
    return (await this.ready())?.findOpen(filter) ?? [];
  }

  async save(task: Task) {
    const store = await this.ready();
    if (!store) throw new Error(`No "${this.municipalityName}" municipality yet; replay tasks can't be saved`);
    await store.save(task);
  }

  private async ready(): Promise<InMemoryTaskRepository | null> {
    if (this.store) return this.store;
    const wanted = this.municipalityName.trim().toLowerCase();
    const municipality = (await this.municipalities.list()).find((m) => m.name.trim().toLowerCase() === wanted);
    if (!municipality) return null;
    this.store = new InMemoryTaskRepository(this.seed(municipality.id));
    return this.store;
  }
}
