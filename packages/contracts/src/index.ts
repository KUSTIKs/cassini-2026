import { z } from "zod";

/**
 * Wire contracts shared by the API (producer) and the web app (consumer).
 * Only data shapes live here — no business rules.
 */

// ---------- geometry (GeoJSON, WGS84) ----------
const Position = z.tuple([z.number(), z.number()]);
const Ring = z.array(Position).min(4);

export const Area = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Polygon"), coordinates: z.array(Ring).min(1) }),
  z.object({ type: z.literal("MultiPolygon"), coordinates: z.array(z.array(Ring).min(1)).min(1) }),
]);
export type Area = z.infer<typeof Area>;

export const LngLat = z.object({ lng: z.number(), lat: z.number() });
export type LngLat = z.infer<typeof LngLat>;

// ---------- errors ----------
export const ApiError = z.object({
  error: z.object({
    code: z.enum(["validation_failed", "unauthenticated", "forbidden", "not_found", "upstream_failed", "internal"]),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});
export type ApiError = z.infer<typeof ApiError>;

// ---------- access ----------
export const Role = z.enum(["regional_admin", "grid_operator", "municipality_officer", "dispatcher", "responder"]);
export type Role = z.infer<typeof Role>;

/** A role the user holds and what it's scoped to: a municipality (officer), an organisation (dispatcher) or a team (responder). */
export const RoleGrant = z.object({
  role: Role,
  municipalityId: z.string().nullable(),
  organisationId: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
  /** Readable scope for the UI, e.g. "Krnov" or "Water rescue Krnov". */
  scopeName: z.string().nullable().optional(),
});
export type RoleGrant = z.infer<typeof RoleGrant>;

export const UserSummary = z.object({
  id: z.string(),
  name: z.string(),
  organisation: z.string(),
  roles: z.array(RoleGrant),
});
export type UserSummary = z.infer<typeof UserSummary>;

export const UserList = z.object({ items: z.array(UserSummary) });
export type UserList = z.infer<typeof UserList>;

export const DemoSignInRequest = z.object({ userId: z.string() });
export type DemoSignInRequest = z.infer<typeof DemoSignInRequest>;

/** Bearer token for the API. The web app keeps it in an httpOnly cookie. */
export const Session = z.object({ token: z.string(), expiresAt: z.iso.datetime() });
export type Session = z.infer<typeof Session>;

export const Me = z.object({
  user: UserSummary,
  permissions: z.object({ createMunicipality: z.boolean() }),
});
export type Me = z.infer<typeof Me>;

// ---------- municipalities ----------
export const AlertContact = z.object({
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
});
export type AlertContact = z.infer<typeof AlertContact>;

export const CreateMunicipalityRequest = z.object({
  name: z.string(),
  region: z.string(),
  contact: z.object({
    name: z.string(),
    phone: z.string(),
    email: z.string().optional(),
  }),
});
export type CreateMunicipalityRequest = z.infer<typeof CreateMunicipalityRequest>;

export const SetupStepId = z.enum(["details", "area", "substations", "register"]);
export type SetupStepId = z.infer<typeof SetupStepId>;

export const SetupStep = z.object({
  id: SetupStepId,
  status: z.enum(["done", "ready", "blocked"]),
});
export type SetupStep = z.infer<typeof SetupStep>;

export const MunicipalitySummary = z.object({
  id: z.string(),
  name: z.string(),
  region: z.string(),
  createdAt: z.iso.datetime(),
  stepsDone: z.number().int(),
  stepsTotal: z.number().int(),
  registeredPeople: z.number().int(),
});
export type MunicipalitySummary = z.infer<typeof MunicipalitySummary>;

export const MunicipalityList = z.object({ items: z.array(MunicipalitySummary) });
export type MunicipalityList = z.infer<typeof MunicipalityList>;

export const Substation = z.object({
  id: z.string(),
  osmRef: z.string(),
  name: z.string().nullable(),
  voltagesKv: z.array(z.number()),
  operator: z.string().nullable(),
  location: LngLat,
  dependentPeople: z.number().int(),
});
export type Substation = z.infer<typeof Substation>;

/** Counts only: names stay sealed until an alert opens them. */
export const RegisterSummary = z.object({
  total: z.number().int(),
  byDevice: z.object({
    ventilator: z.number().int(),
    oxygen_concentrator: z.number().int(),
    other: z.number().int(),
  }),
  unlinked: z.number().int(),
  importedAt: z.iso.datetime().nullable(),
});
export type RegisterSummary = z.infer<typeof RegisterSummary>;

export const MunicipalitySetup = z.object({
  id: z.string(),
  name: z.string(),
  region: z.string(),
  contact: AlertContact,
  area: z.object({ label: z.string(), geometry: Area }).nullable(),
  steps: z.array(SetupStep),
  substations: z.array(Substation),
  register: RegisterSummary,
  /** What the signed-in user may change here. The API enforces it; the UI uses it to hide what won't work. */
  permissions: z.object({ setup: z.boolean(), uploadRegister: z.boolean() }),
});
export type MunicipalitySetup = z.infer<typeof MunicipalitySetup>;

export const CreatedMunicipality = z.object({ id: z.string() });
export type CreatedMunicipality = z.infer<typeof CreatedMunicipality>;

// ---------- area (boundary) lookup ----------
export const AreaCandidate = z.object({
  ref: z.string(), // OSM reference, e.g. "R438466"
  label: z.string(),
  kind: z.string(),
  geometry: Area,
});
export type AreaCandidate = z.infer<typeof AreaCandidate>;

export const AreaCandidateList = z.object({ items: z.array(AreaCandidate) });
export type AreaCandidateList = z.infer<typeof AreaCandidateList>;

export const SetAreaRequest = z.object({ ref: z.string() });
export type SetAreaRequest = z.infer<typeof SetAreaRequest>;

// ---------- imports ----------
export const SubstationImportResult = z.object({
  found: z.number().int(),
  linkedPeople: z.number().int(),
});
export type SubstationImportResult = z.infer<typeof SubstationImportResult>;

export const RejectedRow = z.object({
  row: z.number().int(), // 1-based data row (header excluded)
  field: z.string(),
  message: z.string(),
});
export type RejectedRow = z.infer<typeof RejectedRow>;

export const RegisterImportResult = z.object({
  imported: z.number().int(),
  rejected: z.array(RejectedRow),
});
export type RegisterImportResult = z.infer<typeof RegisterImportResult>;

// ---------- register file format ----------
/**
 * The CSV the grid operator uploads (PUT /municipalities/:id/register): one person per row, a header row first.
 * The API's parser (domain/register-row.ts) must accept exactly these columns; a test keeps the two in sync.
 */
export type RegisterColumn = { name: string; required: boolean; rule: string; example: string };

export const REGISTER_DEVICES = ["ventilator", "oxygen_concentrator", "other"] as const;
export const REGISTER_MOBILITY = ["independent", "limited", "bedridden"] as const;

export const REGISTER_FORMAT: readonly RegisterColumn[] = [
  { name: "external_ref", required: true, rule: "The grid operator's ID for the person. Unique in the file.", example: "CEZ-VZ-001" },
  { name: "full_name", required: true, rule: "Full name.", example: "Jan Dvořák" },
  { name: "address", required: true, rule: "Supply address.", example: "Dlouhá 21, 794 01 Krnov" },
  { name: "lat", required: true, rule: "Latitude of the address, decimal degrees. Must be inside the municipality.", example: "50.081031" },
  { name: "lon", required: true, rule: "Longitude of the address, decimal degrees.", example: "17.666429" },
  { name: "device", required: true, rule: `One of: ${REGISTER_DEVICES.join(", ")}.`, example: "ventilator" },
  { name: "backup_hours", required: true, rule: "Hours the device runs on its battery. 0 or more.", example: "3.5" },
  { name: "lives_alone", required: true, rule: "yes or no.", example: "yes" },
  { name: "floor", required: true, rule: "Whole number. 0 is the ground floor.", example: "2" },
  { name: "mobility", required: true, rule: `One of: ${REGISTER_MOBILITY.join(", ")}.`, example: "limited" },
  { name: "phone", required: true, rule: "Phone number with country code.", example: "+420 000 000 001" },
  { name: "carer_name", required: false, rule: "Who to call if the person can't answer.", example: "Věra Nováková" },
  { name: "carer_phone", required: false, rule: "The carer's phone number.", example: "+420 000 100 002" },
];

// ---------- signals and alerts (Flow 2, read side of Flow 3) ----------
export const SignalSummary = z.object({
  id: z.string(),
  sourceId: z.string(),
  label: z.string(),
  kind: z.enum(["flood", "power_outage", "storm", "fire"]),
  stage: z.enum(["forecast", "observed"]),
  issuedAt: z.iso.datetime(),
  expectedAt: z.iso.datetime().nullable(),
  confidence: z.enum(["low", "medium", "high"]),
  euSpace: z.enum(["copernicus", "galileo"]).nullable(),
  url: z.string().nullable(),
  area: Area,
});
export type SignalSummary = z.infer<typeof SignalSummary>;

/** Present only when the unsealing policy allows this viewer to see the person. */
export const PersonDetails = z.object({
  fullName: z.string(),
  address: z.string(),
  phone: z.string(),
  carerName: z.string().nullable(),
  carerPhone: z.string().nullable(),
  location: LngLat,
  externalRef: z.string(),
});
export type PersonDetails = z.infer<typeof PersonDetails>;

export const ContactState = z.enum(["not_contacted", "reached_ok", "away", "needs_help", "not_reached"]);
export type ContactState = z.infer<typeof ContactState>;
export const Bring = z.enum(["generator", "oxygen", "transport", "door_check"]);
export type Bring = z.infer<typeof Bring>;

export const ContactSummary = z.object({
  state: ContactState,
  at: z.iso.datetime().nullable(),
  bring: z.array(Bring),
  /** Unanswered calls so far; three open a door check. */
  attempts: z.number().int(),
});
export type ContactSummary = z.infer<typeof ContactSummary>;

export const ResponseState = z.enum(["open", "assigned", "en_route", "on_scene", "done"]);
export type ResponseState = z.infer<typeof ResponseState>;

export const Escalation = z.object({
  kind: z.literal("water_rescue"),
  reason: z.string(),
  at: z.iso.datetime(),
  walkRemainingM: z.number().nullable(),
});
export type Escalation = z.infer<typeof Escalation>;

/** The latest line of a task's timeline, shown on the mayor's row. */
export const TaskEventSummary = z.object({
  kind: z.enum(["created", "needs_updated", "acknowledged", "accepted", "assigned", "status", "escalated", "position", "note"]),
  at: z.iso.datetime(),
  text: z.string().nullable(),
});

export const TaskSummary = z.object({
  id: z.string(),
  reason: z.enum(["needs_help", "door_check"]),
  bring: z.array(Bring),
  state: ResponseState,
  teamId: z.string().nullable(),
  teamName: z.string().nullable(),
  escalation: Escalation.nullable(),
  lastEvent: TaskEventSummary.nullable(),
  createdAt: z.iso.datetime(),
  completionNote: z.string().nullable(),
  completedAt: z.iso.datetime().nullable(),
  acknowledgement: z.object({ organisationId: z.string(), actorId: z.string(), at: z.iso.datetime() }).nullable(),
  acceptance: z.object({ actorId: z.string(), at: z.iso.datetime(), expectedArrivalAt: z.iso.datetime().nullable() }).nullable(),
});
export type TaskSummary = z.infer<typeof TaskSummary>;

export const TaskEvent = z.object({
  id: z.string(),
  at: z.iso.datetime(),
  kind: TaskEventSummary.shape.kind,
  state: ResponseState.nullable(),
  text: z.string().nullable(),
  location: LngLat.nullable(),
  actorName: z.string().nullable(),
  teamName: z.string().nullable(),
});
export type TaskEvent = z.infer<typeof TaskEvent>;

export const AlertPerson = z.object({
  personId: z.string(),
  rank: z.number().int(),
  substationRef: z.string(),
  device: z.enum(["ventilator", "oxygen_concentrator", "other"]),
  backupHours: z.number(),
  hoursUntilOutage: z.number(),
  hoursLeft: z.number(),
  livesAlone: z.boolean(),
  mobility: z.enum(["independent", "limited", "bedridden"]),
  floor: z.number().int(),
  homeInZone: z.boolean(),
  reason: z.string(),
  details: PersonDetails.nullable(),
  contact: ContactSummary,
  task: TaskSummary.nullable(),
});
export type AlertPerson = z.infer<typeof AlertPerson>;

export const AlertCounters = z.object({
  total: z.number().int(),
  not_contacted: z.number().int(),
  reached_ok: z.number().int(),
  away: z.number().int(),
  needs_help: z.number().int(),
  not_reached: z.number().int(),
});
export type AlertCounters = z.infer<typeof AlertCounters>;

export const ContactRecord = z.object({
  state: ContactState.exclude(["not_contacted"]),
  bring: z.array(Bring),
  note: z.string().nullable(),
  at: z.iso.datetime(),
  byMe: z.boolean(),
});

/** One person, opened from the list (only for unsealed viewers; every open is logged). */
export const AlertPersonDetail = AlertPerson.extend({ details: PersonDetails, history: z.array(ContactRecord), timeline: z.array(TaskEvent) });
export type AlertPersonDetail = z.infer<typeof AlertPersonDetail>;

export const SetContactStatusRequest = z.object({
  state: ContactState.exclude(["not_contacted"]),
  bring: z.array(Bring.exclude(["door_check"])).optional(),
  note: z.string().max(500).nullable().optional(),
});
export type SetContactStatusRequest = z.infer<typeof SetContactStatusRequest>;

export const ContactUpdateResult = z.object({ contact: ContactSummary, task: TaskSummary.nullable() });
export type ContactUpdateResult = z.infer<typeof ContactUpdateResult>;

export const AlertDetail = z.object({
  id: z.string(),
  municipalityId: z.string(),
  municipalityName: z.string(),
  status: z.enum(["active", "closed"]),
  openedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  /** True when this viewer sees no names (counts and ranks only). */
  sealed: z.boolean(),
  signals: z.array(SignalSummary),
  substations: z.array(z.object({ osmRef: z.string(), hoursUntilOutage: z.number(), name: z.string().nullable(), location: LngLat })),
  people: z.array(AlertPerson),
  counters: AlertCounters,
});
export type AlertDetail = z.infer<typeof AlertDetail>;

export const AlertSummary = z.object({
  id: z.string(),
  status: z.enum(["active", "closed"]),
  openedAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  people: z.number().int(),
  substations: z.number().int(),
});
export const AlertSummaryList = z.object({ items: z.array(AlertSummary) });
export type AlertSummaryList = z.infer<typeof AlertSummaryList>;

export const RunSignalsRequest = z.object({ at: z.iso.datetime() });
export type RunSignalsRequest = z.infer<typeof RunSignalsRequest>;

export const SignalRunReport = z.object({
  at: z.iso.datetime(),
  sources: z.array(z.object({ sourceId: z.string(), signals: z.number().int(), error: z.string().nullable() })),
  alerts: z.array(z.object({
    municipalityId: z.string(), alertId: z.string(), people: z.number().int(), substations: z.number().int(), opened: z.boolean(),
  })),
});
export type SignalRunReport = z.infer<typeof SignalRunReport>;


/** Demo-only shared clock. Null bounds mean replay is disabled. */
export const ReplayState = z.object({
  enabled: z.boolean(),
  at: z.iso.datetime().nullable(),
  start: z.iso.datetime().nullable(),
  end: z.iso.datetime().nullable(),
  canControl: z.boolean(),
});
export type ReplayState = z.infer<typeof ReplayState>;
export const ReplaySeekRequest = z.object({ at: z.iso.datetime(), reset: z.boolean().default(false) });

// ---------- crew routing (TECH.md Flow 4 and the reroute in Flow 5) ----------
// Errors use ApiError above.

/** [longitude, latitude], WGS84, GeoJSON order. */
export const LonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
export type LonLat = z.infer<typeof LonLat>;

/** A GeoJSON position; routes from ORS may carry more than two numbers. */
const GeoPosition = z.array(z.number()).min(2);

export const LineStringGeometry = z.object({
  type: z.literal("LineString"),
  coordinates: z.array(GeoPosition).min(2),
});

export const TaskState = z.enum(["assigned", "en_route", "done"]);

/** Which hazard information a route avoided. `observed` always wins over `forecast`. */
export const RouteBasis = z.enum(["observed", "forecast", "none"]);

export const TaskRoute = z.object({
  basis: RouteBasis,
  avoidedSignalIds: z.array(z.string()),
  from: LonLat,
  to: LonLat,
  /** Where the drive ends: `to`, or the last dry point when the person is inside the water. */
  endPoint: LonLat,
  destinationInHazard: z.boolean(),
  /** Metres from endPoint to the person on foot or by boat; null when the drive reaches them. */
  walkRemainingM: z.number().nonnegative().nullable(),
  line: LineStringGeometry,
  distanceM: z.number().nonnegative(),
  durationS: z.number().nonnegative(),
  provider: z.string(),
  computedAt: z.iso.datetime(),
  version: z.number().int().positive(),
  rerouteReason: z.string().nullable(),
});
export type TaskRoute = z.infer<typeof TaskRoute>;

export const Task = z.object({
  id: z.string(),
  /** Access is checked against this municipality (the team's roles). */
  municipalityId: z.string(),
  alertId: z.string(),
  personId: z.string(),
  crewId: z.string().nullable(),
  bring: z.array(Bring),
  state: TaskState,
  route: TaskRoute.nullable(),
});

export const TaskAccess = z.object({ see: z.boolean(), details: z.boolean(), claim: z.boolean(), assign: z.boolean(), progress: z.boolean(), acknowledge: z.boolean(), accept: z.boolean() });
export type TaskAccess = z.infer<typeof TaskAccess>;

/** One task in a team's queue: the route, the response state, and what this viewer may do. */
export const QueueTask = z.object({
  /** Enough to choose a task before the team may see who it is: street (no number), device, time left, distance. */
  summary: z.object({
    street: z.string().nullable(),
    device: z.enum(["ventilator", "oxygen_concentrator", "other"]).nullable(),
    hoursLeft: z.number().nullable(),
    distanceM: z.number().nullable(),
  }),
  task: Task,
  response: TaskSummary,
  access: TaskAccess,
  destination: LonLat.nullable(),
  person: z.object({ fullName: z.string(), address: z.string(), phone: z.string() }).nullable(),
});
export type QueueTask = z.infer<typeof QueueTask>;
export type Task = z.infer<typeof Task>;

/** POST /tasks/:id/route. Omit `from` in replay; the fixed crew start is used. */
export const PlanTaskRouteRequest = z.object({
  now: z.iso.datetime({ offset: true }),
  from: LonLat.optional(),
});
export type PlanTaskRouteRequest = z.infer<typeof PlanTaskRouteRequest>;

export const TaskResponse = Task;
export type TaskResponse = Task;

/** POST /tasks/reroute: re-route this municipality's open tasks. */
export const RerouteOpenTasksRequest = z.object({ now: z.iso.datetime({ offset: true }), municipalityId: z.string() });
export type RerouteOpenTasksRequest = z.infer<typeof RerouteOpenTasksRequest>;

export const RerouteOpenTasksResponse = z.object({
  basis: RouteBasis,
  rerouted: z.array(
    z.object({
      taskId: z.string(),
      previousBasis: RouteBasis,
      reason: z.string(),
      distanceDeltaM: z.number(),
      destinationInHazard: z.boolean(),
    }),
  ),
  unchanged: z.array(z.string()),
  failed: z.array(z.object({ taskId: z.string(), error: z.string() })),
});
export type RerouteOpenTasksResponse = z.infer<typeof RerouteOpenTasksResponse>;

/** GET /tasks/open?crewId= */
export const OpenTasksResponse = z.object({
  tasks: z.array(QueueTask),
});
export type OpenTasksResponse = z.infer<typeof OpenTasksResponse>;

/** GET /route-hazards?now=&municipalityId= : what routes avoid right now, for the crew map. */
export const RouteHazardsQuery = z.object({ now: z.iso.datetime({ offset: true }), municipalityId: z.string() });
export type RouteHazardsQuery = z.infer<typeof RouteHazardsQuery>;

export const RouteHazardsResponse = z.object({
  basis: RouteBasis,
  signals: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["flood", "power_outage", "storm", "fire"]),
      stage: z.enum(["forecast", "observed"]),
      area: Area,
      issuedAt: z.iso.datetime(),
      expectedAt: z.iso.datetime().nullable(),
      confidence: z.enum(["low", "medium", "high"]),
      label: z.string(),
      euSpace: z.enum(["copernicus", "galileo"]).nullable(),
    }),
  ),
});
export type RouteHazardsResponse = z.infer<typeof RouteHazardsResponse>;

