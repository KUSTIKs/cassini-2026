import { canViewPersonDetails, type User } from "../../domain/access.js";
import type { Alert } from "../../domain/alert.js";
import { decideContact } from "../../domain/contact.js";
import { openOrUpdateTask } from "../../domain/task.js";
import { currentTaskByPerson, summarizeContact } from "../alert-people.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import type { AlertPersonDetail, GetAlertPerson, SetContactStatus } from "../ports/in/alerts.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { AuditRepository } from "../ports/out/audit-repository.js";
import type { ContactRepository } from "../ports/out/contact-repository.js";
import type { RegisterRepository } from "../ports/out/register-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";
import type { TaskRepository } from "../ports/out/task-repository.js";
import { toPersonDetails } from "./get-alert.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import { teamById } from "../../domain/response.js";

type Deps = {
  /** Team names in the timeline; optional so older tests can omit it. */
  directory?: DirectoryRepository;
  alerts: AlertRepository;
  register: RegisterRepository;
  contacts: ContactRepository;
  tasks: TaskRepository;
  audit: AuditRepository;
  clock: () => Date | Promise<Date>;
  newId: IdGenerator;
};

/** Loads the alert and checks the unsealing policy for this one person. */
const unsealed = async (deps: Deps, actor: User, alertId: string, personId: string): Promise<Alert> => {
  const alert = await deps.alerts.get(alertId);
  if (!alert) throw new NotFoundError("Alert", alertId);
  if (!canViewPersonDetails(actor, { alert, personId }))
    throw new ForbiddenError("Only the municipality's officers can open people on an active alert.");
  return alert;
};

/** Opening a person is the moment their details are read, so it is always logged. */
export class GetAlertPersonUseCase implements GetAlertPerson {
  constructor(private readonly deps: Deps) {}

  async execute(actor: User, { alertId, personId }: { alertId: string; personId: string }): Promise<AlertPersonDetail> {
    const alert = await unsealed(this.deps, actor, alertId, personId);
    const entry = alert.people.find((p) => p.personId === personId)!;
    const [[record], contacts, task] = await Promise.all([
      this.deps.register.getPeople(alert.municipalityId, [personId]),
      this.deps.contacts.listByAlert(alertId),
      this.deps.tasks.listByAlert(alertId).then((tasks) => currentTaskByPerson(tasks).get(personId) ?? null),
    ]);
    if (!record) throw new NotFoundError("Person", personId);
    await this.deps.audit.append({ id: this.deps.newId(), at: await this.deps.clock(), userId: actor.id, action: "view_person", alertId, personId });

    const history = contacts.filter((c) => c.personId === personId).sort((a, b) => b.at.getTime() - a.at.getTime());
    const [dir, events] = await Promise.all([
      this.deps.directory?.load() ?? Promise.resolve(null),
      task ? this.deps.tasks.events({ taskId: task.id }) : Promise.resolve([]),
    ]);
    const teamName = (id: string | null) => (dir ? teamById(dir, id)?.name ?? null : null);
    const timeline = events.map((e) => ({ ...e, teamName: teamName(e.teamId) }));
    const lastEvent = [...events].reverse().find((e) => e.kind !== "position") ?? null;
    return {
      ...entry, details: toPersonDetails(record), contact: summarizeContact(history), history, timeline,
      task: task && { ...task, teamName: teamName(task.teamId), lastEvent },
    };
  }
}

/** Records a call outcome; "needs help" and repeated "not reached" open a task for the fire service. */
export class SetContactStatusUseCase implements SetContactStatus {
  constructor(private readonly deps: Deps) {}

  async execute(actor: User, input: Parameters<SetContactStatus["execute"]>[1]) {
    const alert = await unsealed(this.deps, actor, input.alertId, input.personId);
    const now = await this.deps.clock();
    const history = (await this.deps.contacts.listByAlert(alert.id)).filter((c) => c.personId === input.personId);
    const decision = decideContact(history, input, { alertId: alert.id, personId: input.personId, by: actor.id, at: now });

    await this.deps.contacts.append(decision.record);
    let task = await this.deps.tasks.findOpen(alert.id, input.personId);
    if (decision.task) {
      const before = task;
      task = openOrUpdateTask(task, decision.task, {
        id: this.deps.newId(), alertId: alert.id, municipalityId: alert.municipalityId, personId: input.personId, now,
      });
      const created = !before || before.id !== task.id;
      const needs = task.bring.join(", ").replace("door_check", "door check");
      await this.deps.tasks.save(task, [{
        id: this.deps.newId(), taskId: task.id, alertId: alert.id, at: now, actorId: actor.id, teamId: task.teamId,
        kind: created ? "created" : "needs_updated", state: task.state, location: null,
        text: created ? `Request from the municipality: ${needs}` : `Needs updated: ${needs}`,
      }]);
    }
    await this.deps.audit.append({ id: this.deps.newId(), at: now, userId: actor.id, action: "status_change", alertId: alert.id, personId: input.personId });
    return { contact: summarizeContact([...history, decision.record]), task };
  }
}
