import type { User } from "../../../domain/access.js";
import type { LonLat } from "../../../domain/geo.js";
import type { Task } from "../../../domain/routing-task.js";

export type OpenTaskView = { task: Task; destination: LonLat | null; person: { fullName: string; address: string; phone: string } | null; canUpdate: boolean };

/** Crew view: the crew's open tasks with where each person is, limited to municipalities the actor may view. */
export interface ListOpenTasks {
  execute(actor: User, input: { crewId?: string }): Promise<OpenTaskView[]>;
}