/** GET /crew/substations?municipalityId=&now= : the municipality's substations and whether the flood reaches them. */
export const CrewSubstationsQuery = RouteHazardsQuery;
export const CrewSubstationsResponse = z.object({
  substations: z.array(
    z.object({
      osmRef: z.string(),
      name: z.string().nullable(),
      voltagesKv: z.array(z.number()),
      location: LngLat,
      /** observed: water seen at it; forecast: inside the forecast zone; dry: neither. */
      status: z.enum(["observed", "forecast", "dry"]),
      expectedAt: z.iso.datetime().nullable(),
      signalIds: z.array(z.string()),
    }),
  ),
});
export type CrewSubstationsResponse = z.infer<typeof CrewSubstationsResponse>;


export const IncidentSummary = z.object({
  id: z.string(), municipalityId: z.string(), municipalityName: z.string(), region: z.string(),
  openedAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  people: z.number().int().nonnegative(), substations: z.number().int().nonnegative(),
  shortestHoursLeft: z.number().nonnegative().nullable(),
  notContacted: z.number().int().nonnegative(), needsHelp: z.number().int().nonnegative(),
  notReached: z.number().int().nonnegative(), openTasks: z.number().int().nonnegative(),
});
export type IncidentSummary = z.infer<typeof IncidentSummary>;
export const IncidentList = z.object({ items: z.array(IncidentSummary) });
export type IncidentList = z.infer<typeof IncidentList>;

