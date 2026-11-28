import type { TaskRoute } from "../../../domain/routing-task.js";
import { boolean, index, integer, jsonb, pgTable, real, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { ExposedPerson, ExposedSubstation } from "../../../domain/exposure.js";
import type { Area } from "../../../domain/geo.js";
import type { HazardSignal } from "../../../domain/hazard-signal.js";

/** Persistence model. Belongs to the Postgres adapter, NOT the domain. */

export const municipalities = pgTable("municipalities", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  region: text("region").notNull(),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone").notNull(),
  contactEmail: text("contact_email"),
  areaLabel: text("area_label"),
  areaOsmRef: text("area_osm_ref"),
  areaGeometry: jsonb("area_geometry").$type<Area>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const substations = pgTable(
  "substations",
  {
    municipalityId: uuid("municipality_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
    osmRef: text("osm_ref").notNull(),
    name: text("name"),
    voltagesKv: jsonb("voltages_kv").$type<number[]>().notNull(),
    operator: text("operator"),
    lng: real("lng").notNull(),
    lat: real("lat").notNull(),
  },
  (t) => [uniqueIndex("substations_municipality_osm_ref").on(t.municipalityId, t.osmRef)],
);

export const registeredPeople = pgTable(
  "registered_people",
  {
    id: uuid("id").primaryKey(),
    municipalityId: uuid("municipality_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
    externalRef: text("external_ref").notNull(),
    fullName: text("full_name").notNull(),
    address: text("address").notNull(),
    lng: real("lng").notNull(),
    lat: real("lat").notNull(),
    device: text("device", { enum: ["ventilator", "oxygen_concentrator", "other"] }).notNull(),
    backupHours: real("backup_hours").notNull(),
    livesAlone: boolean("lives_alone").notNull(),
    floor: integer("floor").notNull(),
    mobility: text("mobility", { enum: ["independent", "limited", "bedridden"] }).notNull(),
    phone: text("phone").notNull(),
    carerName: text("carer_name"),
    carerPhone: text("carer_phone"),
    substationRef: text("substation_ref"),
    importedAt: timestamp("imported_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("registered_people_municipality").on(t.municipalityId)],
);

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email"),
    organisation: text("organisation").notNull(),
  },
  (t) => [uniqueIndex("users_email").on(t.email)],
);

/** One row per role a user holds. Officers' rows name the municipality; other roles leave it null. */
export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["regional_admin", "grid_operator", "municipality_officer", "dispatcher", "responder"] }).notNull(),
    municipalityId: uuid("municipality_id").references(() => municipalities.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").references(() => organisations.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
  },
  (t) => [unique("user_roles_unique").on(t.userId, t.role, t.municipalityId, t.organisationId, t.teamId).nullsNotDistinct()],
);

/** Signals from every plugin, one shape (ARCHITECTURE.md §6). Upserted by id. */
export const hazardSignals = pgTable("hazard_signals", {
  id: text("id").primaryKey(),
  sourceId: text("source_id").notNull(),
  kind: text("kind", { enum: ["flood", "power_outage", "storm", "fire"] }).notNull(),
  stage: text("stage", { enum: ["forecast", "observed"] }).notNull(),
  area: jsonb("area").$type<Area>().notNull(),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
  expectedAt: timestamp("expected_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  confidence: text("confidence", { enum: ["low", "medium", "high"] }).notNull(),
  provenance: jsonb("provenance").$type<HazardSignal["provenance"]>().notNull(),
});

/**
 * Alerts keep the ranked list as a snapshot (no names: those stay in registered_people and are
 * joined only for unsealed viewers).
 */
export const alerts = pgTable(
  "alerts",
  {
    id: uuid("id").primaryKey(),
    municipalityId: uuid("municipality_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["active", "closed"] }).notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    signalIds: jsonb("signal_ids").$type<string[]>().notNull(),
    substations: jsonb("substations").$type<ExposedSubstation[]>().notNull(),
    people: jsonb("people").$type<ExposedPerson[]>().notNull(),
  },
  (t) => [index("alerts_municipality").on(t.municipalityId)],
);

/** Every call outcome, append-only (Flow 3). The latest per person is their state. */
export const contactRecords = pgTable(
  "contact_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    alertId: uuid("alert_id").notNull().references(() => alerts.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    state: text("state", { enum: ["reached_ok", "away", "needs_help", "not_reached"] }).notNull(),
    bring: jsonb("bring").$type<string[]>().notNull(),
    note: text("note"),
    by: uuid("by").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [index("contact_records_alert").on(t.alertId)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey(),
    alertId: uuid("alert_id").notNull().references(() => alerts.id, { onDelete: "cascade" }),
    municipalityId: uuid("municipality_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    reason: text("reason", { enum: ["needs_help", "door_check"] }).notNull(),
    bring: jsonb("bring").$type<string[]>().notNull(),
    state: text("state", { enum: ["open", "assigned", "en_route", "on_scene", "done"] }).notNull(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    escalation: jsonb("escalation").$type<{ kind: "water_rescue"; reason: string; at: string; walkRemainingM: number | null }>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    completionNote: text("completion_note"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedBy: uuid("completed_by"),
    revision: integer("revision").notNull().default(0),
    acknowledgement: jsonb("acknowledgement").$type<{ organisationId: string; actorId: string; at: string }>(),
    acceptance: jsonb("acceptance").$type<{ actorId: string; at: string; expectedArrivalAt: string | null }>(),
  },
  (t) => [index("tasks_alert").on(t.alertId)],
);

/** Who opened which person, and when. Append-only. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    userId: uuid("user_id").notNull(),
    action: text("action", { enum: ["view_list", "view_person", "status_change", "export"] }).notNull(),
    alertId: uuid("alert_id").notNull(),
    personId: uuid("person_id"),
  },
  (t) => [index("audit_log_alert").on(t.alertId)],
);

/** Shared, persistent demo clock. Only used with DEMO_REPLAY enabled. */
export const replayState = pgTable("replay_state", {
  id: text("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull(),
});

export const incidentCoordination = pgTable("incident_coordination", {
  alertId: uuid("alert_id").primaryKey().references(() => alerts.id, { onDelete: "cascade" }),
  coordinatorId: uuid("coordinator_id"),
  summary: text("summary").notNull(),
  version: integer("version").notNull(),
  events: jsonb("events").$type<Array<{ id: string; actorId: string; at: string; text: string }>>().notNull(),
});

/** A route belongs to the mayor-created task and disappears with it on demo reset. */
export const taskRoutes = pgTable("task_routes", {
  taskId: uuid("task_id").primaryKey().references(() => tasks.id, { onDelete: "cascade" }),
  route: jsonb("route").$type<Omit<TaskRoute, "computedAt"> & { computedAt: string }>().notNull(),
});

// ---------- response organisations (Flow 4) ----------
export const organisations = pgTable("organisations", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["fire_rescue", "volunteer_fire", "ambulance", "municipal_police", "ngo"] }).notNull(),
  /** "region" or a list of municipality ids. */
  coverage: jsonb("coverage").$type<"region" | string[]>().notNull(),
});

export const facilities = pgTable("facilities", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id").notNull().references(() => organisations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["station", "depot", "shelter", "hospital"] }).notNull(),
  lng: real("lng").notNull(),
  lat: real("lat").notNull(),
  equipment: jsonb("equipment").$type<string[]>().notNull(),
  status: text("status", { enum: ["operational", "limited", "flooded", "closed"] }).notNull(),
});

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey(),
  organisationId: uuid("organisation_id").notNull().references(() => organisations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  baseFacilityId: uuid("base_facility_id").references(() => facilities.id, { onDelete: "set null" }),
  capabilities: jsonb("capabilities").$type<string[]>().notNull(),
});

/** A task's timeline: claims, status changes, positions, escalations. Append-only. */
export const taskEvents = pgTable(
  "task_events",
  {
    id: uuid("id").primaryKey(),
    taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    alertId: uuid("alert_id").notNull().references(() => alerts.id, { onDelete: "cascade" }),
    at: timestamp("at", { withTimezone: true }).notNull(),
    actorId: uuid("actor_id"),
    teamId: uuid("team_id"),
    kind: text("kind", { enum: ["created", "needs_updated", "acknowledged", "accepted", "assigned", "status", "escalated", "position", "note"] }).notNull(),
    state: text("state", { enum: ["open", "assigned", "en_route", "on_scene", "done"] }),
    text: text("text"),
    lng: real("lng"),
    lat: real("lat"),
  },
  (t) => [index("task_events_task").on(t.taskId), index("task_events_alert").on(t.alertId)],
);
