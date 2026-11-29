import { PostgresReplayStore } from "../adapters/out/postgres/replay-store.js";
import { PostgresIncidentCoordinationRepository } from "../adapters/out/postgres/incident-coordination-repository.js";
import { GetIncidentWorkspaceUseCase, UpdateIncidentCoordinationUseCase } from "../application/use-cases/incident-workspace.js";
import { ReplayUseCase } from "../application/use-cases/replay.js";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createHttpApp } from "../adapters/in/http/app.js";
import { createSessionCodec } from "../adapters/in/http/session.js";
import { PostgresPersonLocationRepository } from "../adapters/out/postgres/person-location-repository.js";
import { PostgresRoutingTaskRepository } from "../adapters/out/postgres/routing-task-repository.js";

import { FallbackSubstationGateway } from "../adapters/out/osm/fallback-substation-gateway.js";
import { NominatimAreaGateway } from "../adapters/out/osm/nominatim-area-gateway.js";
import { OverpassSubstationGateway } from "../adapters/out/osm/overpass-substation-gateway.js";
import { SnapshotSubstationGateway } from "../adapters/out/osm/snapshot-substation-gateway.js";
import { createDb } from "../adapters/out/postgres/client.js";
import { PostgresMunicipalityRepository } from "../adapters/out/postgres/municipality-repository.js";
import { PostgresRegisterRepository } from "../adapters/out/postgres/register-repository.js";
import { PostgresSubstationRepository } from "../adapters/out/postgres/substation-repository.js";
import { PostgresAlertRepository } from "../adapters/out/postgres/alert-repository.js";
import { PostgresAuditRepository, PostgresContactRepository, PostgresTaskRepository } from "../adapters/out/postgres/flow3-repositories.js";
import { PostgresSignalRepository } from "../adapters/out/postgres/signal-repository.js";
import { PostgresUserRepository } from "../adapters/out/postgres/user-repository.js";
import { ValhallaRoutingGateway } from "../adapters/out/routing/valhalla-routing-gateway.js";
import { OpenRouteServiceRoutingGateway } from "../adapters/out/routing/openrouteservice-routing-gateway.js";
import { RecordedRoutingGateway, type RecordedRoutes } from "../adapters/out/routing/recorded-routes.js";
import type { RoutingGateway } from "../application/ports/out/routing-gateway.js";
import { CreateMunicipalityUseCase } from "../application/use-cases/create-municipality.js";
import { GetAlertPersonUseCase, SetContactStatusUseCase } from "../application/use-cases/alert-person.js";
import { GetAlertUseCase } from "../application/use-cases/get-alert.js";
import { GetCurrentUserUseCase } from "../application/use-cases/get-current-user.js";
import { GetMunicipalitySetupUseCase } from "../application/use-cases/get-municipality-setup.js";
import { GetRouteHazardsUseCase } from "../application/use-cases/get-route-hazards.js";
import { ListCrewSubstationsUseCase } from "../application/use-cases/list-crew-substations.js";
import { ImportRegisterUseCase } from "../application/use-cases/import-register.js";
import { ImportSubstationsUseCase } from "../application/use-cases/import-substations.js";
import { ListNotificationsUseCase } from "../application/use-cases/list-notifications.js";
import { ListIncidentsUseCase } from "../application/use-cases/list-incidents.js";
import { ListAlertsUseCase } from "../application/use-cases/list-alerts.js";
import { ListMunicipalitiesUseCase } from "../application/use-cases/list-municipalities.js";
import { ListOpenTasksUseCase } from "../application/use-cases/list-open-tasks.js";
import { ListUsersUseCase } from "../application/use-cases/list-users.js";
import { PlanTaskRouteUseCase } from "../application/use-cases/plan-task-route.js";
import { GetDirectoryUseCase, SaveFacilityUseCase } from "../application/use-cases/directory.js";
import { GetTaskTimelineUseCase, RespondToTaskUseCase } from "../application/use-cases/respond-to-task.js";
import { PostgresDirectoryRepository } from "../adapters/out/postgres/directory-repository.js";
import { RerouteOpenTasksUseCase } from "../application/use-cases/reroute-open-tasks.js";
import { SearchAreasUseCase } from "../application/use-cases/search-areas.js";
import { RunSignalsUseCase } from "../application/use-cases/run-signals.js";
import { SetMunicipalityAreaUseCase } from "../application/use-cases/set-municipality-area.js";
import type { Config, RoutingConfig } from "./config.js";
import { enabledSignalSources } from "./signals.js";

/**
 * COMPOSITION ROOT: the only place that knows every concrete class.
 * Chooses adapters, injects them into use cases, hands use cases to driving adapters.
 */
