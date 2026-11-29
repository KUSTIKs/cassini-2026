import { RunSignalsRequest, SetContactStatusRequest } from "@firstreach/contracts";
import { IncidentList, NotificationList } from "@firstreach/contracts";
import type { ListNotifications } from "../../../../application/ports/in/notifications.js";
import type { ListIncidents } from "../../../../application/ports/in/list-incidents.js";
import type { Replay } from "../../../../application/ports/in/replay.js";
import { BadRequestError } from "../errors.js";
import { Hono } from "hono";
import { IncidentWorkspaceResponse, IncidentCoordinationRequest } from "@firstreach/contracts";
import type { GetIncidentWorkspace, UpdateIncidentCoordination } from "../../../../application/ports/in/incident-workspace.js";
import { toTaskSummary } from "../mappers.js";
import type { GetAlert, GetAlertPerson, ListAlerts, RunSignals, SetContactStatus } from "../../../../application/ports/in/alerts.js";
import type { AppEnv } from "../auth.js";
import { toAlertDetail, toAlertPersonDetail, toAlertSummaryList, toContactUpdate, toSignalRunReport } from "../mappers.js";
import { Id, parseWith } from "../validate.js";

export type AlertRouteDeps = {
  listNotifications?: ListNotifications;
  getIncidentWorkspace?: GetIncidentWorkspace;
  updateIncidentCoordination?: UpdateIncidentCoordination;
  runSignals: RunSignals;
  replay?: Replay;
  listAlerts: ListAlerts;
  listIncidents: ListIncidents;
  getAlert: GetAlert;
  getAlertPerson: GetAlertPerson;
  setContactStatus: SetContactStatus;
};

/** Mounted at the root; every path here needs a session (see app.ts). */
export const alertRoutes = (deps: AlertRouteDeps) =>
  new Hono<AppEnv>()
    .get("/incidents", async (c) => {
      const items = await deps.listIncidents.execute(c.get("actor"));
      return c.json(IncidentList.parse({ items: items.map((i) => ({ ...i, openedAt: i.openedAt.toISOString(), updatedAt: i.updatedAt.toISOString() })) }));
    })
    .get("/notifications", async (c) => {
      if (!deps.listNotifications) return c.notFound();
      const items = await deps.listNotifications.execute(c.get("actor"));
      return c.json(NotificationList.parse({ items: items.map((n) => ({ ...n, at: n.at.toISOString() })) }));
    })
    .get("/incidents/:id", async (c) => {
      if (!deps.getIncidentWorkspace) return c.notFound();
      const v = await deps.getIncidentWorkspace.execute(c.get("actor"), parseWith(Id, c.req.param("id")));
      return c.json(IncidentWorkspaceResponse.parse({ ...v, openedAt: v.openedAt.toISOString(),
        coordination: { ...v.coordination, events: v.coordination.events.map(e => ({ ...e, at: e.at.toISOString() })) },
        requests: v.requests.map(r => ({ ...r, task: toTaskSummary({ ...r.task, completionNote: null }, { teamName: r.teamName, lastEvent: null }) })) }));
    })
    .post("/incidents/:id/coordination", async (c) => {
      if (!deps.updateIncidentCoordination) return c.notFound();
      const body = parseWith(IncidentCoordinationRequest, await c.req.json().catch(() => null));
      const result = await deps.updateIncidentCoordination.execute(c.get("actor"), parseWith(Id, c.req.param("id")), body);
      return c.json({ version: result.version });
    })
    .post("/signals/run", async (c) => {
      if (deps.replay && (await deps.replay.get(c.get("actor"))).at)
        throw new BadRequestError("Use the replay controls while the demo clock is active.");
      const { at } = parseWith(RunSignalsRequest, await c.req.json().catch(() => null));
      return c.json(toSignalRunReport(await deps.runSignals.execute(c.get("actor"), { at: new Date(at) })));
    })
    .get("/municipalities/:id/alerts", async (c) => {
      const id = parseWith(Id, c.req.param("id"));
      return c.json(toAlertSummaryList(await deps.listAlerts.execute(c.get("actor"), id)));
    })
    .get("/alerts/:id", async (c) => {
      const id = parseWith(Id, c.req.param("id"));
      return c.json(toAlertDetail(await deps.getAlert.execute(c.get("actor"), id)));
    })
    .get("/alerts/:id/people/:personId", async (c) => {
      const alertId = parseWith(Id, c.req.param("id"));
      const personId = parseWith(Id, c.req.param("personId"));
      const actor = c.get("actor");
      return c.json(toAlertPersonDetail(await deps.getAlertPerson.execute(actor, { alertId, personId }), actor.id));
    })
    .post("/alerts/:id/people/:personId/status", async (c) => {
      const alertId = parseWith(Id, c.req.param("id"));
      const personId = parseWith(Id, c.req.param("personId"));
      const body = parseWith(SetContactStatusRequest, await c.req.json().catch(() => null));
      return c.json(toContactUpdate(await deps.setContactStatus.execute(c.get("actor"), { alertId, personId, ...body })));
    });
