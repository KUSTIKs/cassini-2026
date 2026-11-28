import { areaContains } from "./geo.js";
import { activeAt, type HazardSignal } from "./hazard-signal.js";
import { ROAD_BLOCKING_KINDS } from "./route-hazards.js";
import type { Substation } from "./substation.js";

/**
 * What a crew needs to know about a municipality's substations (the team's substation data):
 * is the flood at it now (observed), on its way (forecast), or not (dry)?
 * A substation under water means the people it feeds lose power: those are the crew's addresses.
 * Observed wins, but a forecast stays where the satellite saw nothing (radar is blind inside towns).
 */
export type SubstationFloodStatus = "observed" | "forecast" | "dry";

export type CrewSubstation = {
  readonly substation: Substation;
  readonly status: SubstationFloodStatus;
  /** Earliest expected arrival among the forecasts covering it; null if observed, dry, or unknown. */
  readonly expectedAt: Date | null;
  readonly signalIds: readonly string[];
};

export const substationFloodStatus = (
  substations: readonly Substation[],
  signals: readonly HazardSignal[],
  now: Date,
): CrewSubstation[] => {
  const floods = activeAt(signals, now).filter((s) => ROAD_BLOCKING_KINDS.includes(s.kind));
  return substations.map((substation) => {
    const covering = floods
      .filter((s) => areaContains(s.area, substation.location))
      .sort((a, b) => a.id.localeCompare(b.id));
    const status: SubstationFloodStatus = covering.some((s) => s.stage === "observed")
      ? "observed"
      : covering.length > 0
        ? "forecast"
        : "dry";
    const arrivals = covering.filter((s) => s.stage === "forecast" && s.expectedAt).map((s) => s.expectedAt!.getTime());
    return {
      substation,
      status,
      expectedAt: status === "forecast" && arrivals.length > 0 ? new Date(Math.min(...arrivals)) : null,
      signalIds: covering.map((s) => s.id),
    };
  });
};
