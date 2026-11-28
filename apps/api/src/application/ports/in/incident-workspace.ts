import type { User } from "../../../domain/access.js";
import type { IncidentCoordination } from "../../../domain/incident-coordination.js";
import type { Task } from "../../../domain/task.js";

export type CoordinationAction = { expectedVersion: number } & ({ action: "coordinate" } | { action: "summary"; summary: string });
export interface UpdateIncidentCoordination {
  execute(actor: User, alertId: string, input: CoordinationAction): Promise<IncidentCoordination>;
}
export type IncidentWorkspace = {
  id: string; municipalityName: string; status: "active" | "closed"; openedAt: Date;
  people: number; notContacted: number; needsHelp: number;
  coordination: IncidentCoordination & { coordinatorName: string | null; events: Array<IncidentCoordination["events"][number] & { actorName: string }> };
  canCoordinate: boolean; canCall: boolean; canSeeRequests: boolean; isCoordinator: boolean;
  attention: { awaitingAcknowledgement: number; awaitingAssignment: number; awaitingAcceptance: number; inProgress: number; completed: number; cutOff: number };
  requests: Array<{ task: Task; organisationName: string | null; teamName: string | null }>;
  participants: Array<{ id: string; name: string; requests: number; accepted: number }>;
};
export interface GetIncidentWorkspace { execute(actor: User, alertId: string): Promise<IncidentWorkspace> }
