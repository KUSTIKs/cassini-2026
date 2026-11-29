import type { TaskAccess, User } from "../../../domain/access.js";
import type { LngLat } from "../../../domain/geo.js";
import type { Task, TaskEvent } from "../../../domain/task.js";

/** Everything a responder or dispatcher can do to a task, in one port. */
export type TaskAction =
  | { action: "acknowledge"; organisationId: string }
  | { action: "accept"; etaMinutes?: number }
  | { action: "claim"; teamId?: string }
  | { action: "assign"; teamId: string }
  | { action: "start" }
  | { action: "arrive" }
  | { action: "finish"; note: string }
  | { action: "cannot_reach"; note: string }
  | { action: "position"; location: LngLat }
  | { action: "note"; note: string };

export interface RespondToTask {
  execute(actor: User, input: { taskId: string } & TaskAction): Promise<{ task: Task; event: TaskEvent }>;
}

export type TaskTimeline = { task: Task; access: TaskAccess; events: Array<TaskEvent & { actorName: string | null; teamName: string | null }> };
export interface GetTaskTimeline {
  execute(actor: User, taskId: string): Promise<TaskTimeline>;
}