/** What needs this person's attention, newest first; ids are stable so clients can tell what is new. */
export const NotificationItem = z.object({
  id: z.string(),
  kind: z.enum(["incident", "request", "assigned", "accepted", "progress", "escalated", "satellite"]),
  at: z.string(),
  title: z.string(),
  body: z.string(),
  href: z.string(),
});
export type NotificationItem = z.infer<typeof NotificationItem>;
export const NotificationList = z.object({ items: z.array(NotificationItem) });
export type NotificationList = z.infer<typeof NotificationList>;


// ---------- response (Flow 4): teams take tasks and report progress ----------
export const TaskActionRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("acknowledge"), organisationId: z.uuid() }),
  z.object({ action: z.literal("accept"), etaMinutes: z.number().int().min(1).max(1440).optional() }),
  z.object({ action: z.literal("claim"), teamId: z.string().optional() }),
  z.object({ action: z.literal("assign"), teamId: z.string() }),
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("arrive") }),
  z.object({ action: z.literal("finish"), note: z.string().min(1).max(500) }),
  z.object({ action: z.literal("cannot_reach"), note: z.string().min(1).max(500) }),
  z.object({ action: z.literal("position"), location: LngLat }),
  z.object({ action: z.literal("note"), note: z.string().min(1).max(500) }),
]);
export type TaskActionRequest = z.infer<typeof TaskActionRequest>;



