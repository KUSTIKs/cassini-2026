import type { User } from "../../../domain/access.js";
import type { CrewSubstation } from "../../../domain/crew-substations.js";

/** Crew view: the municipality's substations (the team's substation import) and whether the flood reaches them. */
export interface ListCrewSubstations {
  execute(actor: User, input: { municipalityId: string; now: Date }): Promise<CrewSubstation[]>;
}
