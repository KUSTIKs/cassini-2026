import type { User } from "../../domain/access.js";
import { selectRouteHazards } from "../../domain/route-hazards.js";
import { authorizeResponseArea } from "../authorize.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { GetRouteHazards } from "../ports/in/get-route-hazards.js";
import type { SignalRepository } from "../ports/out/signal-repository.js";

export class GetRouteHazardsUseCase implements GetRouteHazards {
  constructor(private readonly signals: SignalRepository, private readonly directory?: DirectoryRepository) {}

  async execute(actor: User, { now, municipalityId }: { now: Date; municipalityId: string }) {
    await authorizeResponseArea(actor, municipalityId, this.directory);
    return selectRouteHazards(await this.signals.list(), now);
  }
}
