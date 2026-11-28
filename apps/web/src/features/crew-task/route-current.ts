import type { RouteHazardsResponse, TaskResponse } from "@firstreach/contracts";

/** Outdated geometry must not be presented as a verified route against the current water. */
export const routeIsCurrent = (route: TaskResponse["route"], hazards: RouteHazardsResponse): boolean =>
  !!route && route.provider !== "fixture" && route.basis === hazards.basis &&
  new Set(route.avoidedSignalIds).size === hazards.signals.length &&
  hazards.signals.every((signal) => route.avoidedSignalIds.includes(signal.id));
