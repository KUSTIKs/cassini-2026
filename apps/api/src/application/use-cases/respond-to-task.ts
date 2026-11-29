import { canManageOrganisation, taskAccess, teamsOf, requiredCapability, type User } from "../../domain/access.js";
import { DomainValidationError } from "../../domain/errors.js";
import { covers, orgById, teamById, type Team } from "../../domain/response.js";
import { advanceTask, assignTask, escalateToWaterRescue, type Task, type TaskEvent } from "../../domain/task.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import type { GetTaskTimeline, RespondToTask, TaskAction, TaskTimeline } from "../ports/in/respond-to-task.js";
import type { AuditRepository } from "../ports/out/audit-repository.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";
import type { TaskRepository } from "../ports/out/task-repository.js";
import type { UserRepository } from "../ports/out/user-repository.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";

type Deps = {
  tasks: TaskRepository;
  directory: DirectoryRepository;
  audit: AuditRepository;
  users: UserRepository;
  clock: () => Date | Promise<Date>;
  newId: IdGenerator;
  alerts?: AlertRepository;
};

const STATUS_TEXT = { start: "On the way", arrive: "On scene", finish: "Done" } as const;
const STATE_FOR = { start: "en_route", arrive: "on_scene", finish: "done" } as const;

/**
 * Flow 4: a team takes a task and reports progress. Every action is checked against the task policy
 * (domain/access.ts, taskAccess) and lands on the task's timeline, which the mayor and other teams see.
 */
export class RespondToTaskUseCase implements RespondToTask {
  constructor(private readonly deps: Deps) {}