export const TaskActionResponse = z.object({ task: TaskSummary, event: TaskEvent });
export type TaskActionResponse = z.infer<typeof TaskActionResponse>;

export const TaskTimelineResponse = z.object({ task: TaskSummary, access: TaskAccess, events: z.array(TaskEvent) });
export type TaskTimelineResponse = z.infer<typeof TaskTimelineResponse>;

export const IncidentCoordinationRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("coordinate"), expectedVersion: z.number().int().nonnegative() }),
  z.object({ action: z.literal("summary"), expectedVersion: z.number().int().nonnegative(), summary: z.string().max(1000) }),
]);
export type IncidentCoordinationRequest = z.infer<typeof IncidentCoordinationRequest>;
export const IncidentWorkspaceResponse = z.object({
  id: z.string(), municipalityName: z.string(), status: z.enum(["active", "closed"]), openedAt: z.iso.datetime(),
  people: z.number(), notContacted: z.number(), needsHelp: z.number(), canCoordinate: z.boolean(), canCall: z.boolean(), canSeeRequests: z.boolean(), isCoordinator: z.boolean(),
  coordination: z.object({ coordinatorId: z.string().nullable(), coordinatorName: z.string().nullable(), summary: z.string(), version: z.number(),
    events: z.array(z.object({ id: z.string(), at: z.iso.datetime(), actorName: z.string(), text: z.string() })) }),
  attention: z.object({ awaitingAcknowledgement: z.number(), awaitingAssignment: z.number(), awaitingAcceptance: z.number(), inProgress: z.number(), completed: z.number(), cutOff: z.number() }),
  requests: z.array(z.object({ task: TaskSummary, organisationName: z.string().nullable(), teamName: z.string().nullable() })),
  participants: z.array(z.object({ id: z.string(), name: z.string(), requests: z.number(), accepted: z.number() })),
});
export type IncidentWorkspaceResponse = z.infer<typeof IncidentWorkspaceResponse>;

