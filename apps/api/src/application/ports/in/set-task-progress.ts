import type { User } from "../../../domain/access.js";
import type { Task } from "../../../domain/task.js";
export interface SetTaskProgress {
  execute(actor: User, input: { taskId: string; state: "en_route" | "done"; note?: string }): Promise<Task>;
}
