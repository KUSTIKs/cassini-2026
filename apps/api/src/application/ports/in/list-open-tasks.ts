import type { TaskAccess, User } from "../../../domain/access.js";
import type { LonLat } from "../../../domain/geo.js";
import type { Task as RoutingTask } from "../../../domain/routing-task.js";
import type { Task, TaskEvent } from "../../../domain/task.js";

/** What the queue shows about the response: the task, who has it, and the latest timeline line. */
export type ResponseView = { task: Task; teamName: string | null; lastEvent: TaskEvent | null };

export type OpenTaskView = {
  task: RoutingTask;
  response: ResponseView;
  access: TaskAccess;
  destination: LonLat | null;
  person: { fullName: string; address: string; phone: string } | null;
};

/** The response queue: tasks the actor may see (taskAccess), optionally only one team's. */
export interface ListOpenTasks {
  execute(actor: User, input: { crewId?: string }): Promise<OpenTaskView[]>;
}
