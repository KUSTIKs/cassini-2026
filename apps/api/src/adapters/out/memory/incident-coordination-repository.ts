import type { IncidentCoordinationRepository } from "../../../application/ports/out/incident-coordination-repository.js";
import { emptyCoordination, type IncidentCoordination } from "../../../domain/incident-coordination.js";
export class InMemoryIncidentCoordinationRepository implements IncidentCoordinationRepository {
  readonly items = new Map<string, IncidentCoordination>();
  async get(alertId: string) { return this.items.get(alertId) ?? emptyCoordination(alertId); }
  async save(expectedVersion: number, next: IncidentCoordination) {
    if ((await this.get(next.alertId)).version !== expectedVersion) return false;
    this.items.set(next.alertId, next);
    return true;
  }
}
