"use client";

import type { QueueTask, TaskActionRequest, TeamDto } from "@firstreach/contracts";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { taskAction } from "./actions";
import styles from "./crew.module.css";

type Props = {
  view: QueueTask;
  /** Teams a dispatcher may hand the task to (already filtered to the ones that cover it). */
  teams: TeamDto[];
  organisations: Array<{ id: string; name: string }>;
  onChanged: (message: string) => void;
};

type Form = "finish" | "cannot_reach" | "note" | null;

/** Only the buttons this person may use on this task (the API decides; access comes with the task). */
export const TaskActions = ({ view, teams, organisations, onChanged }: Props) => {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(null);
  const [text, setText] = useState("");
  const [teamId, setTeamId] = useState("");
  const [organisationId, setOrganisationId] = useState(organisations[0]?.id ?? "");
  const [eta, setEta] = useState("");
  const { access, response } = view;
  const needsBoat = response.escalation?.kind === "water_rescue";
  const assignable = teams.filter((t) => t.organisationId === response.acknowledgement?.organisationId && (!needsBoat || t.capabilities.includes("boat")));

  const run = (body: TaskActionRequest, done: string) => {
    setError(null);
    start(async () => {
      const res = await taskAction(view.task.id, body);
      if (!res.ok) return setError(res.error.fields?.note ?? res.error.message);
      setForm(null);
      setText("");
      onChanged(done);
    });
  };

  const sharePosition = () => {
    if (!("geolocation" in navigator)) return setError("This device can't share its position.");
    navigator.geolocation.getCurrentPosition(
      (p) => run({ action: "position", location: { lng: p.coords.longitude, lat: p.coords.latitude } }, "Position shared with the municipality and dispatch."),
      () => setError("Position not available. Allow location access and try again."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  if (!access.claim && !access.assign && !access.progress && !access.acknowledge && !access.accept) return null;
  return (
    <section className={styles.actions} aria-label="Actions">
      {access.acknowledge && <div className={styles.inlineForm}>
        <p className={styles.note}>Dispatch has not acknowledged this request yet.</p>
        {organisations.length > 1 && <select aria-label="Acknowledge for organisation" value={organisationId} onChange={e => setOrganisationId(e.target.value)} disabled={pending}>
          {organisations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>}
        <Button pending={pending} disabled={!organisationId} onClick={() => run({ action: "acknowledge", organisationId }, "Request acknowledged. Assign a team next.")}>Acknowledge request</Button>
      </div>}
      {access.accept && <form className={styles.inlineForm} onSubmit={e => { e.preventDefault(); run({ action: "accept", ...(eta ? { etaMinutes: Number(eta) } : {}) }, "Assignment accepted by your team."); }}>
        <p className={styles.note}>You have been assigned this task. Accept it before reporting progress.</p>
        <label>ETA in minutes (optional)<input type="number" min={1} max={1440} step={1} value={eta} onChange={e => setEta(e.target.value)} disabled={pending} /></label>
        <Button type="submit" variant="primary" pending={pending}>Accept assignment</Button>
      </form>}
      {access.claim && response.state === "open" && (
        <Button variant="primary" pending={pending} onClick={() => run({ action: "claim" }, "Your team has the task. Others now see it's taken.")}>
          Take and accept task
        </Button>
      )}
      {access.assign && response.state !== "done" && (
        <div className={styles.assign}>
          <select aria-label="Team" value={teamId} onChange={(e) => setTeamId(e.target.value)} disabled={pending}>
            <option value="">{response.teamName ? `Reassign (now ${response.teamName})` : "Assign to a team…"}</option>
            {assignable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <Button pending={pending} disabled={!teamId} onClick={() => run({ action: "assign", teamId }, "Team assigned.")}>Assign</Button>
        </div>
      )}
      {access.progress && (
        <>
          <div className={styles.buttonRow}>
            {response.state === "assigned" && <Button variant="primary" pending={pending} onClick={() => run({ action: "start" }, "Marked on the way.")}>On the way</Button>}
            {response.state === "en_route" && <Button variant="primary" pending={pending} onClick={() => run({ action: "arrive" }, "Marked on scene.")}>On scene</Button>}
            <Button onClick={() => setForm(form === "finish" ? null : "finish")} disabled={pending}>Done…</Button>
            <Button onClick={() => setForm(form === "cannot_reach" ? null : "cannot_reach")} disabled={pending}>Can't reach…</Button>
          </div>
          <div className={styles.buttonRow}>
            <Button size="sm" variant="ghost" onClick={sharePosition} disabled={pending}>Share my position</Button>
            <Button size="sm" variant="ghost" onClick={() => setForm(form === "note" ? null : "note")} disabled={pending}>Add note</Button>
          </div>
          {form && (
            <form
              className={styles.inlineForm}
              onSubmit={(e) => {
                e.preventDefault();
                if (form === "finish") run({ action: "finish", note: text }, "Task done. The result is saved for the municipality.");
                else if (form === "cannot_reach") run({ action: "cannot_reach", note: text }, "Handed to water rescue.");
                else run({ action: "note", note: text }, "Note added.");
              }}
            >
              <label>
                {form === "finish" ? "What was delivered or arranged?" : form === "cannot_reach" ? "Why can't you reach them? (water, blocked road…)" : "Note for everyone on this task"}
                <textarea required maxLength={500} rows={2} value={text} onChange={(e) => setText(e.target.value)} disabled={pending} />
              </label>
              <Button type="submit" variant={form === "cannot_reach" ? "secondary" : "primary"} pending={pending} disabled={!text.trim()}>
                {form === "finish" ? "Finish task" : form === "cannot_reach" ? "Hand to water rescue" : "Add note"}
              </Button>
            </form>
          )}
        </>
      )}
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>
  );
};
