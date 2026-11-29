import { canFollowResponse, taskAccess, teamsOf, type User } from "../../domain/access.js";
import { activeAt } from "../../domain/hazard-signal.js";
import { teamById } from "../../domain/response.js";
import type { ListIncidents } from "../ports/in/list-incidents.js";
import type { ListNotifications, Notification } from "../ports/in/notifications.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { SignalRepository } from "../ports/out/signal-repository.js";
import type { TaskRepository } from "../ports/out/task-repository.js";

type Deps = {
  incidents: ListIncidents;
  tasks: TaskRepository;
  directory: DirectoryRepository;
  signals: SignalRepository;
  clock: () => Date | Promise<Date>;
};

const LIMIT = 30;

/**
 * What needs this person's attention, derived from what already happened: an incident opening, a
 * request reaching dispatch, an assignment reaching a team, a hand-off to water rescue, a satellite
 * extent arriving. Nothing is stored; visibility is the task policy, so nobody is told about work
 * they may not see.
 */
export class ListNotificationsUseCase implements ListNotifications {
  constructor(private readonly deps: Deps) {}

  async execute(actor: User): Promise<Notification[]> {
    const [now, dir, incidents, active, signals] = await Promise.all([
      this.deps.clock(), this.deps.directory.load(), this.deps.incidents.execute(actor), this.deps.tasks.listActive(), this.deps.signals.list(),
    ]);
    const out: Notification[] = [];
    const isAdmin = actor.grants.some((g) => g.role === "regional_admin");
    const officerOf = (municipalityId: string) => isAdmin || actor.grants.some((g) => g.role === "municipality_officer" && g.municipalityId === municipalityId);
    const myTeams = new Set(teamsOf(actor));
    const teamName = (id: string | null) => (id ? teamById(dir, id)?.name ?? "A team" : "A team");

    for (const i of incidents)
      out.push({
        id: `incident:${i.id}`, kind: "incident", at: i.openedAt,
        title: `Flood warning: ${i.municipalityName}`,
        body: `Copernicus EFAS · ${i.people} people lose power · ${i.substations} substations in the zone`,
        href: officerOf(i.municipalityId) || actor.grants.some((g) => g.role === "dispatcher") ? `/alerts/${i.id}` : "/incidents",
      });

    const visible = active.map((task) => ({ task, access: taskAccess(actor, task, dir) })).filter((v) => v.access.see);
    const byId = new Map(visible.map((v) => [v.task.id, v]));
    for (const alertId of new Set(visible.map((v) => v.task.alertId)))
      for (const e of await this.deps.tasks.events({ alertId })) {
        const v = byId.get(e.taskId);
        if (!v || e.actorId === actor.id || e.at > now) continue;
        const { task, access } = v;
        const officer = officerOf(task.municipalityId);
        const dispatch = access.assign || access.acknowledge;
        const crewHref = `/crew?municipality=${task.municipalityId}&task=${task.id}`;
        const href = officer && !dispatch && myTeams.size === 0 ? `/alerts/${task.alertId}?person=${task.personId}` : crewHref;
        const needs = task.bring.length ? task.bring.join(", ") : "help";
        const n = (kind: Notification["kind"], title: string, body: string) => out.push({ id: `event:${e.id}`, kind, at: e.at, title, body, href });
        switch (e.kind) {
          case "created":
            if (dispatch || access.claim) n("request", "New request in your area", `Needs: ${needs}. From the town hall.`);
            break;
          case "acknowledged":
            if (officer) n("progress", "Dispatch acknowledged the request", e.text ?? "");
            break;
          case "assigned":
            if (e.teamId && myTeams.has(e.teamId)) n("assigned", "Assigned to your team", `Needs: ${needs}. Accept it to start.`);
            else if (officer) n("progress", `${teamName(e.teamId)} assigned`, e.text ?? "");
            break;
          case "accepted":
            if (officer || dispatch) n("accepted", `${teamName(e.teamId)} accepted`, e.text ?? "");
            break;
          case "status":
            if (officer || dispatch) n("progress", e.text ?? "Status changed", teamName(e.teamId));
            break;
          case "escalated":
            if (access.claim || access.progress || dispatch || officer) n("escalated", "Cut off: needs a boat team", e.text ?? "Handed to water rescue.");
            break;
        }
      }

    // A satellite extent reaches everyone following a response in its area.
    const follows = isAdmin || actor.grants.some((g) => g.role === "municipality_officer" && canFollowResponse(actor, g.municipalityId, dir)) || myTeams.size > 0
      || actor.grants.some((g) => g.role === "dispatcher");
    if (follows)
      for (const s of activeAt(signals, now).filter((s) => s.stage === "observed"))
        out.push({
          id: `signal:${s.id}`, kind: "satellite", at: s.issuedAt,
          title: "Satellite flood extent arrived",
          body: `${s.provenance.label}. Saved routes are rechecked against it.`,
          href: "/crew",
        });

    return out.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LIMIT);
  }
}
