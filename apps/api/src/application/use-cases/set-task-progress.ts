import type { User } from "../../domain/access.js";
import { DomainValidationError } from "../../domain/errors.js";
import { authorize } from "../authorize.js";
import { NotFoundError } from "../errors.js";
import type { SetTaskProgress } from "../ports/in/set-task-progress.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { TaskRepository } from "../ports/out/task-repository.js";

export class SetTaskProgressUseCase implements SetTaskProgress {
  constructor(private readonly deps: { tasks: TaskRepository; alerts: AlertRepository; clock: () => Date | Promise<Date> }) {}
  async execute(actor: User, input: Parameters<SetTaskProgress["execute"]>[1]) {
    const task = await this.deps.tasks.get(input.taskId);
    if (!task) throw new NotFoundError("Task", input.taskId);
    authorize(actor, "task.update", task.municipalityId);
    const alert = await this.deps.alerts.get(task.alertId);
    if (!alert || alert.status !== "active" || !alert.people.some((p) => p.personId === task.personId))
      throw new DomainValidationError("This task's alert is no longer active.");
    const note = input.note?.trim() ?? "";
    if (input.state === "done" && !note)
      throw new DomainValidationError("Describe what was delivered or arranged before completing the task.", { note: "Completion note is required." });
    if (note.length > 500) throw new DomainValidationError("Keep the completion note under 500 characters.", { note: "Too long." });
    if (task.state === input.state) return task; // safe retry
    if (task.state === "done") throw new DomainValidationError("This task is already completed.");
    const updated = await this.deps.tasks.transition(task, { state: input.state, at: await this.deps.clock(), by: actor.id, note });
    if (!updated) throw new DomainValidationError("This task changed while you were updating it. Refresh and try again.");
    return updated;
  }
}
