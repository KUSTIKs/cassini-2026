import type { Bring } from "./contact.js";
import { DomainValidationError } from "./errors.js";
import type { LngLat } from "./geo.js";

/**
 * A job for a response team, created from the mayor's list (Flow 3) and handled by a team (Flow 4).
 * One open task per person per alert: a second "needs help" updates what to bring.
 *
 *   open ──claim/assign──▶ assigned ──▶ en_route ──▶ on_scene ──▶ done
 *     ▲                        │            │            │
 *     └──── can't reach: back to open, handed to water rescue (needs a boat) ┘
 */
export const TASK_STATES = ["open", "assigned", "en_route", "on_scene", "done"] as const;
export type TaskState = (typeof TASK_STATES)[number];

export type Escalation = {
  readonly kind: "water_rescue";
  readonly reason: string;
  readonly at: Date;
  /** Metres from the last dry point, when the route measured it. */
  readonly walkRemainingM: number | null;
};

export type Task = {
  readonly revision?: number;
  readonly acknowledgement?: { organisationId: string; actorId: string; at: Date } | null;
  readonly acceptance?: { actorId: string; at: Date; expectedArrivalAt: Date | null } | null;
  readonly id: string;
  readonly alertId: string;
  readonly municipalityId: string;
  readonly personId: string;
  readonly reason: "needs_help" | "door_check";
  readonly bring: readonly Bring[];
  readonly state: TaskState;
  readonly teamId: string | null;
  readonly assignedAt: Date | null;
  readonly escalation: Escalation | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly completionNote: string | null;
  readonly completedAt: Date | null;
  readonly completedBy: string | null;
};

export const openOrUpdateTask = (
  existing: Task | null,
  wanted: { reason: Task["reason"]; bring: readonly Bring[] },
  ctx: { id: string; alertId: string; municipalityId: string; personId: string; now: Date },
): Task => {
  if (existing && existing.state !== "done") {
    const bring = [...new Set([...existing.bring, ...wanted.bring])];
    // "needs help" says more than "door check", so it wins once either has been asked for.
    const reason = existing.reason === "needs_help" || wanted.reason === "needs_help" ? "needs_help" : "door_check";
    return { ...existing, bring, reason, updatedAt: ctx.now };
  }
  return {
    id: ctx.id, alertId: ctx.alertId, municipalityId: ctx.municipalityId, personId: ctx.personId,
    reason: wanted.reason, bring: [...wanted.bring], state: "open", teamId: null, assignedAt: null, escalation: null,
    createdAt: ctx.now, updatedAt: ctx.now, completionNote: null, completedAt: null, completedBy: null,
  };
};

/** A team takes the task (by claiming it, or a dispatcher assigning it). Reassigning is allowed until done. */
export const assignTask = (task: Task, teamId: string, now: Date): Task => {
  if (task.state === "done") throw new DomainValidationError("This task is already done.");
  if (task.teamId === teamId) return task;
  return { ...task, teamId, assignedAt: now, state: "assigned", acceptance: null, updatedAt: now };
};

const NEXT: Record<TaskState, readonly TaskState[]> = {
  open: [],
  assigned: ["en_route", "on_scene", "done"],
  en_route: ["on_scene", "done"],
  on_scene: ["done"],
  done: [],
};

/** Moves an assigned task forward. Finishing needs a note: what was delivered or arranged. */
export const advanceTask = (task: Task, to: "en_route" | "on_scene" | "done", ctx: { now: Date; by: string; note?: string | null }): Task => {
  if (task.state === to) return task; // safe retry
  if (!NEXT[task.state].includes(to))
    throw new DomainValidationError(task.state === "open" ? "Take the task for a team first." : `Can't go from ${task.state.replace("_", " ")} to ${to.replace("_", " ")}.`);
  const note = ctx.note?.trim() || null;
  if (note && note.length > 500) throw new DomainValidationError("Keep the note under 500 characters.", { note: "Too long." });
  if (to !== "done") return { ...task, state: to, updatedAt: ctx.now };
  if (!note) throw new DomainValidationError("Describe what was delivered or arranged before finishing.", { note: "Required." });
  return { ...task, state: "done", completionNote: note, completedAt: ctx.now, completedBy: ctx.by, updatedAt: ctx.now };
};

/**
 * The person can't be reached by road: the task goes back to the queue, handed to water rescue,
 * so only teams with a boat can take it. Happens on a team's report or when the route ends in the water.
 */
export const escalateToWaterRescue = (task: Task, ctx: { now: Date; reason: string; walkRemainingM: number | null }): Task => {
  if (task.state === "done") throw new DomainValidationError("This task is already done.");
  if (task.escalation) return task;
  return {
    ...task, state: "open", teamId: null, assignedAt: null, acknowledgement: null, acceptance: null, updatedAt: ctx.now,
    escalation: { kind: "water_rescue", reason: ctx.reason, at: ctx.now, walkRemainingM: ctx.walkRemainingM },
  };
};

/** One line of a task's timeline: what everyone involved (mayor, dispatcher, team) sees happen. */
export type TaskEventKind = "created" | "needs_updated" | "acknowledged" | "accepted" | "assigned" | "status" | "escalated" | "position" | "note";
export type TaskEvent = {
  readonly id: string;
  readonly taskId: string;
  readonly alertId: string;
  readonly at: Date;
  /** null when the system did it (e.g. a route found the person cut off). */
  readonly actorId: string | null;
  readonly teamId: string | null;
  readonly kind: TaskEventKind;
  readonly state: TaskState | null;
  readonly text: string | null;
  readonly location: LngLat | null;
};
