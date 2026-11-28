import { GetAlertPersonUseCase, SetContactStatusUseCase } from "../../../../application/use-cases/alert-person.js";
import {
  TaskActionResponse, TaskTimelineResponse,
  ApiError,
  CrewSubstationsResponse,
  OpenTasksResponse,
  RerouteOpenTasksResponse,
  RouteHazardsResponse,
  Session,
  TaskResponse,
} from "@firstreach/contracts";
import { describe, expect, it } from "vitest";
import { CreateMunicipalityUseCase } from "../../../../application/use-cases/create-municipality.js";
import { GetAlertUseCase } from "../../../../application/use-cases/get-alert.js";
import { GetCurrentUserUseCase } from "../../../../application/use-cases/get-current-user.js";
import { GetMunicipalitySetupUseCase } from "../../../../application/use-cases/get-municipality-setup.js";
import { GetRouteHazardsUseCase } from "../../../../application/use-cases/get-route-hazards.js";
import { ListCrewSubstationsUseCase } from "../../../../application/use-cases/list-crew-substations.js";
import { ImportRegisterUseCase } from "../../../../application/use-cases/import-register.js";
import { ImportSubstationsUseCase } from "../../../../application/use-cases/import-substations.js";
import { ListIncidentsUseCase } from "../../../../application/use-cases/list-incidents.js";
import { ListAlertsUseCase } from "../../../../application/use-cases/list-alerts.js";
import { ListMunicipalitiesUseCase } from "../../../../application/use-cases/list-municipalities.js";
import { ListOpenTasksUseCase } from "../../../../application/use-cases/list-open-tasks.js";
import { ListUsersUseCase } from "../../../../application/use-cases/list-users.js";
import { GetTaskTimelineUseCase, RespondToTaskUseCase } from "../../../../application/use-cases/respond-to-task.js";
import { openOrUpdateTask, type Task as ResponseTask } from "../../../../domain/task.js";
import { PlanTaskRouteUseCase } from "../../../../application/use-cases/plan-task-route.js";
import { RerouteOpenTasksUseCase } from "../../../../application/use-cases/reroute-open-tasks.js";
import { RunSignalsUseCase } from "../../../../application/use-cases/run-signals.js";
import { SearchAreasUseCase } from "../../../../application/use-cases/search-areas.js";
import { SetMunicipalityAreaUseCase } from "../../../../application/use-cases/set-municipality-area.js";
import { createMunicipality } from "../../../../domain/municipality.js";
import { InMemoryPersonLocationRepository } from "../../../out/memory/in-memory-routing-repositories.js";
import { KRNOV_CREW_START, krnovPersonLocations, krnovTasks, REPLAY } from "../../../out/memory/krnov-replay.js";
import {
  InMemoryAuditRepository, InMemoryContactRepository, InMemoryDirectoryRepository, InMemoryTaskRepository,
  InMemoryAlertRepository, InMemoryMunicipalityRepository, InMemoryRegisterRepository, InMemorySignalRepository,
  InMemorySubstationRepository, InMemoryUserRepository,
} from "../../../out/memory/repositories.js";
import { ReplayTaskRepository } from "../../../out/memory/replay-task-repository.js";
import { krnovReplaySignals } from "../../../out/signals/krnov-replay-signals.js";
import { FixtureRoutingGateway } from "../../../out/routing/fixture-routing-gateway.js";
import { createHttpApp } from "../app.js";
import { createSessionCodec } from "../session.js";
import { InMemoryIncidentCoordinationRepository } from "../../../out/memory/incident-coordination-repository.js";
import { GetIncidentWorkspaceUseCase, UpdateIncidentCoordinationUseCase } from "../../../../application/use-cases/incident-workspace.js";
import { IncidentWorkspaceResponse } from "@firstreach/contracts";

const OFFICER_ID = "00000000-0000-4000-8000-000000000003";
const OTHER_OFFICER_ID = "00000000-0000-4000-8000-000000000004";
const KRNOV_ID = "00000000-0000-4000-8000-0000000000aa";
const RESPONDER_ID = "00000000-0000-4000-8000-000000000005";
const OPEN_TASK_ID = "00000000-0000-4000-8000-000000000099";
const INCIDENT_ID = "00000000-0000-4000-8000-000000000097";
const replaySignals = await krnovReplaySignals();

/**
 * The real app, as in app.test.ts, plus crew routing. Routes read the same signal repository that
 * POST /signals/run fills; here it's pre-filled with the efas and gfm plugins' Krnov signals.
 */
