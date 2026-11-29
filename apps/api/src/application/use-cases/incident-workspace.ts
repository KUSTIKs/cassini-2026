import { can, canFollowResponse, taskAccess, type User } from "../../domain/access.js";
import { DomainValidationError } from "../../domain/errors.js";
import type { IncidentCoordinationRepository } from "../ports/out/incident-coordination-repository.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { MunicipalityRepository } from "../ports/out/municipality-repository.js";
import type { TaskRepository } from "../ports/out/task-repository.js";
import type { UserRepository } from "../ports/out/user-repository.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { ContactRepository } from "../ports/out/contact-repository.js";
import type { GetIncidentWorkspace, IncidentWorkspace, CoordinationAction, UpdateIncidentCoordination } from "../ports/in/incident-workspace.js";
import { ForbiddenError, NotFoundError } from "../errors.js";
import { countStates, groupByPerson, summarizeContact } from "../alert-people.js";

type Deps = {
  coordination: IncidentCoordinationRepository; alerts: AlertRepository; municipalities: MunicipalityRepository;
  tasks: TaskRepository; contacts: ContactRepository; users: UserRepository; directory: DirectoryRepository;
};
export class GetIncidentWorkspaceUseCase implements GetIncidentWorkspace {
  constructor(private readonly deps: Deps) {}
  async execute(actor: User, alertId: string): Promise<IncidentWorkspace> {
    const alert = await this.deps.alerts.get(alertId);
    if (!alert) throw new NotFoundError("Incident", alertId);
    const dir = await this.deps.directory.load();
    if (!canFollowResponse(actor, alert.municipalityId, dir)) throw new ForbiddenError("You can't view this incident.");
    const [coordination, town, allTasks, users, contacts] = await Promise.all([
      this.deps.coordination.get(alertId), this.deps.municipalities.get(alert.municipalityId),
      this.deps.tasks.listByAlert(alertId), this.deps.users.list(), this.deps.contacts.listByAlert(alertId),
    ]);
    const name = (id: string | null) => users.find(u => u.id === id)?.name ?? null;
    const tasks = allTasks.filter(t => taskAccess(actor, t, dir).see);
    const open = tasks.filter(t => t.state !== "done");
    const byPerson = groupByPerson(contacts);
    const counts = countStates(alert.people.map(p => summarizeContact(byPerson.get(p.personId) ?? [])));
    const organisations = [...new Set(tasks.map(t => t.acknowledgement?.organisationId ?? dir.teams.find(team => team.id === t.teamId)?.organisationId).filter((id): id is string => !!id))];
    return {
      id: alert.id, municipalityName: town?.name ?? "Municipality", status: alert.status, openedAt: alert.openedAt,
      people: alert.people.length, notContacted: counts.not_contacted, needsHelp: counts.needs_help,
      coordination: { ...coordination, coordinatorName: name(coordination.coordinatorId), events: coordination.events.map(e => ({ ...e, actorName: name(e.actorId) ?? "Former coordinator" })) },
      canCoordinate: alert.status === "active" && can(actor, "incident.coordinate", alert.municipalityId),
      isCoordinator: coordination.coordinatorId === actor.id,
      canSeeRequests: actor.grants.some(g => g.role !== "grid_operator" && canFollowResponse({ ...actor, grants: [g] }, alert.municipalityId, dir)),
      canCall: actor.grants.some(g => g.role === "municipality_officer" && g.municipalityId === alert.municipalityId) && alert.status === "active",
      attention: {
        awaitingAcknowledgement: open.filter(t => t.state === "open" && !t.acknowledgement).length,
        awaitingAssignment: open.filter(t => t.state === "open" && !!t.acknowledgement).length,
        awaitingAcceptance: open.filter(t => t.state === "assigned" && !t.acceptance).length,
        inProgress: open.filter(t => !!t.acceptance || t.state === "en_route" || t.state === "on_scene").length,
        completed: tasks.length - open.length, cutOff: open.filter(t => t.state === "open" && !!t.escalation).length,
      },
      requests: tasks.map(task => ({ task, organisationName: dir.organisations.find(o => o.id === task.acknowledgement?.organisationId)?.name ?? null, teamName: dir.teams.find(t => t.id === task.teamId)?.name ?? null })),
      participants: organisations.map(id => ({ id, name: dir.organisations.find(o => o.id === id)?.name ?? "Former organisation",
        requests: tasks.filter(t => t.acknowledgement?.organisationId === id || dir.teams.find(team => team.id === t.teamId)?.organisationId === id).length,
        accepted: tasks.filter(t => !!t.acceptance && dir.teams.find(team => team.id === t.teamId)?.organisationId === id).length })),
    };
  }
}

export class UpdateIncidentCoordinationUseCase implements UpdateIncidentCoordination {
  constructor(private readonly deps: Pick<Deps, "coordination" | "alerts"> & { clock: () => Date | Promise<Date>; newId: () => string }) {}
  async execute(actor: User, alertId: string, input: CoordinationAction) {
    const alert = await this.deps.alerts.get(alertId);
    if (!alert) throw new NotFoundError("Incident", alertId);
    if (!can(actor, "incident.coordinate", alert.municipalityId)) throw new ForbiddenError("Only the municipality's officers or regional coordinators can coordinate this incident.");
    if (alert.status !== "active") throw new DomainValidationError("This incident is closed.");
    const current = await this.deps.coordination.get(alertId);
    if (input.expectedVersion !== current.version) throw new DomainValidationError("Coordination changed. Refresh before taking over or saving.");
    if (input.action === "coordinate" && current.coordinatorId === actor.id) return current;
    const summary = input.action === "summary" ? input.summary.trim() : current.summary;
    if (summary.length > 1000) throw new DomainValidationError("Keep the operational summary under 1000 characters.");
    const next = { ...current, coordinatorId: input.action === "coordinate" ? actor.id : current.coordinatorId,
      summary, version: current.version + 1,
      events: [...current.events, { id: this.deps.newId(), actorId: actor.id, at: await this.deps.clock(),
        text: input.action === "coordinate" ? (current.coordinatorId ? "Took over incident coordination" : "Started coordinating the incident") : "Updated the operational summary" }] };
    if (!await this.deps.coordination.save(current.version, next)) throw new DomainValidationError("Coordination changed. Refresh and try again.");
    return next;
  }
}
