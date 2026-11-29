import { and, eq } from "drizzle-orm";
import type { IncidentCoordinationRepository } from "../../../application/ports/out/incident-coordination-repository.js";
import { emptyCoordination, type IncidentCoordination } from "../../../domain/incident-coordination.js";
import type { Db } from "./client.js";
import { incidentCoordination } from "./schema.js";

export class PostgresIncidentCoordinationRepository implements IncidentCoordinationRepository {
  constructor(private readonly db: Db) {}
  async get(alertId: string) {
    const [row] = await this.db.select().from(incidentCoordination).where(eq(incidentCoordination.alertId, alertId));
    return row ? { ...row, events: row.events.map(e => ({ ...e, at: new Date(e.at) })) } : emptyCoordination(alertId);
  }
  async save(expectedVersion: number, next: IncidentCoordination) {
    const values = { ...next, events: next.events.map(e => ({ ...e, at: e.at.toISOString() })) };
    if (expectedVersion === 0) {
      return (await this.db.insert(incidentCoordination).values(values).onConflictDoNothing().returning()).length === 1;
    }
    return (await this.db.update(incidentCoordination).set(values)
      .where(and(eq(incidentCoordination.alertId, next.alertId), eq(incidentCoordination.version, expectedVersion))).returning()).length === 1;
  }
}
