import type { Equipment, OrganisationDto } from "@firstreach/contracts";

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  boat: "Boat", generator: "Generator", oxygen: "Oxygen", transport: "Transport", medical: "Medical", high_vehicle: "High-clearance vehicle",
};
export const EQUIPMENT_LIST = Object.keys(EQUIPMENT_LABEL) as Equipment[];

export const ORG_KIND_LABEL: Record<OrganisationDto["kind"], string> = {
  fire_rescue: "Fire and rescue service", volunteer_fire: "Volunteer fire brigade", ambulance: "Ambulance service",
  municipal_police: "Municipal police", ngo: "Non-profit",
};

export const FACILITY_KIND_LABEL = { station: "Station", depot: "Depot", shelter: "Shelter", hospital: "Hospital" } as const;
export const FACILITY_STATUS_LABEL = { operational: "Operational", limited: "Limited", flooded: "Flooded", closed: "Closed" } as const;
