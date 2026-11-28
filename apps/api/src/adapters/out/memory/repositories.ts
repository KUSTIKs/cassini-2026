import type { AlertRepository } from "../../../application/ports/out/alert-repository.js";
import type { AuditRepository } from "../../../application/ports/out/audit-repository.js";
import type { ContactRepository } from "../../../application/ports/out/contact-repository.js";
import type { DirectoryRepository } from "../../../application/ports/out/directory-repository.js";
import type { TaskRepository } from "../../../application/ports/out/task-repository.js";
import type { AuditEntry } from "../../../domain/audit.js";
import type { ContactRecord } from "../../../domain/contact.js";
import type { Facility, Organisation, Team } from "../../../domain/response.js";
import type { Task, TaskEvent } from "../../../domain/task.js";
import type { SignalRepository } from "../../../application/ports/out/signal-repository.js";
import type { UserRepository } from "../../../application/ports/out/user-repository.js";
import type { Alert } from "../../../domain/alert.js";
import type { HazardSignal } from "../../../domain/hazard-signal.js";
import { sameGrant, type RoleGrant, type User } from "../../../domain/access.js";
import type { MunicipalityRepository } from "../../../application/ports/out/municipality-repository.js";
import type { RegisterRepository } from "../../../application/ports/out/register-repository.js";
import type { SubstationRepository } from "../../../application/ports/out/substation-repository.js";
import type { Municipality, MunicipalityArea } from "../../../domain/municipality.js";
import type { RegisteredPerson } from "../../../domain/registered-person.js";
import type { SubstationLink } from "../../../domain/substation-assignment.js";
import type { Substation } from "../../../domain/substation.js";

/** DRIVEN ADAPTERS kept in memory: for tests and for running without a database. */

export class InMemoryMunicipalityRepository implements MunicipalityRepository {
  readonly items = new Map<string, Municipality>();
  async create(m: Municipality) { this.items.set(m.id, m); }
  async list() { return [...this.items.values()].sort((a, b) => a.name.localeCompare(b.name)); }
  async get(id: string) { return this.items.get(id) ?? null; }
  async setArea(id: string, area: MunicipalityArea) {
    const m = this.items.get(id);
    if (m) this.items.set(id, { ...m, area });
  }
}

export class InMemorySubstationRepository implements SubstationRepository {
  readonly items = new Map<string, Substation[]>();
  async replaceForMunicipality(id: string, items: readonly Substation[]) { this.items.set(id, [...items]); }
  async listByMunicipality(id: string) { return this.items.get(id) ?? []; }
  async countByMunicipality() {
    return Object.fromEntries([...this.items].map(([id, list]) => [id, list.length]));
  }
}

export class InMemoryRegisterRepository implements RegisterRepository {
  readonly items = new Map<string, { people: RegisteredPerson[]; importedAt: Date }>();

  async replaceForMunicipality(id: string, people: readonly RegisteredPerson[], importedAt: Date) {
    this.items.set(id, { people: [...people], importedAt });
  }
  async listLocations(id: string) {
    return (this.items.get(id)?.people ?? []).map((p) => ({ id: p.id, location: p.location }));
  }
  async setSubstationLinks(id: string, links: readonly SubstationLink[]) {
    const entry = this.items.get(id);
    if (!entry) return;
    const byPerson = new Map(links.map((l) => [l.personId, l.substationRef]));
    entry.people = entry.people.map((p) =>
      byPerson.has(p.id) ? { ...p, substationRef: byPerson.get(p.id) ?? null } : p,
    );
  }
  async stats(id: string) {
    const entry = this.items.get(id);
    const people = entry?.people ?? [];
    const byDevice = { ventilator: 0, oxygen_concentrator: 0, other: 0 };
    const bySubstation: Record<string, number> = {};
    for (const p of people) {
      byDevice[p.device] += 1;
      if (p.substationRef) bySubstation[p.substationRef] = (bySubstation[p.substationRef] ?? 0) + 1;
    }
    return {
      total: people.length,
      byDevice,
      bySubstation,
      unlinked: people.filter((p) => p.substationRef === null).length,
      importedAt: entry?.importedAt ?? null,
    };
  }
  async countByMunicipality() {
    return Object.fromEntries([...this.items].map(([id, e]) => [id, e.people.length]));
  }
  async listForExposure(id: string) {
    return (this.items.get(id)?.people ?? []).map(({ id: personId, location, device, backupHours, livesAlone, floor, mobility, substationRef }) =>
      ({ id: personId, location, device, backupHours, livesAlone, floor, mobility, substationRef }));
  }
  async getPeople(id: string, ids: readonly string[]) {
    return (this.items.get(id)?.people ?? []).filter((p) => ids.includes(p.id));
  }
}

