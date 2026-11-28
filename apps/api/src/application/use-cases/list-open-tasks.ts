import { taskAccess, type User } from "../../domain/access.js";
import { teamById } from "../../domain/response.js";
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
    const views = await Promise.all(visible.map(async ({ task, access }): Promise<OpenTaskView> => {
      let person: OpenTaskView["person"] = null;
      if (access.details) {
        const [record] = await this.deps.register.getPeople(task.municipalityId, [task.personId]);
        if (record) {
          person = { fullName: record.fullName, address: record.address, phone: record.phone };
          await this.deps.audit.append({ id: this.deps.newId(), at: now, userId: actor.id, action: "view_person", alertId: task.alertId, personId: task.personId });
        }
      }
      return {
        task: routes.get(task.id)!,
        response: { task, teamName: teamById(dir, task.teamId)?.name ?? null, lastEvent: lastByTask.get(task.id) ?? null },
        access,
        destination: await this.deps.people.findLocation(task.personId),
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
