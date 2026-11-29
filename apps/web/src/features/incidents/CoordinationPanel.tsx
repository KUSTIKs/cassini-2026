"use client";
import type { IncidentWorkspaceResponse } from "@firstreach/contracts";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { coordinateIncident } from "./actions";
import styles from "./Workspace.module.css";

export function CoordinationPanel({ incident }: { incident: IncidentWorkspaceResponse }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState({ summary: incident.coordination.summary, version: incident.coordination.version, dirty: false });
  useEffect(() => {
    setDraft(old => old.dirty ? old : { summary: incident.coordination.summary, version: incident.coordination.version, dirty: false });
  }, [incident.coordination.summary, incident.coordination.version]);
  const update = (action: "coordinate" | "summary") => {
    setError(null);
    start(async () => {
      const result = await coordinateIncident(incident.id, action === "coordinate" ? { action, expectedVersion: incident.coordination.version } : { action, expectedVersion: draft.version, summary: draft.summary });
      if (!result.ok) { setError(result.error.message); return; }
      setDraft(old => ({ ...old, dirty: false }));
      router.refresh();
    });
  };
  return <section className={styles.panel} aria-label="Incident coordination">
    <h2>Coordination</h2>
    <p><strong>{incident.coordination.coordinatorName ?? "No coordinator yet"}</strong></p>
    <p className={styles.muted}>The coordinator keeps requests moving and makes sure every handover has an owner.</p>
    {incident.isCoordinator && <p className={styles.muted}>You are coordinating this response.</p>}
    {incident.canCoordinate && !incident.isCoordinator && <Button pending={pending} onClick={() => update("coordinate")}>{incident.coordination.coordinatorId ? "Take over coordination" : "Start coordinating"}</Button>}
    {incident.canCoordinate ? <form onSubmit={e => { e.preventDefault(); update("summary"); }}>
      <label>Operational summary<textarea rows={4} maxLength={1000} value={draft.summary} disabled={pending}
        placeholder="Current situation, priorities and blockers. Keep personal details in the restricted person cards."
        onChange={e => setDraft(old => ({ ...old, summary: e.target.value, dirty: true }))} /></label>
      <Button type="submit" pending={pending} disabled={!draft.dirty}>Save summary</Button>
      {draft.dirty && draft.version !== incident.coordination.version && <p role="status">Coordination changed while you were editing. Reload the latest summary before saving.</p>}
      {draft.dirty && <Button variant="ghost" disabled={pending} onClick={() => setDraft({ summary: incident.coordination.summary, version: incident.coordination.version, dirty: false })}>Reload summary</Button>}
    </form> : <p>{incident.coordination.summary || "No operational summary yet."}</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </section>;
}
