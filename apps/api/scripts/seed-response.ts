/**
 * Seeds the response side of the Krnov demo: organisations, bases, teams and their (fictional) members.
 * Safe to run again: fixed ids, upserts, and members are only added once.
 *
 *   pnpm --filter @firstreach/api seed:response
 *
 * [real] organisation types and names: HZS (regional fire and rescue service), SDH (municipal volunteer
 *        fire brigade), ZZS (regional ambulance service).
 * [real] base locations from OpenStreetMap: fire stations n13992959691 and n13992937430, hospital n2146319647.
 *        OSM doesn't say which organisation runs which station: that pairing is assumed.
 * [real] the town-centre station sits on a dry island inside the Opava's Q100 zone (found when routing, PR #7),
 *        so it's marked flooded and its teams' routes start from the west station instead.
 * [fictional] every person.
 */
import { createDb } from "../src/adapters/out/postgres/client.js";
import { PostgresDirectoryRepository } from "../src/adapters/out/postgres/directory-repository.js";
import { PostgresMunicipalityRepository } from "../src/adapters/out/postgres/municipality-repository.js";
import { PostgresUserRepository } from "../src/adapters/out/postgres/user-repository.js";
import { loadConfig } from "../src/composition/config.js";
import type { RoleGrant } from "../src/domain/access.js";
import type { Facility, Organisation, Team } from "../src/domain/response.js";

const { db, close } = createDb(loadConfig().databaseUrl);
const directory = new PostgresDirectoryRepository(db);
const users = new PostgresUserRepository(db);
const krnov = (await new PostgresMunicipalityRepository(db).list()).find((m) => m.name === "Krnov");
if (!krnov) throw new Error("Create the Krnov municipality first (admin setup), then run this again.");

const id = (n: number) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const ORG = { hzs: id(1), sdh: id(2), zzs: id(3) };
const BASE = { west: id(11), centre: id(12), hospital: id(13) };
const TEAM = { shiftA: id(21), water: id(22), sdh1: id(23), zzs1: id(24) };

const organisations: Organisation[] = [
  { id: ORG.hzs, name: "HZS Moravian-Silesian Region", kind: "fire_rescue", coverage: "region" },
  { id: ORG.sdh, name: "SDH Krnov (volunteer firefighters)", kind: "volunteer_fire", coverage: [krnov.id] },
  { id: ORG.zzs, name: "ZZS Moravian-Silesian Region (ambulance)", kind: "ambulance", coverage: "region" },
];
const facilities: Facility[] = [
  { id: BASE.west, organisationId: ORG.hzs, name: "Krnov fire station, west", kind: "station", location: { lng: 17.680715, lat: 50.094474 },
    equipment: ["boat", "generator", "transport", "high_vehicle"], status: "operational" },
  { id: BASE.centre, organisationId: ORG.sdh, name: "Krnov fire station, town centre", kind: "station", location: { lng: 17.70387, lat: 50.091536 },
    equipment: ["generator", "transport"], status: "flooded" },
  { id: BASE.hospital, organisationId: ORG.zzs, name: "Moravskoslezská nemocnice Krnov", kind: "hospital", location: { lng: 17.688042, lat: 50.095954 },
    equipment: ["oxygen", "medical", "transport"], status: "operational" },
];
const teams: Team[] = [
  { id: TEAM.shiftA, organisationId: ORG.hzs, name: "HZS Krnov, shift A", baseFacilityId: BASE.west, capabilities: ["generator", "transport", "high_vehicle"] },
  { id: TEAM.water, organisationId: ORG.hzs, name: "HZS Krnov, water rescue", baseFacilityId: BASE.west, capabilities: ["boat", "transport"] },
  { id: TEAM.sdh1, organisationId: ORG.sdh, name: "SDH Krnov, unit 1", baseFacilityId: BASE.centre, capabilities: ["generator", "transport"] },
  { id: TEAM.zzs1, organisationId: ORG.zzs, name: "ZZS Krnov, crew 1", baseFacilityId: BASE.hospital, capabilities: ["oxygen", "medical", "transport"] },
];
const responder = (teamId: string): RoleGrant => ({ role: "responder", municipalityId: null, teamId });
const dispatcher = (organisationId: string): RoleGrant => ({ role: "dispatcher", municipalityId: null, organisationId });
const people: Array<{ id: string; name: string; organisation: string; grants: RoleGrant[] }> = [
  { id: id(31), name: "Lukáš Dvořák", organisation: "HZS operations centre (dispatcher)", grants: [dispatcher(ORG.hzs)] },
  { id: id(32), name: "Jan Malý", organisation: "HZS Krnov, shift A", grants: [responder(TEAM.shiftA)] },
  { id: id(33), name: "Petr Kolář", organisation: "HZS Krnov, water rescue", grants: [responder(TEAM.water)] },
  { id: id(34), name: "Ondřej Novotný", organisation: "SDH Krnov, commander", grants: [dispatcher(ORG.sdh), responder(TEAM.sdh1)] },
  { id: id(35), name: "Eva Šimková", organisation: "ZZS Krnov, paramedic", grants: [responder(TEAM.zzs1)] },
];

for (const o of organisations) await directory.saveOrganisation(o);
for (const f of facilities) await directory.saveFacility(f);
for (const t of teams) await directory.saveTeam(t);
const added: string[] = [];
for (const p of people) {
  if (await users.get(p.id)) continue;
  await users.create({ ...p, email: null });
  added.push(`+ ${p.grants.map((g) => g.role).join(", ")}: ${p.name} (${p.organisation})`);
}
console.log(`${organisations.length} organisations, ${facilities.length} bases, ${teams.length} teams.`);
console.log(added.length ? added.join("\n") : "Members already set up.");
await close();
