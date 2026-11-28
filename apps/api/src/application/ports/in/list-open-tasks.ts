import type { TaskAccess, User } from "../../../domain/access.js";
import type { LonLat } from "../../../domain/geo.js";
import type { Task as RoutingTask } from "../../../domain/routing-task.js";
import type { Device } from "../../../domain/registered-person.js";
import type { Task, TaskEvent } from "../../../domain/task.js";

/** What the queue shows about the response: the task, who has it, and the latest timeline line. */
export type ResponseView = { task: Task; teamName: string | null; lastEvent: TaskEvent | null };

/** What a team needs to choose a task before it may see who it is. */
export type TaskSummaryView = {
  /** Street and town, no house number. */
  street: string | null;
  device: Device | null;
  /** Hours until the device stops, as of the alert's last update. */
  hoursLeft: number | null;
  /** Straight-line distance from the viewer's team base, when they have one. */
  distanceM: number | null;
};

export type OpenTaskView = {
  summary: TaskSummaryView;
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