const build = () => {
  const repos = {
    municipalities: new InMemoryMunicipalityRepository(),
    substations: new InMemorySubstationRepository(),
    register: new InMemoryRegisterRepository(),
    users: new InMemoryUserRepository(),
  };
  // The team's setup: an admin created "Krnov" and imported its substations; its officer can view it.
  repos.municipalities.items.set(
    KRNOV_ID,
    createMunicipality(
      { name: "Krnov", region: "Moravian-Silesian", contact: { name: "Duty officer", phone: "+420 123 456 789" } },
      { id: KRNOV_ID, now: new Date("2024-09-01T00:00:00Z") },
    ),
  );
  repos.substations.items.set(KRNOV_ID, [
    { osmRef: "way/55375417", name: "Krnov", voltagesKv: [110, 22], operator: "ČEZ Distribuce", location: { lng: 17.6821, lat: 50.0823 } },
  ]);
  repos.users.items.set(OFFICER_ID, {
    id: OFFICER_ID, name: "Officer", email: null, organisation: "Krnov",
    grants: [{ role: "municipality_officer", municipalityId: KRNOV_ID }],
  });
  repos.users.items.set(OTHER_OFFICER_ID, {
    id: OTHER_OFFICER_ID, name: "Other officer", email: null, organisation: "Elsewhere",
    grants: [{ role: "municipality_officer", municipalityId: "00000000-0000-4000-8000-0000000000bb" }],
  });
  const clock = () => new Date("2024-09-13T10:00:00Z");
  const newId = () => crypto.randomUUID();
  const areas = { search: async () => [], getByRef: async () => null };
  const tasks = new ReplayTaskRepository(repos.municipalities, krnovTasks);
  const people = new InMemoryPersonLocationRepository(krnovPersonLocations());
  const signals = new InMemorySignalRepository();
  const alerts = new InMemoryAlertRepository();
  const flow3 = { tasks: new InMemoryTaskRepository(), contacts: new InMemoryContactRepository(), audit: new InMemoryAuditRepository() };
  for (const s of replaySignals) signals.items.set(s.id, s);

  // The response side: one fire service covering the region, its Krnov crew, and a member of that crew.
  const directory = new InMemoryDirectoryRepository();
  const coordination = new InMemoryIncidentCoordinationRepository();
  alerts.items.set(INCIDENT_ID, { id: INCIDENT_ID, municipalityId: KRNOV_ID, status: "active", openedAt: clock(), updatedAt: clock(), signalIds: [], people: [], substations: [] });
  directory.organisations.set("org-hzs", { id: "org-hzs", name: "Fire service", kind: "fire_rescue", coverage: "region" });
  directory.teams.set("crew-krnov-1", { id: "crew-krnov-1", organisationId: "org-hzs", name: "Krnov crew 1", baseFacilityId: null, capabilities: ["generator", "transport"] });
  repos.users.items.set(RESPONDER_ID, {
    id: RESPONDER_ID, name: "Responder", email: null, organisation: "Fire service",
    grants: [{ role: "responder", municipalityId: null, teamId: "crew-krnov-1" }],
  });
  // The routing fixture's tasks, mirrored as the tasks the mayor's list created (the queue reads these).
  const created = new Date("2024-09-12T12:00:00Z");
  for (const t of krnovTasks(KRNOV_ID)) {
    const task: ResponseTask = {
      ...openOrUpdateTask(null, { reason: "needs_help", bring: t.bring }, { id: t.id, alertId: t.alertId, municipalityId: KRNOV_ID, personId: t.personId, now: created }),
      teamId: t.crewId, state: t.state === "assigned" ? "assigned" : t.state,
    };
    flow3.tasks.items.set(task.id, task);
  }
  flow3.tasks.items.set(OPEN_TASK_ID, {
    ...openOrUpdateTask(null, { reason: "needs_help", bring: ["generator"] }, { id: OPEN_TASK_ID, alertId: "alert-krnov-2024-09", municipalityId: KRNOV_ID, personId: "P-101", now: created }),
    teamId: "crew-krnov-1", state: "assigned",
  });
  const planTaskRoute = new PlanTaskRouteUseCase(tasks, people, signals, new FixtureRoutingGateway(), KRNOV_CREW_START);
  return createHttpApp({
    webOrigin: "http://localhost:3000",
    clock,
    sessions: createSessionCodec({ secret: "test-secret-at-least-16", ttlHours: 1 }),
    demoSignIn: true,
    getCurrentUser: new GetCurrentUserUseCase(repos),
    listUsers: new ListUsersUseCase(repos),
    createMunicipality: new CreateMunicipalityUseCase({ ...repos, clock, newId }),
    listMunicipalities: new ListMunicipalitiesUseCase(repos),
    getMunicipalitySetup: new GetMunicipalitySetupUseCase(repos),
    searchAreas: new SearchAreasUseCase(areas),
    setMunicipalityArea: new SetMunicipalityAreaUseCase({ ...repos, areas }),
    importSubstations: new ImportSubstationsUseCase({ ...repos, substationSource: { findInBBox: async () => [] } }),
    importRegister: new ImportRegisterUseCase({ ...repos, clock, newId }),
    runSignals: new RunSignalsUseCase({ ...repos, sources: [], signals, alerts, newId }),
    listAlerts: new ListAlertsUseCase({ alerts }),
    listIncidents: new ListIncidentsUseCase({ ...repos, ...flow3, alerts }),
    getIncidentWorkspace: new GetIncidentWorkspaceUseCase({ ...repos, ...flow3, alerts, directory, coordination }),
    updateIncidentCoordination: new UpdateIncidentCoordinationUseCase({ alerts, coordination, clock, newId }),
    getAlert: new GetAlertUseCase({ ...repos, ...flow3, alerts, signals, clock, newId }),
    getAlertPerson: new GetAlertPersonUseCase({ ...repos, ...flow3, alerts, clock, newId }),
    setContactStatus: new SetContactStatusUseCase({ ...repos, ...flow3, alerts, clock, newId }),
    crew: {
      respondToTask: new RespondToTaskUseCase({ ...flow3, directory, users: repos.users, clock, newId }),
      getTaskTimeline: new GetTaskTimelineUseCase({ ...flow3, directory, users: repos.users }),
      planTaskRoute,
      rerouteOpenTasks: new RerouteOpenTasksUseCase(tasks, signals, planTaskRoute),
      listOpenTasks: new ListOpenTasksUseCase({ routing: tasks, tasks: flow3.tasks, directory, people, register: repos.register, audit: flow3.audit, clock, newId }),
      getRouteHazards: new GetRouteHazardsUseCase(signals),
      listCrewSubstations: new ListCrewSubstationsUseCase(repos.substations, signals),
    },
  });
};
type App = ReturnType<typeof build>;

