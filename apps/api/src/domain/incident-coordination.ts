export type CoordinationEvent = { id: string; actorId: string; at: Date; text: string };
/** Operational ownership sits alongside the warning; accepting coordination does not confirm an outage. */
export type IncidentCoordination = {
  alertId: string;
  coordinatorId: string | null;
  summary: string;
  version: number;
  events: CoordinationEvent[];
};
export const emptyCoordination = (alertId: string): IncidentCoordination => ({ alertId, coordinatorId: null, summary: "", version: 0, events: [] });
