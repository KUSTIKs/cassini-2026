import type { Directory, Facility, Organisation, Team } from "../../../domain/response.js";

/** Response organisations, their bases and teams. Small enough to load whole. */
export interface DirectoryRepository {
  load(): Promise<Directory>;
  saveOrganisation(org: Organisation): Promise<void>;
  saveFacility(facility: Facility): Promise<void>;
  saveTeam(team: Team): Promise<void>;
}
