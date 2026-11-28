import type { User } from "../../domain/access.js";
import { substationFloodStatus } from "../../domain/crew-substations.js";
import { authorize } from "../authorize.js";
import type { ListCrewSubstations } from "../ports/in/list-crew-substations.js";
import type { SignalRepository } from "../ports/out/signal-repository.js";
import type { SubstationRepository } from "../ports/out/substation-repository.js";

/** Reads the team's substation import and stored signals; changes neither. */
export class ListCrewSubstationsUseCase implements ListCrewSubstations {
  constructor(
    private readonly substations: SubstationRepository,
    private readonly signals: SignalRepository,
  ) {}

  async execute(actor: User, { municipalityId, now }: { municipalityId: string; now: Date }) {
    authorize(actor, "municipality.view", municipalityId);
    const [substations, signals] = await Promise.all([this.substations.listByMunicipality(municipalityId), this.signals.list()]);
    return substationFloodStatus(substations, signals, now);
  }
}
