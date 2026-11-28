import type { User } from "../../../domain/access.js";
import type { Facility, Organisation, Team } from "../../../domain/response.js";

export type OrganisationView = Organisation & {
  canManage: boolean;
  facilities: Facility[];
  teams: Array<Team & { members: Array<{ id: string; name: string }> }>;
};

/** Response organisations the actor may see: everyone in the region for coordinators, their own for members. */
export interface GetDirectory {
  execute(actor: User): Promise<OrganisationView[]>;
}

export interface SaveFacility {
  execute(actor: User, input: { organisationId: string; facilityId?: string } & Omit<Facility, "id" | "organisationId">): Promise<Facility>;
}
