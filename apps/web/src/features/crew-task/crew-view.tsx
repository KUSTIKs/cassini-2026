"use client";

import type { CrewSubstationsResponse, OpenTasksResponse, RouteHazardsResponse, TaskResponse } from "@firstreach/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { when } from "@/features/alert/labels";
import { routeTaskAction, recheckRoutesAction, setTaskProgressAction } from "./actions";
import { CrewMap } from "./crew-map";
import styles from "./crew.module.css";
import { routeIsCurrent } from "./route-current";

type Props = {
  now: string;
  selectedTaskId: string | undefined;
  municipalityId: string;
  initialTasks: OpenTasksResponse["tasks"];
  hazards: RouteHazardsResponse;
  substations: CrewSubstationsResponse["substations"];
  municipalities: Array<{ id: string; name: string }>;
};

const BRING_LABEL: Record<string, string> = { generator: "Generator", oxygen: "Spare oxygen", transport: "Transport", door_check: "Door check" };
const BASIS_LABEL: Record<NonNullable<TaskResponse["route"]>["basis"], string> = {
  observed: "Avoids satellite-observed water and the forecast zone (the satellite can't see everywhere)",
  forecast: "Avoids the forecast flood zone",
  none: "No flood area active",
};

/** Flow 4 crew screen (mobile first): task card, Route button, map; Flow 5 reroute banner. */
export function CrewView({ now, municipalityId, initialTasks, hazards, substations, municipalities, selectedTaskId }: Props) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [selectedId, setSelectedId] = useState<string | null>(initialTasks.find((t) => t.task.id === selectedTaskId)?.task.id ?? initialTasks[0]?.task.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [completionNote, setCompletionNote] = useState("");
  const attemptedHazards = useRef(new Set<string>());
  useEffect(() => setCompletionNote(""), [selectedId]);

  useEffect(() => {
    setTasks(initialTasks);
    setSelectedId((id) => initialTasks.some((t) => t.task.id === selectedTaskId) ? selectedTaskId! : initialTasks.some((t) => t.task.id === id) ? id : initialTasks[0]?.task.id ?? null);
  }, [initialTasks, selectedTaskId]);

  const selected = tasks.find((t) => t.task.id === selectedId) ?? null;
  const schematic = selected?.task.route?.provider === "fixture";
  const routeOutdated = !!selected?.task.route && !routeIsCurrent(selected.task.route, hazards);
  const route = !routeOutdated ? selected?.task.route ?? null : null;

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

  const progress = (state: "en_route" | "done") => {
    if (!selected) return;
    setError(null);
    startTransition(async () => {
      const res = await setTaskProgressAction(selected.task.id, state, state === "done" ? completionNote : undefined);
      if (!res.ok) return setError(res.error.message);
      if (res.data.state === "done") {
        setTasks((ts) => ts.filter((t) => t.task.id !== res.data.id));
        setSelectedId(tasks.find((t) => t.task.id !== res.data.id)?.task.id ?? null);
        setBanner("Task completed. The result is saved for the municipality.");
      } else setTasks((ts) => ts.map((t) => t.task.id === res.data.id ? { ...t, task: { ...t.task, state: "en_route" } } : t));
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

  // One automatic attempt for each hazard picture. Failures stay visible until an explicit retry;
  // polling and React Strict Mode must not cause repeated calls to the road provider.
  const hazardKey = JSON.stringify([municipalityId, hazards.basis, hazards.signals.map((s) => s.id).sort()]);
  useEffect(() => {
    if (pending || attemptedHazards.current.has(hazardKey) ||
      !tasks.some(({ task }) => task.route && !routeIsCurrent(task.route, hazards))) return;
    attemptedHazards.current.add(hazardKey);
    recheck();
  }, [hazardKey, hazards, tasks, pending, recheck]);

  return (
    <div className={styles.screen}>
      <header className={styles.top}>
        <div><h1>Crew tasks</h1><p>{tasks.length} open tasks · Flood information as of {when(now)}.</p></div>
        <div className={styles.controls}>
          {municipalities.length > 1 && <select aria-label="Task municipality" value={municipalityId} disabled={pending}
            onChange={(e) => router.push(`/crew?municipality=${encodeURIComponent(e.target.value)}`)}>
            {municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>}
          <Button onClick={recheck} pending={pending}>Recheck routes</Button>
        </div>
      </header>
      {banner && (
        <p className={styles.banner} role="status">
          {banner}
        </p>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}

      <div className={styles.workspace}>
        <div className={styles.mapWrap}>
          <CrewMap hazards={hazards} substations={substations} tasks={tasks} selectedId={selectedId} onSelect={setSelectedId} />
          <div className={styles.legend}>
            {hazards.signals.length === 0 && <div>No flood area active</div>}
            {hazards.signals.map((s) => (
              <div key={s.id}>
                <span className={`${styles.swatch} ${s.stage === "observed" ? styles.swObserved : styles.swForecast}`} />
                {s.label}
                {s.euSpace === "copernicus" ? " · Copernicus" : ""}
              </div>
            ))}
            {substations.length > 0 && (
              <div>
                <span className={`${styles.swatch} ${styles.swSubstation}`} />
                Substations: {substations.filter((s) => s.status !== "dry").length} of {substations.length} in the flood zone
              </div>
            )}

          </div>
        </div>

        <section className={styles.sheet} aria-label="Task">
          <nav className={styles.tabs} aria-label="Open tasks">
            {tasks.map(({ task, person }, index) => (
              <button
                key={task.id}
                type="button"
                aria-pressed={task.id === selectedId}
                className={`${styles.tab} ${task.id === selectedId ? styles.tabActive : ""}`}
                onClick={() => setSelectedId(task.id)}
              >
                {person?.fullName ?? `Task ${index + 1}`}
                {task.route?.rerouteReason && <span className={styles.dot} aria-label="route changed" />}
              </button>
            ))}
          </nav>

          {!selected && <p className={styles.note}>Select an open task.</p>}
          {selected && (
            <>
              <div className={styles.cardHead}>
                <h2>{selected.person?.fullName ?? "Crew task"}</h2>
                <Badge>{selected.task.state === "assigned" ? "Open" : selected.task.state.replace("_", " ")}</Badge>
              </div>
              {selected.person && <p className={styles.note}>
                {selected.person.address} · <a href={`tel:${selected.person.phone.replace(/\s/g, "")}`}>{selected.person.phone}</a>
              </p>}
              {selected.person && <p className={styles.note}><Link href={`/alerts/${selected.task.alertId}?person=${selected.task.personId}`}>Open call details</Link></p>}
              <div className={styles.chips}>
                {selected.task.bring.map((b) => (
                  <span key={b} className={styles.chip}>
                    {BRING_LABEL[b] ?? b}
                  </span>
                ))}
              </div>

              {schematic && <p className={styles.warn}>This saved route is schematic. Plan a road route to replace it.</p>}
              {routeOutdated && <p className={styles.warn}>Flood information changed. The previous route is hidden until it has been checked against the current flood areas.</p>}
              <Button variant="primary" className={styles.routeBtn} onClick={routeSelected} pending={pending}>
                {route ? "Update road route" : "Plan road route"}
              </Button>
              {selected.canUpdate && <section className={styles.progress} aria-label="Task progress">
                <h3>Task progress</h3>
                {selected.task.state === "assigned" && <Button onClick={() => progress("en_route")} disabled={pending}>Mark en route</Button>}
                <form onSubmit={(event) => { event.preventDefault(); progress("done"); }}>
                  <label>Completion note
                    <textarea required maxLength={500} rows={3} value={completionNote}
                      onChange={(event) => setCompletionNote(event.target.value)}
                      placeholder="What was delivered or arranged?" disabled={pending} />
                  </label>
                  <Button type="submit" pending={pending} disabled={!completionNote.trim()}>Complete task</Button>
                </form>
              </section>}

              {route && (
                <>
                  <div className={styles.summary}>
                    <div className={styles.metric}>
                      {(route.distanceM / 1000).toFixed(1)} km<small>drive</small>
                    </div>
                    <div className={styles.metric}>
                      {Math.max(1, Math.round(route.durationS / 60))} min<small>estimate</small>
                    </div>
                  </div>
                  <p className={styles.note}>{BASIS_LABEL[route.basis]}</p>
                  {route.destinationInHazard && (
                    <p className={styles.warn}>
                      The address is inside the hazard area. The drive ends at a dry road endpoint, about{" "}
                      {Math.round(route.walkRemainingM ?? 0)} m from the registered location. Final access needs a separate plan.
                    </p>
                  )}
                  {!route.destinationInHazard && route.walkRemainingM !== null && <p className={styles.note}>The drive ends on the nearest accessible road, about {Math.round(route.walkRemainingM)} m from the registered location.</p>}
                {route.rerouteReason && <p className={styles.warn}>Route changed: {route.rerouteReason}</p>}
                  <p className={styles.note}>
                    Calculated {when(route.computedAt)}. Start: Krnov fire station (fixed for the demo).
                    {route.provider === "valhalla" ? " Road route: Valhalla / OpenStreetMap." : ` Route: ${route.provider}.`}
                  </p>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
