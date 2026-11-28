import type { Alert } from "./alert.js";
import type { Municipality } from "./municipality.js";
import { covers, orgById, teamById, type Directory } from "./response.js";
import type { Task } from "./task.js";

/**
 * Who can do what. The whole access policy lives here, as pure functions, so every use case
 * enforces the same rules and the web app only renders what the API says is allowed.
 *
 * A person holds one or more role grants. A grant is a role, plus the municipality it applies to
 * for officers. One duty officer can cover several municipalities (in Czechia, crisis staff of an
 * extended-powers municipality cover the villages around it), and one person can hold different roles.
 *
 * regional_admin        runs FirstReach for a region: creates municipalities and sets them up.
 * grid_operator         holds the vulnerable-customer register: uploads it for any municipality.
 * municipality_officer  mayor or flood duty officer: sees the municipality the grant names.
 * dispatcher            runs one response organisation: its bases, teams and which team takes a task.
 * responder             member of one team: takes tasks in the organisation's area, updates them on the way.
 */
export const ROLES = ["regional_admin", "grid_operator", "municipality_officer", "dispatcher", "responder"] as const;
export type Role = (typeof ROLES)[number];

export type RoleGrant =
  | { readonly role: "regional_admin" | "grid_operator"; readonly municipalityId: null }
  | { readonly role: "municipality_officer"; readonly municipalityId: string }
  | { readonly role: "dispatcher"; readonly municipalityId: null; readonly organisationId: string }
  | { readonly role: "responder"; readonly municipalityId: null; readonly teamId: string };

export type User = {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly organisation: string;
  readonly grants: readonly RoleGrant[];
};

export type Permission =
  | "municipality.create"
  | "municipality.view"
  | "municipality.setup" // area, substations
  | "register.upload"
  | "task.update"
  | "incident.coordinate"
  | "replay.control"
  | "signals.run" // poll the signal sources now (demo: the replay clock)
  | "organisation.create";

const grantAllows = (grant: RoleGrant, permission: Permission, municipalityId?: string): boolean => {
  switch (grant.role) {
    case "regional_admin":
      return true;
    case "grid_operator":
      return permission === "municipality.view" || permission === "register.upload";
    case "municipality_officer":
      return permission === "replay.control" || ((permission === "municipality.view" || permission === "task.update" || permission === "incident.coordinate") && municipalityId === grant.municipalityId);
    case "dispatcher":
    case "responder":
      // What responders may do depends on the task and their team: see taskAccess below.
      return false;
  }
};

/** Allowed if any of the user's grants allows it. */
export const can = (user: User, permission: Permission, municipalityId?: string): boolean =>
  user.grants.some((grant) => grantAllows(grant, permission, municipalityId));

const scopeOf = (g: RoleGrant) => ("organisationId" in g ? g.organisationId : "teamId" in g ? g.teamId : g.municipalityId);
export const sameGrant = (a: RoleGrant, b: RoleGrant) => a.role === b.role && scopeOf(a) === scopeOf(b);

export const officerGrant = (municipalityId: string): RoleGrant => ({ role: "municipality_officer", municipalityId });

/**
 * Creating a municipality invites its alert contact as an officer. In production they get an email
 * with a one-time link and sign in through NIA; in the demo they appear on the sign-in screen.
 */
export const officerFor = (municipality: Municipality, id: string): User => ({
  id,
  name: municipality.contact.name,
  email: municipality.contact.email,
  organisation: `Municipality of ${municipality.name}`,
  grants: [officerGrant(municipality.id)],
});

/**
 * The unsealing policy: a role is not enough, the decision also depends on the alert and the person.
 * Names and contact details are visible only
 *  - to an officer of the alert's municipality,
 *  - while the alert is active,
 *  - for people the alert lists.
 * Everyone else (regional admin, grid operator) sees counts and ranks without names.
 */
export const canViewPersonDetails = (user: User, ctx: { alert: Alert; personId: string }): boolean =>
  ctx.alert.status === "active" &&
  ctx.alert.people.some((p) => p.personId === ctx.personId) &&
  user.grants.some((g) => g.role === "municipality_officer" && g.municipalityId === ctx.alert.municipalityId);

// ---------- response organisations (Flow 4) ----------

