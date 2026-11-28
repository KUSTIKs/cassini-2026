import type { DirectoryRepository } from "../../../application/ports/out/directory-repository.js";
import type { Directory, Equipment, Facility, Organisation, Team } from "../../../domain/response.js";
import type { Db } from "./client.js";
import { facilities, organisations, teams } from "./schema.js";

export class PostgresDirectoryRepository implements DirectoryRepository {
  constructor(private readonly db: Db) {}

  async load(): Promise<Directory> {
    const [orgs, facs, tms] = await Promise.all([
      this.db.select().from(organisations),
      this.db.select().from(facilities),
      this.db.select().from(teams),
    ]);
    return {
      organisations: orgs,
      facilities: facs.map(({ lng, lat, equipment, ...f }) => ({ ...f, location: { lng, lat }, equipment: equipment as Equipment[] })),
      teams: tms.map((t) => ({ ...t, capabilities: t.capabilities as Equipment[] })),
    };
  }

  async saveOrganisation(org: Organisation) {
    const values = { ...org, coverage: org.coverage === "region" ? ("region" as const) : [...org.coverage] };
    await this.db.insert(organisations).values(values).onConflictDoUpdate({ target: organisations.id, set: values });
  }

  async saveFacility({ location, equipment, ...f }: Facility) {
    const values = { ...f, lng: location.lng, lat: location.lat, equipment: [...equipment] };
    await this.db.insert(facilities).values(values).onConflictDoUpdate({ target: facilities.id, set: values });
  }

  async saveTeam(team: Team) {
    const values = { ...team, capabilities: [...team.capabilities] };
    await this.db.insert(teams).values(values).onConflictDoUpdate({ target: teams.id, set: values });
  }
}