export const buildContainer = (config: Config) => {
  const { db, close } = createDb(config.databaseUrl);

  // driven adapters
  const municipalities = new PostgresMunicipalityRepository(db);
  const substations = new PostgresSubstationRepository(db);
  const register = new PostgresRegisterRepository(db);
  const users = new PostgresUserRepository(db);
  const signals = new PostgresSignalRepository(db);
  const alerts = new PostgresAlertRepository(db);
  const contacts = new PostgresContactRepository(db);
  const tasks = new PostgresTaskRepository(db);
  const coordination = new PostgresIncidentCoordinationRepository(db);
  const audit = new PostgresAuditRepository(db);
  const sources = enabledSignalSources(config);
  const areas = new NominatimAreaGateway({ baseUrl: config.nominatimUrl, countryCodes: "cz" });
  const substationSource = new FallbackSubstationGateway(
    new OverpassSubstationGateway({ urls: config.overpassUrls }),
    new SnapshotSubstationGateway(config.substationSnapshots),
    (error) => console.warn("Live OSM substations unavailable, using the saved snapshot:", (error as Error).message),
  );
  const clock = () => new Date();
  const newId = () => randomUUID();

  // Crew routing (Flow 4/5): routes avoid the stored hazard signals (filled by POST /signals/run, Flow 2/5).
  // Both views now use the same mayor-created tasks and registered locations.
  const crewTasks = new PostgresRoutingTaskRepository(db);
  const people = new PostgresPersonLocationRepository(db);
  const directory = new PostgresDirectoryRepository(db);
  const planTaskRoute = new PlanTaskRouteUseCase(crewTasks, people, signals, createRoutingGateway(config.routing), config.crewStart, { tasks, directory, newId });
  /** Readable names for role scopes, shown next to a user's roles. */
  const scopeNames = async () => {
    const [dir, all] = await Promise.all([directory.load(), municipalities.list()]);
    return new Map<string, string>([
      ...all.map((m) => [m.id, m.name] as const),
      ...dir.organisations.map((o) => [o.id, o.name] as const),
      ...dir.teams.map((t) => [t.id, t.name] as const),
    ]);
  };

  // use cases
  const repos = { municipalities, substations, register };
  const replay = new PostgresReplayStore(db);
  const eventClock = config.demoReplay ? async () => (await replay.time()) ?? clock() : clock;
  const http = createHttpApp({
    webOrigin: config.webOrigin,
    ...(config.demoReplay ? { replay: new ReplayUseCase({ ...repos, sources, newId, replay }) } : {}),
    clock,
    sessions: createSessionCodec({ secret: config.sessionSecret, ttlHours: 12 }),
    demoSignIn: config.demoSignIn,
    scopeNames,
    getCurrentUser: new GetCurrentUserUseCase({ users }),
    listUsers: new ListUsersUseCase({ users }),
    createMunicipality: new CreateMunicipalityUseCase({ municipalities, users, clock, newId }),
    listMunicipalities: new ListMunicipalitiesUseCase({ ...repos, directory }),
    getMunicipalitySetup: new GetMunicipalitySetupUseCase(repos),
    searchAreas: new SearchAreasUseCase(areas),
    setMunicipalityArea: new SetMunicipalityAreaUseCase({ ...repos, areas }),
    importSubstations: new ImportSubstationsUseCase({ ...repos, substationSource }),
    importRegister: new ImportRegisterUseCase({ ...repos, clock, newId }),
    runSignals: new RunSignalsUseCase({
      ...repos, sources, signals, alerts, newId,
      onSourceError: (id, error) => console.warn(`Signal source "${id}" failed:`, (error as Error).message),
    }),
    listAlerts: new ListAlertsUseCase({ alerts }),
    listIncidents: new ListIncidentsUseCase({ municipalities, alerts, contacts, tasks, directory }),
    listNotifications: new ListNotificationsUseCase({
      incidents: new ListIncidentsUseCase({ municipalities, alerts, contacts, tasks, directory }), tasks, directory, signals, clock: eventClock,
    }),
    getIncidentWorkspace: new GetIncidentWorkspaceUseCase({ coordination, municipalities, alerts, contacts, tasks, users, directory }),
    updateIncidentCoordination: new UpdateIncidentCoordinationUseCase({ coordination, alerts, clock: eventClock, newId }),
    getAlert: new GetAlertUseCase({ ...repos, directory, alerts, signals, contacts, tasks, audit, clock: eventClock, newId }),
    getAlertPerson: new GetAlertPersonUseCase({ ...repos, directory, alerts, contacts, tasks, audit, clock: eventClock, newId }),
    setContactStatus: new SetContactStatusUseCase({ ...repos, alerts, contacts, tasks, audit, clock: eventClock, newId }),
    crew: {
      respondToTask: new RespondToTaskUseCase({ tasks, directory, audit, users, alerts, clock: eventClock, newId }),
      getTaskTimeline: new GetTaskTimelineUseCase({ tasks, directory, users }),
      getDirectory: new GetDirectoryUseCase({ directory, users }),
      saveFacility: new SaveFacilityUseCase({ directory, newId }),
      planTaskRoute,
      rerouteOpenTasks: new RerouteOpenTasksUseCase(crewTasks, signals, planTaskRoute, directory),
      listOpenTasks: new ListOpenTasksUseCase({ alerts, routing: crewTasks, tasks, directory, people, register, audit, clock: eventClock, newId }),
      getRouteHazards: new GetRouteHazardsUseCase(signals, directory),
      listCrewSubstations: new ListCrewSubstationsUseCase(substations, signals, directory),
    },
  });

  return { http, close };
};

export const createRoutingGateway = (routing: RoutingConfig): RoutingGateway => {
  switch (routing.kind) {
    case "valhalla":
      return new ValhallaRoutingGateway(routing);
    case "recorded": {
      const recorded = existsSync(routing.path) ? (JSON.parse(readFileSync(routing.path, "utf8")) as RecordedRoutes) : null;
      if (!recorded) console.warn("ROUTING=recorded but no recorded routes yet (run pnpm routes:record); using live road routing");
      return new RecordedRoutingGateway(recorded, new ValhallaRoutingGateway());
    }
    case "ors":
      return new OpenRouteServiceRoutingGateway(routing);
  }
};
