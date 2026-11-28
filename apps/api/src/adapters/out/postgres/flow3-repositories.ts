import { and, asc, eq, ne } from "drizzle-orm";
import type { AuditRepository } from "../../../application/ports/out/audit-repository.js";
import type { ContactRepository } from "../../../application/ports/out/contact-repository.js";
import type { TaskRepository } from "../../../application/ports/out/task-repository.js";
import type { AuditEntry } from "../../../domain/audit.js";
import type { Bring, ContactRecord } from "../../../domain/contact.js";
import type { Task, TaskEvent } from "../../../domain/task.js";
import type { Db } from "./client.js";
import { alerts, auditLog, contactRecords, taskEvents, tasks } from "./schema.js";

/** Persistence for Flow 3: call outcomes, fire-service tasks and the access log. */

export class PostgresContactRepository implements ContactRepository {
  constructor(private readonly db: Db) {}
  async append(r: ContactRecord) {
    await this.db.insert(contactRecords).values({ ...r, bring: [...r.bring] });
  }
  async listByAlert(alertId: string): Promise<ContactRecord[]> {
    const rows = await this.db.select().from(contactRecords).where(eq(contactRecords.alertId, alertId)).orderBy(asc(contactRecords.at));
    return rows.map(({ id: _id, bring, ...r }) => ({ ...r, bring: bring as Bring[] }));
  }
}

type TaskRow = typeof tasks.$inferSelect;
const toTask = (row: TaskRow): Task => ({
  ...row,
  bring: row.bring as Bring[],
  escalation: row.escalation ? { ...row.escalation, at: new Date(row.escalation.at) } : null,
  acknowledgement: row.acknowledgement ? { ...row.acknowledgement, at: new Date(row.acknowledgement.at) } : null,
  acceptance: row.acceptance ? { ...row.acceptance, at: new Date(row.acceptance.at), expectedArrivalAt: row.acceptance.expectedArrivalAt ? new Date(row.acceptance.expectedArrivalAt) : null } : null,
});
const toRow = (task: Task) => ({
  ...task,
  bring: [...task.bring],
  escalation: task.escalation ? { ...task.escalation, at: task.escalation.at.toISOString() } : null,
  acknowledgement: task.acknowledgement ? { ...task.acknowledgement, at: task.acknowledgement.at.toISOString() } : null,
  acceptance: task.acceptance ? { ...task.acceptance, at: task.acceptance.at.toISOString(), expectedArrivalAt: task.acceptance.expectedArrivalAt?.toISOString() ?? null } : null,
});
const toEventRow = (e: TaskEvent) => ({
  id: e.id, taskId: e.taskId, alertId: e.alertId, at: e.at, actorId: e.actorId, teamId: e.teamId,
  kind: e.kind, state: e.state, text: e.text, lng: e.location?.lng ?? null, lat: e.location?.lat ?? null,
});
const toEvent = ({ lng, lat, ...e }: typeof taskEvents.$inferSelect): TaskEvent => ({
  ...e, location: lng !== null && lat !== null ? { lng, lat } : null,
});

export class PostgresTaskRepository implements TaskRepository {
  constructor(private readonly db: Db) {}
  async get(id: string) {
    const [row] = await this.db.select().from(tasks).where(eq(tasks.id, id));
    return row ? toTask(row) : null;
  }
  async replace(expected: Task, next: Task, events: readonly TaskEvent[]) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.update(tasks).set(toRow({ ...next, revision: (expected.revision ?? 0) + 1 }))
        .where(and(eq(tasks.id, expected.id), eq(tasks.revision, expected.revision ?? 0), eq(tasks.updatedAt, expected.updatedAt))).returning({ id: tasks.id });
      if (!row) return false;
      if (events.length > 0) await tx.insert(taskEvents).values(events.map(toEventRow));
      return true;
    });
  }
  async findOpen(alertId: string, personId: string) {
    const [row] = await this.db.select().from(tasks)
      .where(and(eq(tasks.alertId, alertId), eq(tasks.personId, personId), ne(tasks.state, "done")));
    return row ? toTask(row) : null;
  }
  async listByAlert(alertId: string) {
    return (await this.db.select().from(tasks).where(eq(tasks.alertId, alertId))).map(toTask);
  }
  async listActive() {
    const rows = await this.db.select({ task: tasks }).from(tasks)
      .innerJoin(alerts, and(eq(alerts.id, tasks.alertId), eq(alerts.status, "active")))
      .where(ne(tasks.state, "done"));
    return rows.map((r) => toTask(r.task));
  }
  async save(task: Task, events: readonly TaskEvent[] = []) {
    const values = toRow(task);
    await this.db.transaction(async (tx) => {
      await tx.insert(tasks).values(values).onConflictDoUpdate({ target: tasks.id, set: values });
      if (events.length > 0) await tx.insert(taskEvents).values(events.map(toEventRow));
    });
  }
  async appendEvents(events: readonly TaskEvent[]) {
    if (events.length > 0) await this.db.insert(taskEvents).values(events.map(toEventRow));
  }
  async events(filter: { taskId?: string; alertId?: string }) {
    const where = filter.taskId ? eq(taskEvents.taskId, filter.taskId) : filter.alertId ? eq(taskEvents.alertId, filter.alertId) : undefined;
    return (await this.db.select().from(taskEvents).where(where).orderBy(asc(taskEvents.at))).map(toEvent);
  }
}

export class PostgresAuditRepository implements AuditRepository {
  constructor(private readonly db: Db) {}
  async append(entry: AuditEntry) {
    await this.db.insert(auditLog).values(entry);
  }
  async listByAlert(alertId: string) {
    return this.db.select().from(auditLog).where(eq(auditLog.alertId, alertId)).orderBy(asc(auditLog.at));
  }
}
