import type { User } from "../../domain/access.js";
import type { LonLat } from "../../domain/geo.js";
import { combinedArea, selectRouteHazards } from "../../domain/route-hazards.js";
import { isOpen, PersonLocationMissingError, TaskClosedError, TaskNotFoundError, type Task } from "../../domain/routing-task.js";
import { authorize } from "../authorize.js";
import type { PlanTaskRoute, PlanTaskRouteInput } from "../ports/in/plan-task-route.js";
import type { SignalRepository } from "../ports/out/signal-repository.js";
import type { PersonLocationRepository } from "../ports/out/person-location-repository.js";
import type { RoutingGateway } from "../ports/out/routing-gateway.js";
import type { TaskRepository } from "../ports/out/routing-task-repository.js";
import { baseOf, teamById } from "../../domain/response.js";
import { escalateToWaterRescue } from "../../domain/task.js";
import type { DirectoryRepository } from "../ports/out/directory-repository.js";
import type { IdGenerator } from "../ports/out/runtime.js";
import type { TaskRepository as ResponseTaskRepository } from "../ports/out/task-repository.js";

/** Optional: lets routing start from the team's base and hand a cut-off person to water rescue. */
export type RouteResponseDeps = { tasks: ResponseTaskRepository; directory: DirectoryRepository; newId: IdGenerator };

/**
 * Flow 4: route a crew to a task's person around the best-known flood area
 * (observed water if any, else the forecast zone), and store the route on the task.
 */
export class PlanTaskRouteUseCase implements PlanTaskRoute {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly people: PersonLocationRepository,
    private readonly signals: SignalRepository,
    private readonly routing: RoutingGateway,
    /** Used when the caller has no phone position and the team has no base (replay: the fixed Krnov crew start). */
    private readonly defaultStart: LonLat,
    private readonly response?: RouteResponseDeps,
  ) {}

  async execute(actor: User, { taskId, now, from, reason }: PlanTaskRouteInput): Promise<Task> {
    const task = await this.tasks.findById(taskId);
    if (!task) throw new TaskNotFoundError(taskId);
    authorize(actor, "municipality.view", task.municipalityId);
    if (!isOpen(task)) throw new TaskClosedError(taskId);

    const to = await this.people.findLocation(task.personId);
    if (!to) throw new PersonLocationMissingError(task.personId);

    const selection = selectRouteHazards(await this.signals.list(), now);
    const dir = this.response ? await this.response.directory.load() : null;
    const team = dir ? teamById(dir, task.crewId) : null;
    const base = dir && team ? baseOf(dir, team) : null;
    const start: LonLat = from ?? (base && base.status !== "flooded" && base.status !== "closed" ? [base.location.lng, base.location.lat] : this.defaultStart);
    const result = await this.routing.route({ from: start, to, avoid: combinedArea(selection) });

    const routed: Task = {
      ...task,
      route: {
        ...result,
        basis: selection.basis,
        avoidedSignalIds: selection.signals.map((s) => s.id),
        from: start,
        to,
        computedAt: now,
        version: (task.route?.version ?? 0) + 1,
        rerouteReason: reason ?? null,
      },
    };
    await this.tasks.save(routed);

    // The drive ends in the water: unless the team has a boat, the person is cut off and goes to water rescue.
    if (this.response && routed.route?.destinationInHazard && !team?.capabilities.includes("boat")) {
      const current = await this.response.tasks.get(task.id);
      if (current && !current.escalation && current.state !== "done") {
        const metres = routed.route.walkRemainingM;
        const reason = metres === null ? "The home is inside the flooded area" : `The road ends ${Math.round(metres)} m short, in the water`;
        const next = escalateToWaterRescue(current, { now, reason, walkRemainingM: metres });
        await this.response.tasks.replace(current, next, [{
          id: this.response.newId(), taskId: task.id, alertId: task.alertId, at: now, actorId: null, teamId: current.teamId,
          kind: "escalated", state: next.state, location: null, text: `Cut off: ${reason}. Handed to water rescue.`,
        }]);
      }
    }
    return routed;
  }
}
