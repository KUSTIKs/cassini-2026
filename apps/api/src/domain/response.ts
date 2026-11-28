import type { LngLat } from "./geo.js";

/**
 * Who responds (Flow 4): organisations, their bases and their teams.
 * Real organisation kinds; the people in the demo are fictional.
 */
export const ORGANISATION_KINDS = ["fire_rescue", "volunteer_fire", "ambulance", "municipal_police", "ngo"] as const;
export type OrganisationKind = (typeof ORGANISATION_KINDS)[number];

export const EQUIPMENT = ["boat", "generator", "oxygen", "transport", "medical", "high_vehicle"] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export type Organisation = {
  readonly id: string;
  readonly name: string;
  readonly kind: OrganisationKind;
  /** "region": every municipality FirstReach serves here; otherwise the listed ones. */
  readonly coverage: "region" | readonly string[];
};

export const FACILITY_KINDS = ["station", "depot", "shelter", "hospital"] as const;
export type FacilityKind = (typeof FACILITY_KINDS)[number];
export const FACILITY_STATUS = ["operational", "limited", "flooded", "closed"] as const;
export type FacilityStatus = (typeof FACILITY_STATUS)[number];

export type Facility = {
  readonly id: string;
  readonly organisationId: string;
  readonly name: string;
  readonly kind: FacilityKind;
  readonly location: LngLat;
  readonly equipment: readonly Equipment[];
  readonly status: FacilityStatus;
};

export type Team = {
  readonly id: string;
  readonly organisationId: string;
  readonly name: string;
  readonly baseFacilityId: string | null;
  readonly capabilities: readonly Equipment[];
};

export type Directory = {
  readonly organisations: readonly Organisation[];
  readonly facilities: readonly Facility[];
  readonly teams: readonly Team[];
};

export const covers = (org: Organisation, municipalityId: string) =>
  org.coverage === "region" || org.coverage.includes(municipalityId);

export const teamById = (dir: Directory, id: string | null) => (id ? dir.teams.find((t) => t.id === id) ?? null : null);
export const orgById = (dir: Directory, id: string) => dir.organisations.find((o) => o.id === id) ?? null;
export const baseOf = (dir: Directory, team: Team) => (team.baseFacilityId ? dir.facilities.find((f) => f.id === team.baseFacilityId) ?? null : null);