  async execute(actor: User, input: { taskId: string } & TaskAction) {
    const task = await this.deps.tasks.get(input.taskId);
    if (!task) throw new NotFoundError("Task", input.taskId);
    if (this.deps.alerts && (await this.deps.alerts.get(task.alertId))?.status !== "active")
      throw new DomainValidationError("This incident is no longer active.");
    const dir = await this.deps.directory.load();
    const access = taskAccess(actor, task, dir);
    if (!access.see) throw new NotFoundError("Task", input.taskId);
    const now = await this.deps.clock();
    const event = (kind: TaskEvent["kind"], next: Task, extra: Partial<TaskEvent> = {}): TaskEvent => ({
      id: this.deps.newId(), taskId: task.id, alertId: task.alertId, at: now, actorId: actor.id,
      teamId: next.teamId ?? task.teamId, kind, state: next.state, text: null, location: null, ...extra,
    });

    const team = (t: Team | null, why: string): Team => {
      if (!t) throw new DomainValidationError(why);
      const need = requiredCapability(task);
      if (need && !t.capabilities.includes(need)) throw new DomainValidationError(`${t.name} has no ${need}; this person is cut off.`);
      const org = orgById(dir, t.organisationId);
      if (!org || !covers(org, task.municipalityId)) throw new DomainValidationError(`${t.name} doesn't cover this municipality.`);
      return t;
    };

    let next: Task;
    let ev: TaskEvent;
    switch (input.action) {
      case "acknowledge": {
        const org = orgById(dir, input.organisationId);
        if (!org || !covers(org, task.municipalityId) || !canManageOrganisation(actor, org.id))
          throw new ForbiddenError("You can't acknowledge requests for this organisation.");
        if (task.teamId && teamById(dir, task.teamId)?.organisationId !== org.id)
          throw new ForbiddenError("This task is already assigned to another organisation.");
        if (task.acknowledgement?.organisationId === org.id) return { task, event: event("acknowledged", task) };
        if (!access.acknowledge) throw new ForbiddenError("This request has already been acknowledged or assigned.");
        next = { ...task, acknowledgement: { organisationId: org.id, actorId: actor.id, at: now }, updatedAt: now };
        ev = event("acknowledged", next, { text: `${org.name} acknowledged the assistance request` });
        break;
      }
      case "accept": {
        if (task.acceptance && teamsOf(actor).includes(task.teamId ?? "")) return { task, event: event("accepted", task) };
        if (!access.accept) throw new ForbiddenError("Only the assigned team can accept this assignment.");
        if (input.etaMinutes !== undefined && (!Number.isInteger(input.etaMinutes) || input.etaMinutes < 1 || input.etaMinutes > 1440))
          throw new DomainValidationError("ETA must be between 1 and 1440 minutes.");
        next = { ...task,
          acknowledgement: task.acknowledgement ?? { organisationId: teamById(dir, task.teamId)!.organisationId, actorId: actor.id, at: now },
          acceptance: { actorId: actor.id, at: now, expectedArrivalAt: input.etaMinutes ? new Date(now.getTime() + input.etaMinutes * 60_000) : null }, updatedAt: now };
        ev = event("accepted", next, { text: `Team accepted the assignment${input.etaMinutes ? `; ETA ${input.etaMinutes} min` : ""}` });
        break;
      }
      case "claim": {
        if (!access.claim) throw new ForbiddenError("Your team can't take this task.");
        const mine = teamsOf(actor).map((id) => teamById(dir, id)).filter((t): t is Team => t !== null);
        const chosen = team(input.teamId ? mine.find((t) => t.id === input.teamId) ?? null : mine[0] ?? null, "You're not in a team that can take this.");
        next = { ...assignTask(task, chosen.id, now),
          acknowledgement: task.acknowledgement ?? { organisationId: chosen.organisationId, actorId: actor.id, at: now },
          acceptance: { actorId: actor.id, at: now, expectedArrivalAt: null } };
        ev = event("accepted", next, { text: `${chosen.name} took and accepted the task` });
        break;
      }
      case "assign": {
        if (!access.assign) throw new ForbiddenError("Only dispatchers assign tasks.");
        const chosen = team(teamById(dir, input.teamId), "Unknown team.");
        if (!canManageOrganisation(actor, chosen.organisationId) || task.acknowledgement?.organisationId !== chosen.organisationId)
          throw new ForbiddenError("Assign a team from the organisation that acknowledged this request.");
        next = assignTask(task, chosen.id, now);
        ev = event("assigned", next, { text: `Assigned to ${chosen.name}` });
        break;
      }
      case "start":
      case "arrive":
      case "finish": {
        if (!access.progress) throw new ForbiddenError("Only the team on this task can update it.");
        next = advanceTask(task, STATE_FOR[input.action], { now, by: actor.id, note: input.action === "finish" ? input.note : null });
        if (next === task) return { task, event: event("status", task, { text: STATUS_TEXT[input.action] }) };
        ev = event("status", next, { text: input.action === "finish" ? `Done: ${next.completionNote}` : STATUS_TEXT[input.action] });
        break;
      }
      case "cannot_reach": {
        if (!access.progress) throw new ForbiddenError("Only the team on this task can update it.");
        const reason = input.note.trim();
        if (!reason) throw new DomainValidationError("Say why the person can't be reached.", { note: "Required." });
        next = escalateToWaterRescue(task, { now, reason, walkRemainingM: null });
        ev = event("escalated", next, { teamId: task.teamId, text: `Can't reach by road: ${reason}. Handed to water rescue.` });
        break;
      }
      case "position":
      case "note": {
        if (!access.progress) throw new ForbiddenError("Only the team on this task can update it.");
        const text = input.action === "note" ? input.note.trim() : null;
        if (input.action === "note" && !text) throw new DomainValidationError("Write a note first.", { note: "Required." });
        const e = event(input.action, task, input.action === "position" ? { location: input.location } : { text });
        await this.deps.tasks.appendEvents([e]);
        return { task, event: e };
      }
    }

    if (!(await this.deps.tasks.replace(task, next, [ev])))
      throw new DomainValidationError("Someone else changed this task a moment ago. Refresh and try again.");
    await this.deps.audit.append({ id: this.deps.newId(), at: now, userId: actor.id, action: "status_change", alertId: task.alertId, personId: task.personId });
    return { task: next, event: ev };
  }
}

/** The task's timeline, for anyone who can see the task. */
export class GetTaskTimelineUseCase implements GetTaskTimeline {
  constructor(private readonly deps: Pick<Deps, "tasks" | "directory" | "users">) {}

  async execute(actor: User, taskId: string): Promise<TaskTimeline> {
    const task = await this.deps.tasks.get(taskId);
    if (!task) throw new NotFoundError("Task", taskId);
    const dir = await this.deps.directory.load();
    const access = taskAccess(actor, task, dir);
    if (!access.see) throw new NotFoundError("Task", taskId);
    const [events, users] = await Promise.all([this.deps.tasks.events({ taskId }), this.deps.users.list()]);
    const nameOf = new Map(users.map((u) => [u.id, u.name]));
    return {
      task, access,
      events: events
        // Positions say where a named person's helpers are: only for those who see the person.
        .filter((e) => e.kind !== "position" || access.details || access.assign)
        .map((e) => ({ ...e, actorName: e.actorId ? nameOf.get(e.actorId) ?? null : null, teamName: teamById(dir, e.teamId)?.name ?? null })),
    };
  }
}