export class InMemoryUserRepository implements UserRepository {
  readonly items = new Map<string, User>();
  async create(user: User) { this.items.set(user.id, user); }
  async get(id: string) { return this.items.get(id) ?? null; }
  async list() { return [...this.items.values()]; }
  async findByEmail(email: string) {
    return [...this.items.values()].find((u) => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
  }
  async addGrant(userId: string, grant: RoleGrant) {
    const user = this.items.get(userId);
    if (user && !user.grants.some((g) => sameGrant(g, grant))) this.items.set(userId, { ...user, grants: [...user.grants, grant] });
  }
}

export class InMemorySignalRepository implements SignalRepository {
  readonly items = new Map<string, HazardSignal>();
  async upsert(signals: readonly HazardSignal[]) { for (const s of signals) this.items.set(s.id, s); }
  async list() { return [...this.items.values()]; }
}

export class InMemoryAlertRepository implements AlertRepository {
  readonly items = new Map<string, Alert>();
  async findActive(municipalityId: string) {
    return [...this.items.values()].find((a) => a.municipalityId === municipalityId && a.status === "active") ?? null;
  }
  async get(id: string) { return this.items.get(id) ?? null; }
  async listByMunicipality(municipalityId: string) {
    return [...this.items.values()].filter((a) => a.municipalityId === municipalityId).sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime());
  }
  async save(alert: Alert) { this.items.set(alert.id, alert); }
}

export class InMemoryContactRepository implements ContactRepository {
  readonly items: ContactRecord[] = [];
  async append(record: ContactRecord) { this.items.push(record); }
  async listByAlert(alertId: string) { return this.items.filter((r) => r.alertId === alertId); }
}

export class InMemoryTaskRepository implements TaskRepository {
  readonly items = new Map<string, Task>();
  readonly eventLog: TaskEvent[] = [];
  async get(id: string) { return this.items.get(id) ?? null; }
  async replace(expected: Task, next: Task, events: readonly TaskEvent[]) {
    const current = this.items.get(expected.id);
    if (!current || (current.revision ?? 0) !== (expected.revision ?? 0) || current.updatedAt.getTime() !== expected.updatedAt.getTime()) return false;
    this.items.set(next.id, { ...next, revision: (expected.revision ?? 0) + 1 });
    this.eventLog.push(...events);
    return true;
  }
  async findOpen(alertId: string, personId: string) {
    return [...this.items.values()].find((t) => t.alertId === alertId && t.personId === personId && t.state !== "done") ?? null;
  }
  async listByAlert(alertId: string) { return [...this.items.values()].filter((t) => t.alertId === alertId); }
  /** In memory there's no alert table to join: every task that isn't done counts as active. */
  async listActive() { return [...this.items.values()].filter((t) => t.state !== "done"); }
  async save(task: Task, events: readonly TaskEvent[] = []) { this.items.set(task.id, task); this.eventLog.push(...events); }
  async appendEvents(events: readonly TaskEvent[]) { this.eventLog.push(...events); }
  async events(filter: { taskId?: string; alertId?: string }) {
    return this.eventLog.filter((e) => (!filter.taskId || e.taskId === filter.taskId) && (!filter.alertId || e.alertId === filter.alertId));
  }
}

export class InMemoryDirectoryRepository implements DirectoryRepository {
  readonly organisations = new Map<string, Organisation>();
  readonly facilities = new Map<string, Facility>();
  readonly teams = new Map<string, Team>();
  async load() {
    return { organisations: [...this.organisations.values()], facilities: [...this.facilities.values()], teams: [...this.teams.values()] };
  }
  async saveOrganisation(o: Organisation) { this.organisations.set(o.id, o); }
  async saveFacility(f: Facility) { this.facilities.set(f.id, f); }
  async saveTeam(t: Team) { this.teams.set(t.id, t); }
}

export class InMemoryAuditRepository implements AuditRepository {
  readonly items: AuditEntry[] = [];
  async append(entry: AuditEntry) { this.items.push(entry); }
  async listByAlert(alertId: string) { return this.items.filter((e) => e.alertId === alertId); }
}
