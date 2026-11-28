import { can, canFollowResponse, type User } from "../../domain/access.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import { countStates, groupByPerson, summarizeContact } from "../alert-people.js";
import type { IncidentSummary, ListIncidents } from "../ports/in/list-incidents.js";
import type { AlertRepository } from "../ports/out/alert-repository.js";
import type { ContactRepository } from "../ports/out/contact-repository.js";
import type { MunicipalityRepository } from "../ports/out/municipality-repository.js";
import type { TaskRepository } from "../ports/out/task-repository.js";

export class ListIncidentsUseCase implements ListIncidents {
  constructor(private readonly deps: {
    municipalities: MunicipalityRepository;
    alerts: AlertRepository;
    contacts: ContactRepository;
    tasks: TaskRepository;
    directory?: DirectoryRepository;
  }) {}

  async execute(actor: User): Promise<IncidentSummary[]> {
    const dir = await this.deps.directory?.load();
    const visible = (await this.deps.municipalities.list()).filter((m) => dir ? canFollowResponse(actor, m.id, dir) : can(actor, "municipality.view", m.id));
    const groups = await Promise.all(visible.map(async (m) => {
      const alerts = (await this.deps.alerts.listByMunicipality(m.id)).filter((a) => a.status === "active");
      return Promise.all(alerts.map(async (a): Promise<IncidentSummary> => {
        const [contacts, tasks] = await Promise.all([
          this.deps.contacts.listByAlert(a.id), this.deps.tasks.listByAlert(a.id),
        ]);
        const byPerson = groupByPerson(contacts);
        const counters = countStates(a.people.map((p) => summarizeContact(byPerson.get(p.personId) ?? [])));
        const remaining = a.people.filter((p) => summarizeContact(byPerson.get(p.personId) ?? []).state !== "away");
        return {
          id: a.id, municipalityId: m.id, municipalityName: m.name, region: m.region,
          openedAt: a.openedAt, updatedAt: a.updatedAt,
          people: a.people.length, substations: a.substations.length,
          shortestHoursLeft: remaining.length ? Math.min(...remaining.map((p) => p.hoursLeft)) : null,
          notContacted: counters.not_contacted, needsHelp: counters.needs_help, notReached: counters.not_reached,
          openTasks: tasks.filter((t) => t.state !== "done").length,
        };
      }));
    }));
    return groups.flat().sort((a, b) =>
      (a.shortestHoursLeft ?? Infinity) - (b.shortestHoursLeft ?? Infinity) ||
      a.municipalityName.localeCompare(b.municipalityName) || a.id.localeCompare(b.id));
  }
}
