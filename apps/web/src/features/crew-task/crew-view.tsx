"use client";

import type { CrewSubstationsResponse, OpenTasksResponse, RouteHazardsResponse, TaskResponse, TeamDto } from "@firstreach/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { when } from "@/features/alert/labels";
import { recheckRoutesAction, routeTaskAction } from "./actions";
import { CrewMap } from "./crew-map";
import styles from "./crew.module.css";
import { BRING_LABEL, RESPONSE_STATE_LABEL, taskContext, taskLabel } from "./response-labels";
import { routeIsCurrent } from "./route-current";
import { TaskActions } from "./TaskActions";
import { TaskQueue } from "./TaskQueue";
import { TaskTimeline } from "./TaskTimeline";

type Props = {
  now: string;
  selectedTaskId: string | undefined;
  municipalityId: string;
  initialTasks: OpenTasksResponse["tasks"];
  hazards: RouteHazardsResponse;
  substations: CrewSubstationsResponse["substations"];
  municipalities: Array<{ id: string; name: string }>;
  /** Teams that cover this municipality: who a dispatcher can assign. */
  teams: TeamDto[];
  organisations: Array<{ id: string; name: string }>;
  /** Base name per team id, to say where routes start. */
  baseNames: Record<string, string>;
  /** "Your team: …" for responders; null for coordinators. */
  heading: string | null;
  /** One line saying what this person does here. */
  guide: string;
};

const BASIS_LABEL: Record<NonNullable<TaskResponse["route"]>["basis"], string> = {
  observed: "Avoids satellite-observed water and the forecast zone (the satellite can't see everywhere)",
  forecast: "Avoids the forecast flood zone",
  none: "No flood area active",
};