// ---------- directory: organisations, bases, teams ----------
export const Equipment = z.enum(["boat", "generator", "oxygen", "transport", "medical", "high_vehicle"]);
export type Equipment = z.infer<typeof Equipment>;
export const FacilityKind = z.enum(["station", "depot", "shelter", "hospital"]);
export const FacilityStatus = z.enum(["operational", "limited", "flooded", "closed"]);

export const FacilityDto = z.object({
  id: z.string(), organisationId: z.string(), name: z.string(), kind: FacilityKind,
  location: LngLat, equipment: z.array(Equipment), status: FacilityStatus,
});
export type FacilityDto = z.infer<typeof FacilityDto>;

export const TeamDto = z.object({
  id: z.string(), organisationId: z.string(), name: z.string(), baseFacilityId: z.string().nullable(),
  capabilities: z.array(Equipment), members: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type TeamDto = z.infer<typeof TeamDto>;

export const OrganisationDto = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["fire_rescue", "volunteer_fire", "ambulance", "municipal_police", "ngo"]),
  coverage: z.union([z.literal("region"), z.array(z.string())]),
  /** True when the viewer may add or change its bases and teams. */
  canManage: z.boolean(),
  facilities: z.array(FacilityDto),
  teams: z.array(TeamDto),
});
export type OrganisationDto = z.infer<typeof OrganisationDto>;
export const DirectoryResponse = z.object({ organisations: z.array(OrganisationDto) });
export type DirectoryResponse = z.infer<typeof DirectoryResponse>;

export const SaveFacilityRequest = FacilityDto.omit({ id: true, organisationId: true });
export type SaveFacilityRequest = z.infer<typeof SaveFacilityRequest>;
