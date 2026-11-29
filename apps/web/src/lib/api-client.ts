import "server-only";
import { IncidentWorkspaceResponse, type IncidentCoordinationRequest } from "@firstreach/contracts";
import {
  NotificationList, TaskActionResponse, TaskTimelineResponse, DirectoryResponse, FacilityDto, IncidentList, ReplayState, AlertDetail, AlertPersonDetail, AlertSummaryList, ApiError, AreaCandidateList, ContactUpdateResult, CreatedMunicipality, Me, MunicipalityList, MunicipalitySetup, RegisterImportResult, Session, SignalRunReport, SubstationImportResult, UserList, type CreateMunicipalityRequest, type SetContactStatusRequest, type TaskActionRequest, type SaveFacilityRequest, CrewSubstationsResponse, OpenTasksResponse, RerouteOpenTasksResponse, RouteHazardsResponse, TaskResponse, type LonLat,
} from "@firstreach/contracts";
import type { z } from "zod";
import { readSessionToken } from "./session";

/**
 * Web-side adapter for the API. Components and actions never call fetch() directly.
 * Every response is validated against the shared contract. The signed-in user's session
 * (an httpOnly cookie) is forwarded as a bearer token; the API enforces what that user may do.
 */
const API_URL = process.env.API_URL ?? "http://localhost:4000";

export type ApiFailure = ApiError["error"];
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiFailure };

const unreachable: ApiFailure = {
  code: "upstream_failed",
  message: "FirstReach's server is not reachable. Check that the API is running.",
};

const request = async <T>(path: string, init: RequestInit, schema: z.ZodType<T> | null): Promise<ApiResult<T>> => {
  const token = await readSessionToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init, headers });
  } catch {
    return { ok: false, error: unreachable };
  }
  if (!res.ok) {
    const body = ApiError.safeParse(await res.json().catch(() => null));
    return { ok: false, error: body.success ? body.data.error : { code: "internal", message: `Unexpected response (${res.status}).` } };
  }
  if (!schema) return { ok: true, data: undefined as T };
  return { ok: true, data: schema.parse(await res.json()) };
};

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  replay: () => request("/replay", {}, ReplayState),
  seekReplay: (at: string, reset: boolean) => request("/replay/seek", json("POST", { at, reset }), ReplayState),
  me: () => request("/me", {}, Me),
  notifications: () => request("/notifications", {}, NotificationList),
  demoUsers: () => request("/auth/demo-users", {}, UserList),
  demoSignIn: (userId: string) => request("/auth/demo-sign-in", json("POST", { userId }), Session),
  listMunicipalities: () => request("/municipalities", {}, MunicipalityList),
  getMunicipalitySetup: (id: string) => request(`/municipalities/${encodeURIComponent(id)}/setup`, {}, MunicipalitySetup),
  createMunicipality: (body: CreateMunicipalityRequest) => request("/municipalities", json("POST", body), CreatedMunicipality),
  searchAreas: (q: string) => request(`/areas/search?${new URLSearchParams({ q })}`, {}, AreaCandidateList),
  setArea: (id: string, ref: string) => request(`/municipalities/${encodeURIComponent(id)}/area`, json("PUT", { ref }), null),
  importSubstations: (id: string) =>
    request(`/municipalities/${encodeURIComponent(id)}/substations/import`, { method: "POST" }, SubstationImportResult),
  importRegister: (id: string, csv: string) =>
    request(
      `/municipalities/${encodeURIComponent(id)}/register`,
      { method: "PUT", headers: { "Content-Type": "text/csv" }, body: csv },
      RegisterImportResult,
    ),
  runSignals: (at: string) => request("/signals/run", json("POST", { at }), SignalRunReport),
  listIncidents: () => request("/incidents", {}, IncidentList),
  incidentWorkspace: (id: string) => request(`/incidents/${encodeURIComponent(id)}`, {}, IncidentWorkspaceResponse),
  coordinateIncident: (id: string, body: IncidentCoordinationRequest) => request(`/incidents/${encodeURIComponent(id)}/coordination`, json("POST", body), null),
  listAlerts: (municipalityId: string) => request(`/municipalities/${encodeURIComponent(municipalityId)}/alerts`, {}, AlertSummaryList),
  getAlert: (id: string) => request(`/alerts/${encodeURIComponent(id)}`, {}, AlertDetail),
  /** Logged by the API: every call is an access to a named person. */
  getAlertPerson: (alertId: string, personId: string) =>
    request(`/alerts/${encodeURIComponent(alertId)}/people/${encodeURIComponent(personId)}`, {}, AlertPersonDetail),
  setContactStatus: (alertId: string, personId: string, body: SetContactStatusRequest) =>
    request(`/alerts/${encodeURIComponent(alertId)}/people/${encodeURIComponent(personId)}/status`, json("POST", body), ContactUpdateResult),
  // crew routing (Flow 4, reroute in Flow 5)
  /** Claim, assign, start, arrive, finish, can't reach, position, note: checked against the task policy by the API. */
  taskAction: (id: string, body: TaskActionRequest) => request(`/tasks/${encodeURIComponent(id)}/actions`, json("POST", body), TaskActionResponse),
  taskTimeline: (id: string) => request(`/tasks/${encodeURIComponent(id)}/timeline`, {}, TaskTimelineResponse),
  directory: () => request("/directory", {}, DirectoryResponse),
  saveFacility: (organisationId: string, body: SaveFacilityRequest, facilityId?: string) =>
    request(
      `/organisations/${encodeURIComponent(organisationId)}/facilities${facilityId ? `/${encodeURIComponent(facilityId)}` : ""}`,
      json(facilityId ? "PUT" : "POST", body),
      FacilityDto,
    ),
  openTasks: (crewId?: string) => request(crewId ? `/tasks/open?${new URLSearchParams({ crewId })}` : "/tasks/open", {}, OpenTasksResponse),
  routeHazards: (now: string, municipalityId: string) =>
    request(`/route-hazards?${new URLSearchParams({ now, municipalityId })}`, {}, RouteHazardsResponse),
  crewSubstations: (now: string, municipalityId: string) =>
    request(`/crew/substations?${new URLSearchParams({ now, municipalityId })}`, {}, CrewSubstationsResponse),
  /** Omit `from` in replay; the API uses the fixed crew start. */
  planTaskRoute: (taskId: string, now: string, from?: LonLat) =>
    request(`/tasks/${encodeURIComponent(taskId)}/route`, json("POST", from ? { now, from } : { now }), TaskResponse),
  rerouteOpenTasks: (now: string, municipalityId: string) =>
    request("/tasks/reroute", json("POST", { now, municipalityId }), RerouteOpenTasksResponse),
};
