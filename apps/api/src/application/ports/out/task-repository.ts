import type { Task } from "../../../domain/task.js";

export type TaskTransition = { state: "en_route" | "done"; at: Date; by: string; note: string };

export interface TaskRepository {
  get(id: string): Promise<Task | null>;
  transition(expected: Task, change: TaskTransition): Promise<Task | null>;
  /** The person's task on this alert that isn't done yet, if any. */
  findOpen(alertId: string, personId: string): Promise<Task | null>;
  listByAlert(alertId: string): Promise<Task[]>;
  save(task: Task): Promise<void>;
}