/** Flow 4 response console: grouped queue, the selected task with what this person may do, its timeline, the map. */
export const CrewView = ({ now, municipalityId, initialTasks, hazards, substations, municipalities, selectedTaskId, teams, organisations, baseNames, heading, guide }: Props) => {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialTasks.find((t) => t.task.id === selectedTaskId)?.task.id ?? initialTasks.find((t) => t.access.progress || t.access.accept)?.task.id ?? initialTasks[0]?.task.id ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const attemptedHazards = useRef(new Set<string>());

  useEffect(() => {
    setTasks(initialTasks);
    setSelectedId((id) => (initialTasks.some((t) => t.task.id === id) ? id : initialTasks[0]?.task.id ?? null));
  }, [initialTasks]);

  const selected = tasks.find((t) => t.task.id === selectedId) ?? null;
  const routeOutdated = !!selected?.task.route && !routeIsCurrent(selected.task.route, hazards);
  const route = !routeOutdated ? selected?.task.route ?? null : null;
  const startName = selected?.task.crewId ? baseNames[selected.task.crewId] ?? "the team's base" : "Krnov fire station, west";

  const routeSelected = () => {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      const res = await routeTaskAction(selected.task.id);
      if (!res.ok) return setError(res.error.message);
      setTasks((ts) => ts.map((t) => (t.task.id === res.data.id ? { ...t, task: res.data } : t)));
      router.refresh();
    });
  };

  const recheck = useCallback(() => {
    setError(null);
    setBanner("Flood information updated. Checking saved road routes…");
    startTransition(async () => {
      const res = await recheckRoutesAction(municipalityId);
      if (!res.ok) {
        setBanner(null);
        return setError(`Routes could not be checked: ${res.error.message}. Use Recheck routes to retry.`);
      }
      setBanner(`${res.data.basis === "observed" ? "Satellite water added to the forecast flood zone. " : ""}${res.data.rerouted.length} route${res.data.rerouted.length === 1 ? "" : "s"} updated, ${res.data.unchanged.length} unchanged${res.data.failed.length ? `, ${res.data.failed.length} could not be updated` : ""}.`);
      if (res.data.failed.length) setError(`Some road routes could not be updated: ${res.data.failed.map((f) => f.error).join("; ")}. Outdated routes are hidden. Use Recheck routes to retry.`);
      router.refresh();
    });
  }, [municipalityId, router]);

  // One automatic attempt for each hazard picture; failures stay visible until an explicit retry.
  const hazardKey = JSON.stringify([municipalityId, hazards.basis, hazards.signals.map((s) => s.id).sort()]);
  useEffect(() => {
    if (pending || attemptedHazards.current.has(hazardKey) || !tasks.some(({ task }) => task.route && !routeIsCurrent(task.route, hazards))) return;
    attemptedHazards.current.add(hazardKey);
    recheck();
  }, [hazardKey, hazards, tasks, pending, recheck]);

  const changed = (message: string) => {
    setBanner(message);
    router.refresh();
  };

  return (
    <div className={styles.screen}>
      <header className={styles.top}>
        <div>
          <h1>{heading ?? "Response tasks"}</h1>
          <p>
            {heading ? `${tasks.filter((t) => t.access.progress || t.access.accept).length} with your team · ` : ""}
            {tasks.filter((t) => t.response.state === "open").length} open · Flood information as of {when(now)}.
          </p>
          <p className={styles.guide}>{guide}</p>
        </div>
        <div className={styles.controls}>
          {municipalities.length > 1 && (
            <select aria-label="Municipality" value={municipalityId} disabled={pending} onChange={(e) => router.push(`/crew?municipality=${encodeURIComponent(e.target.value)}`)}>
              {municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          <Button onClick={recheck} pending={pending}>Recheck routes</Button>
        </div>
      </header>
      {banner && <p className={styles.banner} role="status">{banner}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}

      <div className={styles.workspace}>
        <div className={styles.mapWrap}>
          <CrewMap hazards={hazards} substations={substations} tasks={tasks} selectedId={selectedId} onSelect={setSelectedId} />
          <div className={styles.legend}>
            {hazards.signals.length === 0 && <div>No flood area active</div>}
            {hazards.signals.map((s) => (
              <div key={s.id}>
                <span className={`${styles.swatch} ${s.stage === "observed" ? styles.swObserved : styles.swForecast}`} />
                {s.label}{s.euSpace === "copernicus" ? " · Copernicus" : ""}
              </div>
            ))}
            {substations.length > 0 && (
              <div><span className={`${styles.swatch} ${styles.swSubstation}`} />Substations: {substations.filter((s) => s.status !== "dry").length} of {substations.length} in the flood zone</div>
            )}
          </div>
        </div>

        <div className={styles.listPane}>
          <TaskQueue tasks={tasks} selectedId={selectedId} onSelect={setSelectedId} now={now} />
        </div>
        <section className={styles.sheet} aria-label="Task">
          {!selected && <p className={styles.note}>Select a task.</p>}
          {selected && (
            <>
              <div className={styles.cardHead}>
                <h2>{taskLabel(selected)}</h2>
                <Badge tone={selected.response.state === "done" ? "success" : "neutral"}>{RESPONSE_STATE_LABEL[selected.response.state]}</Badge>
              </div>
              {taskContext(selected) && <p className={styles.rowContext}>{taskContext(selected)}</p>}
              <p className={styles.note}>
                {selected.response.teamName ? `With ${selected.response.teamName}` : selected.response.state === "open" ? "No team yet" : "Team not recorded"}
                {selected.response.lastEvent?.text ? ` · ${selected.response.lastEvent.text}` : ""}
              </p>
              {selected.response.escalation && (
                <p className={styles.escalation}>
                  Cut off: {selected.response.escalation.reason}. {selected.response.state === "open" ? "Needs a team with a boat." : "Handled by boat."}
                </p>
              )}
              {selected.person ? (
                <p className={styles.note}>
                  {selected.person.address} · <a href={`tel:${selected.person.phone.replace(/\s/g, "")}`}>{selected.person.phone}</a> ·{" "}
                  <Link href={`/alerts/${selected.task.alertId}?person=${selected.task.personId}`}>Call details</Link>
                </p>
              ) : heading ? (
                <p className={styles.note}>Name and phone appear once your team has the task.</p>
              ) : (
                <p className={styles.note}>
                  <Link href={`/alerts/${selected.task.alertId}?person=${selected.task.personId}`}>Open on the alert list</Link> to see who this is.
                </p>
              )}
              <div className={styles.chips}>
                {selected.task.bring.map((b) => <span key={b} className={styles.chip}>{BRING_LABEL[b] ?? b}</span>)}
              </div>

              <p className={styles.note}>{selected.response.acknowledgement ? `Dispatch acknowledged ${when(selected.response.acknowledgement.at)}` : "Awaiting dispatch acknowledgement"}
                {selected.response.state === "assigned" && !selected.response.acceptance && " · Awaiting team acceptance"}
                {selected.response.acceptance && ` · Team accepted ${when(selected.response.acceptance.at)}`}
                {selected.response.acceptance?.expectedArrivalAt && ` · ETA ${when(selected.response.acceptance.expectedArrivalAt)}`}
              </p>
              <TaskActions key={`actions:${selected.task.id}`} view={selected} teams={teams} organisations={organisations} onChanged={changed} />

              {selected.access.progress || selected.access.claim || selected.access.assign ? (
                <>
                  {routeOutdated && <p className={styles.warn}>Flood information changed. The previous route is hidden until it has been checked against the current flood areas.</p>}
                  <Button className={styles.routeBtn} onClick={routeSelected} pending={pending}>{route ? "Update road route" : "Plan road route"}</Button>
                </>
              ) : null}
              {route && (
                <>
                  <div className={styles.summary}>
                    <div className={styles.metric}>{(route.distanceM / 1000).toFixed(1)} km<small>drive</small></div>
                    <div className={styles.metric}>{Math.max(1, Math.round(route.durationS / 60))} min<small>estimate</small></div>
                  </div>
                  <p className={styles.note}>{BASIS_LABEL[route.basis]}</p>
                  {route.destinationInHazard && (
                    <p className={styles.warn}>The home is inside the flood area. The drive ends about {Math.round(route.walkRemainingM ?? 0)} m short, on dry road.</p>
                  )}
                  {route.rerouteReason && <p className={styles.warn}>Route changed: {route.rerouteReason}</p>}
                  <p className={styles.note}>
                    Calculated {when(route.computedAt)}. Start: {startName}.
                    {route.provider === "valhalla" ? " Road route: Valhalla / OpenStreetMap." : ` Route: ${route.provider}.`}
                  </p>
                </>
              )}
              <TaskTimeline key={`timeline:${selected.task.id}`} taskId={selected.task.id} version={`${selected.response.state}:${selected.response.lastEvent?.at ?? ""}`} />
            </>
          )}
        </section>
      </div>
    </div>
  );
};
