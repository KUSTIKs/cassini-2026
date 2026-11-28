import type { User } from "../../../domain/access.js";

export type IncidentSummary = {
  id: string;
  municipalityId: string;
  municipalityName: string;
  region: string;
  openedAt: Date;
  updatedAt: Date;
  people: number;
  substations: number;
  shortestHoursLeft: number | null;
  notContacted: number;
  needsHelp: number;
  notReached: number;
  openTasks: number;
};
export interface ListIncidents {
  execute(actor: User): Promise<IncidentSummary[]>;
}
