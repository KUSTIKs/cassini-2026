import {
  DirectoryResponse,
  FacilityDto,
  SaveFacilityRequest,
  TaskActionRequest,
  TaskActionResponse,
  TaskTimelineResponse,
  type ApiError,
  CrewSubstationsQuery,
  CrewSubstationsResponse,
  OpenTasksResponse,
  PlanTaskRouteRequest,
  RerouteOpenTasksRequest,
  RerouteOpenTasksResponse,
  RouteHazardsQuery,
  RouteHazardsResponse,
  TaskResponse,
} from "@firstreach/contracts";
import { type Context, Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { GetDirectory, SaveFacility } from "../../../../application/ports/in/directory.js";
import type { GetTaskTimeline, RespondToTask } from "../../../../application/ports/in/respond-to-task.js";
import type { GetRouteHazards } from "../../../../application/ports/in/get-route-hazards.js";
import type { ListCrewSubstations } from "../../../../application/ports/in/list-crew-substations.js";
import type { ListOpenTasks } from "../../../../application/ports/in/list-open-tasks.js";
import type { PlanTaskRoute } from "../../../../application/ports/in/plan-task-route.js";
import type { RerouteOpenTasks } from "../../../../application/ports/in/reroute-open-tasks.js";
import type { CrewSubstation } from "../../../../domain/crew-substations.js";
import type { RouteHazardSelection } from "../../../../domain/route-hazards.js";
import type { Task } from "../../../../domain/routing-task.js";
import type { AppEnv } from "../auth.js";
import { BadRequestError, handleError } from "../errors.js";
import { Id, parseWith } from "../validate.js";
import { toTaskSummary } from "../mappers.js";
import type { TaskEvent as DomainTaskEvent } from "../../../../domain/task.js";

const toTaskEventDto = (e: DomainTaskEvent & { actorName: string | null; teamName: string | null }) => ({
  id: e.id, at: e.at.toISOString(), kind: e.kind, state: e.state, text: e.text, location: e.location,
  actorName: e.actorName, teamName: e.teamName,
});

export type CrewRoutingDeps = {
  planTaskRoute: PlanTaskRoute;
  respondToTask?: RespondToTask;
  getTaskTimeline?: GetTaskTimeline;
  getDirectory?: GetDirectory;
  saveFacility?: SaveFacility;
  rerouteOpenTasks: RerouteOpenTasks;
  listOpenTasks: ListOpenTasks;
  getRouteHazards: GetRouteHazards;
  listCrewSubstations: ListCrewSubstations;
};

/**
 * DRIVING ADAPTER for Flow 4 (crew routes) and the reroute in Flow 5. Maps domain ↔ wire DTOs.
 * Mounted behind the session middleware (app.ts); use cases check access with the team's roles.
 */
export const taskRoutes = (deps: CrewRoutingDeps) =>
  new Hono<AppEnv>()
    .onError(handleRoutingError)
    .get("/tasks/open", async (c) => {
      const crewId = c.req.query("crewId");
      const views = await deps.listOpenTasks.execute(c.get("actor"), crewId ? { crewId } : {});
      return c.json(OpenTasksResponse.parse({ tasks: views.map((v) => ({
        summary: v.summary,
        task: toTaskDto(v.task),
        response: toTaskSummary(v.response.task, { teamName: v.response.teamName, lastEvent: v.response.lastEvent }),
        access: v.access, destination: v.destination, person: v.person,
      })) }));
    })
    .post("/tasks/reroute", async (c) => {
      const { now, municipalityId } = parseWith(RerouteOpenTasksRequest, await readJson(c));
      const result = await deps.rerouteOpenTasks.execute(c.get("actor"), { now: new Date(now), municipalityId });
      return c.json(RerouteOpenTasksResponse.parse(result));
    })
    .post("/tasks/:id/actions", async (c) => {
      if (!deps.respondToTask) return c.notFound();
      const body = parseWith(TaskActionRequest, await readJson(c));
      const actor = c.get("actor");
      const { task, event } = await deps.respondToTask.execute(actor, { taskId: parseWith(Id, c.req.param("id")), ...body });
      return c.json(TaskActionResponse.parse({
        task: toTaskSummary(task, { teamName: null, lastEvent: event }),
        event: toTaskEventDto({ ...event, actorName: actor.name, teamName: null }),
      }));
    })
    .get("/tasks/:id/timeline", async (c) => {
      if (!deps.getTaskTimeline) return c.notFound();
      const t = await deps.getTaskTimeline.execute(c.get("actor"), parseWith(Id, c.req.param("id")));
      const last = [...t.events].reverse().find((e) => e.kind !== "position") ?? null;
      const teamName = t.events.findLast((e) => e.kind === "assigned" || e.kind === "accepted")?.teamName ?? null;
      return c.json(TaskTimelineResponse.parse({
        task: toTaskSummary(t.task, { teamName: t.task.teamId ? teamName : null, lastEvent: last }),
        access: t.access,
        events: t.events.map(toTaskEventDto),
      }));
    })
    .get("/directory", async (c) => {
      if (!deps.getDirectory) return c.notFound();
      return c.json(DirectoryResponse.parse({ organisations: await deps.getDirectory.execute(c.get("actor")) }));
    })
    .post("/organisations/:id/facilities", async (c) => {
      if (!deps.saveFacility) return c.notFound();
      const body = parseWith(SaveFacilityRequest, await readJson(c));
      const facility = await deps.saveFacility.execute(c.get("actor"), { organisationId: parseWith(Id, c.req.param("id")), ...body });
      return c.json(FacilityDto.parse(facility), 201);
    })
    .put("/organisations/:id/facilities/:facilityId", async (c) => {
      if (!deps.saveFacility) return c.notFound();
      const body = parseWith(SaveFacilityRequest, await readJson(c));
      const facility = await deps.saveFacility.execute(c.get("actor"), {
        organisationId: parseWith(Id, c.req.param("id")), facilityId: parseWith(Id, c.req.param("facilityId")), ...body,
      });
      return c.json(FacilityDto.parse(facility));
    })
    .post("/tasks/:id/route", async (c) => {
      const body = parseWith(PlanTaskRouteRequest, await readJson(c));
      const task = await deps.planTaskRoute.execute(c.get("actor"), {
        taskId: c.req.param("id"),
        now: new Date(body.now),
        ...(body.from ? { from: body.from } : {}),
      });
      return c.json(TaskResponse.parse(toTaskDto(task)));
    })
    .get("/route-hazards", async (c) => {
      const { now, municipalityId } = parseWith(RouteHazardsQuery, c.req.query());
      const selection = await deps.getRouteHazards.execute(c.get("actor"), { now: new Date(now), municipalityId });
      return c.json(RouteHazardsResponse.parse(toHazardsDto(selection)));
    })
    .get("/crew/substations", async (c) => {
      const { now, municipalityId } = parseWith(CrewSubstationsQuery, c.req.query());
      const list = await deps.listCrewSubstations.execute(c.get("actor"), { municipalityId, now: new Date(now) });
      return c.json(CrewSubstationsResponse.parse({ substations: list.map(toSubstationDto) }));
    });

const toTaskDto = (task: Task): TaskResponse => ({
  ...task,
  route: task.route && { ...task.route, computedAt: task.route.computedAt.toISOString() },
});

const toHazardsDto = (selection: RouteHazardSelection): RouteHazardsResponse => ({
  basis: selection.basis,
  signals: selection.signals.map((s) => ({
    id: s.id,
    kind: s.kind,
    stage: s.stage,
    area: s.area,
    issuedAt: s.issuedAt.toISOString(),
    expectedAt: s.expectedAt?.toISOString() ?? null,
    confidence: s.confidence,
    label: s.provenance.label,
    euSpace: s.provenance.euSpace,
  })),
});

const toSubstationDto = ({ substation, status, expectedAt, signalIds }: CrewSubstation) => ({
  osmRef: substation.osmRef,
  name: substation.name,
  voltagesKv: [...substation.voltagesKv],
  location: substation.location,
  status,
  expectedAt: expectedAt?.toISOString() ?? null,
  signalIds: [...signalIds],
});

const readJson = async (c: Context): Promise<unknown> => {
  try {
    return await c.req.json();
  } catch {
    throw new BadRequestError("The request body must be JSON.");
  }
};

/**
 * Routing's domain errors in the shared ApiError shape (matched by name, so this adapter never imports
 * use cases). Anything else, including the team's ForbiddenError, goes to the app-wide handler.
 */
const ROUTING_ERRORS: Record<string, [ContentfulStatusCode, ApiError["error"]["code"]]> = {
  TaskNotFoundError: [404, "not_found"],
  TaskClosedError: [409, "validation_failed"],
  PersonLocationMissingError: [422, "validation_failed"],
  StartInHazardError: [422, "validation_failed"],
  RouteNotFoundError: [422, "validation_failed"],
  RoutingUnavailableError: [502, "upstream_failed"],
};

const handleRoutingError = (error: Error, c: Context) => {
  const known = ROUTING_ERRORS[error.name];
  if (!known) return handleError(error, c);
  const [status, code] = known;
  if (status === 502) console.error(error);
  return c.json({ error: { code, message: error.message } } satisfies ApiError, status);
};
