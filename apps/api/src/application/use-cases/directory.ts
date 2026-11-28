import { canManageOrganisation, teamsOf, type User } from "../../domain/access.js";
import { DomainValidationError } from "../../domain/errors.js";
import { orgById, teamById } from "../../domain/response.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import type { GetDirectory, OrganisationView, SaveFacility } from "../ports/in/directory.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";
import type { UserRepository } from "../ports/out/user-repository.js";

/** Organisations a user belongs to (as dispatcher, or through a team). */
const ownOrganisations = (user: User, teamOrg: (teamId: string) => string | null) => new Set([
  ...user.grants.flatMap((g) => (g.role === "dispatcher" ? [g.organisationId] : [])),
  ...teamsOf(user).map(teamOrg).filter((id): id is string => id !== null),
]);

/** Coordinators (regional admin, officers, grid operator) see every organisation; members see their own. */
const seesAll = (user: User) => user.grants.some((g) => g.role === "regional_admin" || g.role === "municipality_officer" || g.role === "grid_operator");

export class GetDirectoryUseCase implements GetDirectory {
  constructor(private readonly deps: { directory: DirectoryRepository; users: UserRepository }) {}

  async execute(actor: User): Promise<OrganisationView[]> {
    const [dir, users] = await Promise.all([this.deps.directory.load(), this.deps.users.list()]);
    const own = ownOrganisations(actor, (id) => teamById(dir, id)?.organisationId ?? null);
    return dir.organisations
      .filter((o) => seesAll(actor) || own.has(o.id))
      .map((org) => ({
        ...org,
        canManage: canManageOrganisation(actor, org.id),
        facilities: dir.facilities.filter((f) => f.organisationId === org.id),
        teams: dir.teams.filter((t) => t.organisationId === org.id).map((team) => ({
          ...team,
          members: users.filter((u) => teamsOf(u).includes(team.id)).map((u) => ({ id: u.id, name: u.name })),
        })),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}

/** Adds or updates a base: a station, depot, shelter or hospital on the map. */
export class SaveFacilityUseCase implements SaveFacility {
  constructor(private readonly deps: { directory: DirectoryRepository; newId: IdGenerator }) {}

  async execute(actor: User, input: Parameters<SaveFacility["execute"]>[1]) {
    const dir = await this.deps.directory.load();
    if (!orgById(dir, input.organisationId)) throw new NotFoundError("Organisation", input.organisationId);
    if (!canManageOrganisation(actor, input.organisationId)) throw new ForbiddenError("Only this organisation's dispatchers can change its bases.");
    const existing = input.facilityId ? dir.facilities.find((f) => f.id === input.facilityId) : undefined;
    if (input.facilityId && (!existing || existing.organisationId !== input.organisationId)) throw new NotFoundError("Facility", input.facilityId);

    const name = input.name.trim();
    const { lng, lat } = input.location;
    const fields: Record<string, string> = {};
    if (!name) fields.name = "Give the base a name.";
    if (!(Math.abs(lng) <= 180 && Math.abs(lat) <= 90)) fields.location = "Pick a point on the map.";
    if (Object.keys(fields).length > 0) throw new DomainValidationError("Some details are missing.", fields);

    const facility = {
      id: existing?.id ?? this.deps.newId(), organisationId: input.organisationId, name, kind: input.kind,
      location: { lng, lat }, equipment: [...new Set(input.equipment)], status: input.status,
    };
    await this.deps.directory.saveFacility(facility);
    return facility;
  }
}