export const canManageOrganisation = (user: User, organisationId: string) =>
  user.grants.some((g) => g.role === "regional_admin" || (g.role === "dispatcher" && g.organisationId === organisationId));

/** The teams a user is a member of. */
export const teamsOf = (user: User) => user.grants.flatMap((g) => (g.role === "responder" ? [g.teamId] : []));

export type TaskAccess = {
  acknowledge: boolean;
  accept: boolean;
  /** The task appears in the user's queue or on their alert. */
  see: boolean;
  /** Name, address and phone (only while it's theirs to handle). */
  details: boolean;
  /** Take it for one of the user's teams. */
  claim: boolean;
  /** Give it to any team (dispatchers and the regional admin). */
  assign: boolean;
  /** Update the status on the way: en route, on scene, done, can't reach. */
  progress: boolean;
};

const NONE: TaskAccess = { see: false, details: false, claim: false, assign: false, progress: false, acknowledge: false, accept: false };

/** Capability a team needs for the task: a cut-off person needs a boat. */
export const requiredCapability = (task: Task) => (task.escalation?.kind === "water_rescue" ? "boat" : null);

/**
 * The response policy, decided per task (role + task + team + area), in the same spirit as the
 * unsealing policy above:
 *  - officers see their municipality's tasks and who is on them (names come from the alert policy);
 *  - a dispatcher sees tasks in the organisation's area, assigns them, and sees the person once one of
 *    the organisation's teams has the task;
 *  - a responder sees open tasks in the area (no names) and the team's own tasks (with names), can take
 *    an open one if the team has what it needs (a boat for a cut-off person), and updates the team's tasks;
 *  - the regional admin sees and assigns everything, without names.
 */
export const taskAccess = (user: User, task: Task, dir: Directory): TaskAccess => {
  const open = task.state === "open";
  const done = task.state === "done";
  const team = teamById(dir, task.teamId);
  const need = requiredCapability(task);
  let access = NONE;
  const add = (a: Partial<TaskAccess>) => {
    access = {
      see: access.see || !!a.see, details: access.details || !!a.details, claim: access.claim || !!a.claim,
      assign: access.assign || !!a.assign, progress: access.progress || !!a.progress,
      acknowledge: access.acknowledge || !!a.acknowledge, accept: access.accept || !!a.accept,
    };
  };

  for (const g of user.grants) {
    switch (g.role) {
      case "regional_admin":
        add({ see: true, acknowledge: !done && !task.acknowledgement, assign: !done && !!task.acknowledgement });
        break;
      case "municipality_officer":
        if (g.municipalityId === task.municipalityId) add({ see: true });
        break;
      case "dispatcher": {
        const org = orgById(dir, g.organisationId);
        if (!org || !covers(org, task.municipalityId)) break;
        const ours = team?.organisationId === org.id;
        add({ see: true, acknowledge: !done && !task.acknowledgement && (!team || ours),
          assign: !done && task.acknowledgement?.organisationId === org.id,
          details: ours && !done, progress: ours && !done && (!!task.acceptance || task.state === "en_route" || task.state === "on_scene") });
        break;
      }
      case "responder": {
        const mine = teamById(dir, g.teamId);
        if (!mine) break;
        const org = orgById(dir, mine.organisationId);
        if (task.teamId === mine.id) {
          add({ see: true, details: !done, accept: !done && task.state === "assigned" && !task.acceptance,
            progress: !done && (!!task.acceptance || task.state === "en_route" || task.state === "on_scene") });
        } else if (open && org && covers(org, task.municipalityId)) {
          add({ see: true, claim: (!task.acknowledgement || task.acknowledgement.organisationId === org.id) && (need === null || mine.capabilities.includes(need)) });
        }
        break;
      }
      case "grid_operator":
        break;
    }
  }
  return access;
};

/**
 * The response picture of a municipality (flood map, substations, routes): coordinators who may view it,
 * and dispatchers and responders whose organisation covers it. It shows no names.
 */
export const canFollowResponse = (user: User, municipalityId: string, dir: Directory) =>
  can(user, "municipality.view", municipalityId) ||
  user.grants.some((g) => {
    const orgId = g.role === "dispatcher" ? g.organisationId : g.role === "responder" ? teamById(dir, g.teamId)?.organisationId : null;
    const org = orgId ? orgById(dir, orgId) : null;
    return !!org && covers(org, municipalityId);
  });

