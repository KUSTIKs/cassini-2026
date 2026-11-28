import type { IncidentCoordination } from "../../../domain/incident-coordination.js";
export interface IncidentCoordinationRepository {
  get(alertId: string): Promise<IncidentCoordination>;
  save(expectedVersion: number, next: IncidentCoordination): Promise<boolean>;
}