const signedInApp = async (userId = OFFICER_ID) => {
  const app = build();
  const res = await app.request("/auth/demo-sign-in", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  const { token } = Session.parse(await res.json());
  const call = (path: string, init: RequestInit = {}) =>
    app.request(path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  return { app, call };
};

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("crew routing HTTP adapter", { timeout: 30_000 }, () => {
  it("protects incident workspaces, validates coordination, and guards stale handovers", async () => {
    const { app, call } = await signedInApp();
    expect((await app.request(`/incidents/${INCIDENT_ID}`)).status).toBe(401);
    expect((await app.request(`/incidents/${INCIDENT_ID}/coordination`, post({ action: "coordinate", expectedVersion: 0 }))).status).toBe(401);
    expect((await call("/incidents/not-a-uuid")).status).toBe(400);
    expect((await call(`/incidents/${INCIDENT_ID}/coordination`, post({ action: "coordinate" }))).status).toBe(400);
    expect((await call(`/incidents/${INCIDENT_ID}/coordination`, post({ action: "coordinate", expectedVersion: 0 }))).status).toBe(200);
    const v = IncidentWorkspaceResponse.parse(await (await call(`/incidents/${INCIDENT_ID}`)).json());
    expect(v.coordination.coordinatorName).toBe("Officer");
    expect((await call(`/incidents/${INCIDENT_ID}/coordination`, post({ action: "summary", expectedVersion: 0, summary: "stale edit" }))).status).toBe(400);
    const other = await signedInApp(OTHER_OFFICER_ID);
    expect((await other.call(`/incidents/${INCIDENT_ID}`)).status).toBe(403);
  });
  it("requires a session like every other route", async () => {
    const app: App = build();
    const res = await app.request("/tasks/open?crewId=crew-krnov-1");
    expect(res.status).toBe(401);
    expect(ApiError.parse(await res.json()).error.code).toBe("unauthenticated");
    expect((await app.request("/route-hazards?now=2024-09-15T12:00:00Z")).status).toBe(401);
  });

  it("POST /tasks/:id/route returns the task with a route that matches the contract", async () => {
    const { call } = await signedInApp();
    const res = await call("/tasks/T-KRN-1/route", post({ now: REPLAY.crewsDispatched.toISOString() }));
    expect(res.status).toBe(200);
    const task = TaskResponse.parse(await res.json());
    expect(task.route).toMatchObject({ basis: "forecast", from: KRNOV_CREW_START, provider: "fixture" });
  });

  it("answers in the shared ApiError shape: 400 bad body, 404 unknown task, 409 done task", async () => {
    const { call } = await signedInApp();
    const bad = await call("/tasks/T-KRN-1/route", post({ now: "yesterday" }));
    expect(bad.status).toBe(400);
    expect(ApiError.parse(await bad.json()).error.code).toBe("validation_failed");
    const missing = await call("/tasks/nope/route", post({ now: REPLAY.crewsDispatched.toISOString() }));
    expect(missing.status).toBe(404);
    expect(ApiError.parse(await missing.json()).error.code).toBe("not_found");
    expect((await call("/tasks/T-KRN-4/route", post({ now: REPLAY.crewsDispatched.toISOString() }))).status).toBe(409);
  });

  it("POST /tasks/reroute reports what changed after the satellite update", async () => {
    const { call } = await signedInApp();
    await call("/tasks/T-KRN-1/route", post({ now: REPLAY.crewsDispatched.toISOString() }));
    const res = await call("/tasks/reroute", post({ now: REPLAY.satelliteUpdate.toISOString(), municipalityId: KRNOV_ID }));
    expect(res.status).toBe(200);
    const body = RerouteOpenTasksResponse.parse(await res.json());
    expect(body.basis).toBe("observed");
    expect(body.rerouted.map((r) => r.taskId)).toEqual(["T-KRN-1"]);
  });

  it("GET /tasks/open lists a crew's open tasks with destinations", async () => {
    const { call } = await signedInApp();
    const body = OpenTasksResponse.parse(await (await call("/tasks/open?crewId=crew-krnov-1")).json());
    expect(body.tasks.map((t) => t.task.id).sort()).toEqual(["T-KRN-1", "T-KRN-2", "T-KRN-3"]);
    expect(body.tasks.every((t) => t.destination !== null)).toBe(true);
  });

  it("GET /route-hazards shows what routes avoid at that moment: the forecast zone plus observed water", async () => {
    const { call } = await signedInApp();
    const res = await call(`/route-hazards?${new URLSearchParams({ now: REPLAY.satelliteUpdate.toISOString(), municipalityId: KRNOV_ID })}`);
    const body = RouteHazardsResponse.parse(await res.json());
    expect(body.basis).toBe("observed");
    expect(body.signals.map((s) => s.stage).sort()).toEqual(["forecast", "observed"]);
    expect((await call("/route-hazards")).status).toBe(400);
  });

  it("GET /crew/substations shows the team's substations with flood status", async () => {
    const { call } = await signedInApp();
    const res = await call(`/crew/substations?${new URLSearchParams({ now: REPLAY.crewsDispatched.toISOString(), municipalityId: KRNOV_ID })}`);
    expect(res.status).toBe(200);
    const body = CrewSubstationsResponse.parse(await res.json());
    expect(body.substations).toMatchObject([{ osmRef: "way/55375417", status: "forecast" }]);
  });

  it("uses the team's roles: another municipality's officer sees no Krnov tasks and gets 403 on Krnov data", async () => {
    const { call } = await signedInApp(OTHER_OFFICER_ID);
    const open = OpenTasksResponse.parse(await (await call("/tasks/open?crewId=crew-krnov-1")).json());
    expect(open.tasks).toEqual([]);
    const route = await call("/tasks/T-KRN-1/route", post({ now: REPLAY.crewsDispatched.toISOString() }));
    expect(route.status).toBe(403);
    expect(ApiError.parse(await route.json()).error.code).toBe("forbidden");
    const subs = await call(`/crew/substations?${new URLSearchParams({ now: REPLAY.crewsDispatched.toISOString(), municipalityId: KRNOV_ID })}`);
    expect(subs.status).toBe(403);
  });
  it("lets the team on a task move it forward and keeps the timeline; others are refused", async () => {
    const { app, call } = await signedInApp(RESPONDER_ID);
    expect((await app.request(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "start" }))).status).toBe(401);
    expect((await call("/tasks/not-a-uuid/actions", post({ action: "start" }))).status).toBe(400);
    expect((await call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "reopen" }))).status).toBe(400);
    expect((await call("/tasks/00000000-0000-4000-8000-000000000098/actions", post({ action: "start" }))).status).toBe(404);

    expect((await call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "start" }))).status).toBe(403);
    const accepted = await call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "accept", etaMinutes: 20 }));
    expect(TaskActionResponse.parse(await accepted.json()).task.acceptance?.expectedArrivalAt).toBeTruthy();
    const started = TaskActionResponse.parse(await (await call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "start" }))).json());
    expect(started.task.state).toBe("en_route");
    const finished = await call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "finish", note: "Generator delivered" }));
    expect(TaskActionResponse.parse(await finished.json()).task.state).toBe("done");
    const timeline = TaskTimelineResponse.parse(await (await call(`/tasks/${OPEN_TASK_ID}/timeline`)).json());
    expect(timeline.events.map((e) => e.text)).toEqual(["Team accepted the assignment; ETA 20 min", "On the way", "Done: Generator delivered"]);

    const officer = await signedInApp();
    expect((await officer.call(`/tasks/${OPEN_TASK_ID}/actions`, post({ action: "note", note: "hi" }))).status).toBe(403);
  });

});
