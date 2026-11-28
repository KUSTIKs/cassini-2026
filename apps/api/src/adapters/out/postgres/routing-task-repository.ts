import { and, eq, ne } from "drizzle-orm";
import type { TaskRepository } from "../../../application/ports/out/routing-task-repository.js";
import type { Task, TaskRoute } from "../../../domain/routing-task.js";
import type { Db } from "./client.js";
import { alerts, tasks, taskRoutes } from "./schema.js";

type TaskRow = typeof tasks.$inferSelect;
type RouteRow = typeof taskRoutes.$inferSelect;

const toRoutingTask = (task: TaskRow, saved: RouteRow | null): Task => ({
  id: task.id, alertId: task.alertId, municipalityId: task.municipalityId, personId: task.personId,
  crewId: task.teamId, bring: task.bring as Task["bring"],
  // Routing only distinguishes "not yet moving" from "on the way" and "done".
  state: task.state === "done" ? "done" : task.state === "en_route" || task.state === "on_scene" ? "en_route" : "assigned",
  route: saved ? { ...saved.route, computedAt: new Date(saved.route.computedAt) } : null,
});

/** Routing reads the mayor's tasks. Saving a route cannot overwrite a newer call outcome. */
export class PostgresRoutingTaskRepository implements TaskRepository {
  constructor(private readonly db: Db) {}
  async findById(id: string): Promise<Task | null> {
    const [row] = await this.db.select({ task: tasks, saved: taskRoutes }).from(tasks)
      .innerJoin(alerts, and(eq(alerts.id, tasks.alertId), eq(alerts.status, "active")))
      .leftJoin(taskRoutes, eq(taskRoutes.taskId, tasks.id)).where(eq(tasks.id, id));
    return row ? toRoutingTask(row.task, row.saved) : null;
  }
  async findOpen(filter: { crewId?: string } = {}): Promise<Task[]> {
    const rows = await this.db.select({ task: tasks, saved: taskRoutes }).from(tasks)
      .innerJoin(alerts, and(eq(alerts.id, tasks.alertId), eq(alerts.status, "active")))
      .leftJoin(taskRoutes, eq(taskRoutes.taskId, tasks.id))
      .where(filter.crewId ? and(ne(tasks.state, "done"), eq(tasks.teamId, filter.crewId)) : ne(tasks.state, "done"));
    return rows.map((row) => toRoutingTask(row.task, row.saved));
  }
  async save(task: Task) {
    if (!task.route) return;
    const route: Omit<TaskRoute, "computedAt"> & { computedAt: string } = {
      ...task.route, computedAt: task.route.computedAt.toISOString(),
    };
    await this.db.insert(taskRoutes).values({ taskId: task.id, route })
      .onConflictDoUpdate({ target: taskRoutes.taskId, set: { route } });
  }
}
