import { can, canViewPersonDetails, type User } from "../../domain/access.js";
import type { ListOpenTasks, OpenTaskView } from "../ports/in/list-open-tasks.js";
import type { PersonLocationRepository } from "../ports/out/person-location-repository.js";
import type { TaskRepository } from "../ports/out/routing-task-repository.js";

import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { RegisterRepository } from "../ports/out/register-repository.js";
import type { AuditRepository } from "../ports/out/audit-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";

type Details = { alerts: AlertRepository; register: RegisterRepository; audit: AuditRepository; clock: () => Date | Promise<Date>; newId: IdGenerator };

export class ListOpenTasksUseCase implements ListOpenTasks {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly people: PersonLocationRepository,
    private readonly details?: Details,
  ) {}

  async execute(actor: User, { crewId }: { crewId?: string }): Promise<OpenTaskView[]> {
    const all = await this.tasks.findOpen(crewId === undefined ? {} : { crewId });
    const open = all.filter((t) => can(actor, "municipality.view", t.municipalityId));
    const views = await Promise.all(open.map(async (task): Promise<OpenTaskView> => {
      let person: OpenTaskView["person"] = null;
      if (this.details) {
        const alert = await this.details.alerts.get(task.alertId);
        if (alert && canViewPersonDetails(actor, { alert, personId: task.personId })) {
          const [record] = await this.details.register.getPeople(task.municipalityId, [task.personId]);
          if (record) {
            person = { fullName: record.fullName, address: record.address, phone: record.phone };
            await this.details.audit.append({ id: this.details.newId(), at: await this.details.clock(), userId: actor.id,
              action: "view_person", alertId: task.alertId, personId: task.personId });
          }
        }
      }
      return { task, destination: await this.people.findLocation(task.personId), person, canUpdate: can(actor, "task.update", task.municipalityId) };
    }));
    return views.sort((a, b) => a.task.id.localeCompare(b.task.id));
  }
}
