import type { Task, TaskEvent } from "../../../domain/task.js";

export interface TaskRepository {
  get(id: string): Promise<Task | null>;
  /**
   * Saves `next` only if the task is still as `expected` (same updatedAt), with its timeline events,
   * in one transaction. False when someone changed it first (e.g. two teams claiming at once).
   */
  replace(expected: Task, next: Task, events: readonly TaskEvent[]): Promise<boolean>;
  /** The person's task on this alert that isn't done yet, if any. */
  findOpen(alertId: string, personId: string): Promise<Task | null>;
  listByAlert(alertId: string): Promise<Task[]>;
  /** Tasks on active alerts that aren't done. */
  listActive(): Promise<Task[]>;
  save(task: Task, events?: readonly TaskEvent[]): Promise<void>;
  events(filter: { taskId?: string; alertId?: string }): Promise<TaskEvent[]>;
  /** Timeline entries that don't change the task itself (positions, notes). */
  appendEvents(events: readonly TaskEvent[]): Promise<void>;
}
