import { taskAccess, type User } from "../../domain/access.js";
import { streetOf } from "../../domain/address.js";
import { distanceMeters } from "../../domain/geo.js";
import { baseOf, teamById } from "../../domain/response.js";
import { teamsOf } from "../../domain/access.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { TaskEvent } from "../../domain/task.js";
import type { ListOpenTasks, OpenTaskView } from "../ports/in/list-open-tasks.js";
import type { AuditRepository } from "../ports/out/audit-repository.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { PersonLocationRepository } from "../ports/out/person-location-repository.js";
import type { RegisterRepository } from "../ports/out/register-repository.js";
import type { TaskRepository as RoutingTaskRepository } from "../ports/out/routing-task-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";
import type { TaskRepository } from "../ports/out/task-repository.js";

type Deps = {
  /** Device and time left come from the alert's ranked list; optional so older tests can omit it. */
  alerts?: AlertRepository;
  routing: RoutingTaskRepository;
  tasks: TaskRepository;
  directory: DirectoryRepository;
  people: PersonLocationRepository;
  register: RegisterRepository;
  audit: AuditRepository;
  clock: () => Date | Promise<Date>;
  newId: IdGenerator;
};

const ORDER = { on_scene: 0, en_route: 1, assigned: 2, open: 3, done: 4 } as const;

/**
 * Flow 4: the queue a responder, dispatcher or officer sees. Visibility and names follow the task
 * policy; opening names here is logged like on the mayor's list.
 */
export class ListOpenTasksUseCase implements ListOpenTasks {
  constructor(private readonly deps: Deps) {}

  async execute(actor: User, { crewId }: { crewId?: string }): Promise<OpenTaskView[]> {
    const [dir, active, routed] = await Promise.all([
      this.deps.directory.load(), this.deps.tasks.listActive(), this.deps.routing.findOpen({}),
    ]);
    const routes = new Map(routed.map((t) => [t.id, t]));
    const visible = active
      .map((task) => ({ task, access: taskAccess(actor, task, dir) }))
      .filter(({ task, access }) => access.see && (!crewId || task.teamId === crewId) && routes.has(task.id));

    const lastByTask = new Map<string, TaskEvent>();
    for (const alertId of new Set(visible.map((v) => v.task.alertId)))
      for (const e of await this.deps.tasks.events({ alertId }))
        if (e.kind !== "position") lastByTask.set(e.taskId, e);

    const now = await this.deps.clock();
    const alerts = new Map(await Promise.all([...new Set(visible.map((v) => v.task.alertId))].map(async (id) => [id, await this.deps.alerts?.get(id) ?? null] as const)));
    const myBase = teamsOf(actor).map((id) => teamById(dir, id)).map((t) => (t ? baseOf(dir, t) : null)).find((b) => b !== null) ?? null;
    // Streets for the whole queue in one read per municipality (names are not used here).
    const streets = new Map<string, string>();
    for (const municipalityId of new Set(visible.map((v) => v.task.municipalityId)))
      for (const r of await this.deps.register.getPeople(municipalityId, visible.filter((v) => v.task.municipalityId === municipalityId).map((v) => v.task.personId)))
        streets.set(r.id, streetOf(r.address));
    const views = await Promise.all(visible.map(async ({ task, access }): Promise<OpenTaskView> => {
      let person: OpenTaskView["person"] = null;
      if (access.details) {
        const [record] = await this.deps.register.getPeople(task.municipalityId, [task.personId]);
        if (record) {
          person = { fullName: record.fullName, address: record.address, phone: record.phone };
          await this.deps.audit.append({ id: this.deps.newId(), at: now, userId: actor.id, action: "view_person", alertId: task.alertId, personId: task.personId });
        }
      }
      const entry = alerts.get(task.alertId)?.people.find((p) => p.personId === task.personId);
      const destination = await this.deps.people.findLocation(task.personId);
      return {
        summary: {
          street: streets.get(task.personId) ?? null,
          device: entry?.device ?? null,
          hoursLeft: entry?.hoursLeft ?? null,
          distanceM: myBase && destination ? Math.round(distanceMeters(myBase.location, { lng: destination[0], lat: destination[1] })) : null,
        },
        task: routes.get(task.id)!,
        response: { task, teamName: teamById(dir, task.teamId)?.name ?? null, lastEvent: lastByTask.get(task.id) ?? null },
        access,
        destination,
        person,
      };
    }));
    // The team's own work first (on scene, en route, assigned), then what's still open; escalations on top of open.
    return views.sort((a, b) =>
      ORDER[a.response.task.state] - ORDER[b.response.task.state] ||
      Number(!!b.response.task.escalation) - Number(!!a.response.task.escalation) ||
      a.response.task.createdAt.getTime() - b.response.task.createdAt.getTime());
  }
}
