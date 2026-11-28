import type { AlertDetail, AlertPersonDetail, AlertSummaryList, ContactSummary as ContactDto, ContactUpdateResult, TaskSummary, MunicipalitySetup, MunicipalitySummary, SignalRunReport, SignalSummary, UserSummary } from "@firstreach/contracts";
import type { AlertPersonDetail as PersonDetailView, AlertPersonView, AlertView, ContactSummary, SignalRunReport as RunReport } from "../../../application/ports/in/alerts.js";
import type { Task, TaskEvent } from "../../../domain/task.js";
import type { Alert } from "../../../domain/alert.js";
import type { HazardSignal } from "../../../domain/hazard-signal.js";
import type { MunicipalityOverview, MunicipalitySetupView } from "../../../application/ports/in/municipality-setup.js";
import type { User } from "../../../domain/access.js";

/** Domain → wire. The only place that knows both shapes. */

export const toMunicipalitySummary = (o: MunicipalityOverview): MunicipalitySummary => ({
  id: o.municipality.id,
  name: o.municipality.name,
  region: o.municipality.region,
  createdAt: o.municipality.createdAt.toISOString(),
  stepsDone: o.stepsDone,
  stepsTotal: o.stepsTotal,
  registeredPeople: o.registeredPeople,
});

export const toMunicipalitySetup = (v: MunicipalitySetupView): MunicipalitySetup => ({
  id: v.municipality.id,
  name: v.municipality.name,
  region: v.municipality.region,
  contact: v.municipality.contact,
  area: v.municipality.area ? { label: v.municipality.area.label, geometry: v.municipality.area.geometry } : null,
  steps: v.steps,
  substations: v.substations.map((s) => ({
    id: s.osmRef,
    osmRef: s.osmRef,
    name: s.name,
    voltagesKv: [...s.voltagesKv],
    operator: s.operator,
    location: s.location,
    dependentPeople: s.dependentPeople,
  })),
  register: {
    total: v.register.total,
    byDevice: v.register.byDevice,
    unlinked: v.register.unlinked,
    importedAt: v.register.importedAt?.toISOString() ?? null,
  },
  permissions: v.permissions,
});

export const toUserSummary = (u: User, names: ReadonlyMap<string, string> = new Map()): UserSummary => ({
  id: u.id,
  name: u.name,
  organisation: u.organisation,
  roles: u.grants.map((g) => {
    const organisationId = g.role === "dispatcher" ? g.organisationId : null;
    const teamId = g.role === "responder" ? g.teamId : null;
    const scope = teamId ?? organisationId ?? g.municipalityId;
    return { role: g.role, municipalityId: g.municipalityId, organisationId, teamId, scopeName: scope ? names.get(scope) ?? null : null };
  }),
});

const iso = (d: Date | null) => (d ? d.toISOString() : null);

export const toSignalSummary = (s: HazardSignal): SignalSummary => ({
  id: s.id,
  sourceId: s.sourceId,
  label: s.provenance.label,
  kind: s.kind,
  stage: s.stage,
  issuedAt: s.issuedAt.toISOString(),
  expectedAt: iso(s.expectedAt),
  confidence: s.confidence,
  euSpace: s.provenance.euSpace,
  url: s.provenance.url ?? null,
  area: s.area as SignalSummary["area"],
});

const toContact = (c: ContactSummary): ContactDto => ({ state: c.state, at: iso(c.at), bring: [...c.bring], attempts: c.attempts });
export const toTaskSummary = (t: Task, extra: { teamName: string | null; lastEvent: TaskEvent | null }): TaskSummary => ({
  id: t.id, reason: t.reason, bring: [...t.bring], state: t.state, teamId: t.teamId, teamName: extra.teamName,
  escalation: t.escalation && { ...t.escalation, at: t.escalation.at.toISOString() },
  lastEvent: extra.lastEvent && { kind: extra.lastEvent.kind, at: extra.lastEvent.at.toISOString(), text: extra.lastEvent.text },
  createdAt: t.createdAt.toISOString(), completionNote: t.completionNote, completedAt: iso(t.completedAt),
  acknowledgement: t.acknowledgement ? { ...t.acknowledgement, at: t.acknowledgement.at.toISOString() } : null,
  acceptance: t.acceptance ? { ...t.acceptance, at: t.acceptance.at.toISOString(), expectedArrivalAt: iso(t.acceptance.expectedArrivalAt) } : null,
});
const toTask = (t: (Task & { teamName?: string | null; lastEvent?: TaskEvent | null }) | null): TaskSummary | null =>
  t && toTaskSummary(t, { teamName: t.teamName ?? null, lastEvent: t.lastEvent ?? null });

const toAlertPerson = (p: AlertPersonView) => ({
  personId: p.personId, rank: p.rank, substationRef: p.substationRef, device: p.device, backupHours: p.backupHours,
  hoursUntilOutage: p.hoursUntilOutage, hoursLeft: p.hoursLeft, livesAlone: p.livesAlone, mobility: p.mobility,
  floor: p.floor, homeInZone: p.homeInZone, reason: p.reason, details: p.details,
  contact: toContact(p.contact), task: toTask(p.task),
});

export const toAlertDetail = (v: AlertView): AlertDetail => ({
  id: v.alert.id,
  municipalityId: v.alert.municipalityId,
  municipalityName: v.municipalityName,
  status: v.alert.status,
  openedAt: v.alert.openedAt.toISOString(),
  updatedAt: v.alert.updatedAt.toISOString(),
  sealed: v.sealed,
  signals: v.signals.map(toSignalSummary),
  substations: v.substations.map((s) => ({ osmRef: s.osmRef, hoursUntilOutage: s.hoursUntilOutage, name: s.name, location: s.location })),
  people: v.people.map(toAlertPerson),
  counters: v.counters,
});

export const toAlertPersonDetail = (v: PersonDetailView, viewerId: string): AlertPersonDetail => ({
  ...toAlertPerson(v),
  details: v.details,
  history: v.history.map((r) => ({ state: r.state, bring: [...r.bring], note: r.note, at: r.at.toISOString(), byMe: r.by === viewerId })),
  timeline: v.timeline.map((e) => ({
    id: e.id, at: e.at.toISOString(), kind: e.kind, state: e.state, text: e.text, location: e.location,
    actorName: null, teamName: e.teamName,
  })),
});

export const toContactUpdate = (r: { contact: ContactSummary; task: Task | null }): ContactUpdateResult => ({
  contact: toContact(r.contact),
  task: toTask(r.task),
});

export const toAlertSummaryList = (alerts: Alert[]): AlertSummaryList => ({
  items: alerts.map((a) => ({
    id: a.id, status: a.status, openedAt: a.openedAt.toISOString(), updatedAt: a.updatedAt.toISOString(),
    people: a.people.length, substations: a.substations.length,
  })),
});

export const toSignalRunReport = (r: RunReport): SignalRunReport => ({ ...r, at: r.at.toISOString() });

