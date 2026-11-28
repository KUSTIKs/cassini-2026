import type { User } from "../../../domain/access.js";
import type { RouteHazardSelection } from "../../../domain/route-hazards.js";

/** What routes avoid at `now`, so the crew map of a municipality can draw it. */
export interface GetRouteHazards {
  execute(actor: User, input: { now: Date; municipalityId: string }): Promise<RouteHazardSelection>;
}
