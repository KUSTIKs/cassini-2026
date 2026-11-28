import type { User } from "../../domain/access.js";
import { selectRouteHazards } from "../../domain/route-hazards.js";
import { authorize } from "../authorize.js";
import type { GetRouteHazards } from "../ports/in/get-route-hazards.js";
import type { SignalRepository } from "../ports/out/signal-repository.js";

export class GetRouteHazardsUseCase implements GetRouteHazards {
  constructor(private readonly signals: SignalRepository) {}

  async execute(actor: User, { now, municipalityId }: { now: Date; municipalityId: string }) {
    authorize(actor, "municipality.view", municipalityId);
    return selectRouteHazards(await this.signals.list(), now);
  }
}
