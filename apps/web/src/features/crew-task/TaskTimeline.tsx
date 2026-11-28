"use client";

import type { TaskTimelineResponse } from "@firstreach/contracts";
import { useEffect, useState } from "react";
import { when } from "@/features/alert/labels";
import { loadTimeline } from "./actions";
import styles from "./crew.module.css";

/** What happened on the task, newest first. Reloads when `version` changes (after an action, or a poll). */
export const TaskTimeline = ({ taskId, version }: { taskId: string; version: string }) => {
  const [events, setEvents] = useState<TaskTimelineResponse["events"] | null>(null);
  useEffect(() => {
    let live = true;
    loadTimeline(taskId).then((res) => { if (live) setEvents(res.ok ? res.data.events : []); });
    return () => { live = false; };
  }, [taskId, version]);

  if (events && events.length === 0) return null;
  return (
    <section aria-label="Timeline">
      <h3 className={styles.groupTitle}>Timeline</h3>
      {!events && <p className={styles.note}>Loading…</p>}
      <ol className={styles.timeline}>
        {[...(events ?? [])].reverse().map((e) => (
          <li key={e.id} data-kind={e.kind}>
            <span>{e.kind === "position" ? "Position shared" : e.text}</span>
            <span className={styles.note}>{when(e.at)}{e.actorName ? ` · ${e.actorName}` : e.kind === "escalated" && !e.actorName ? " · automatic" : ""}{e.teamName ? ` · ${e.teamName}` : ""}</span>
          </li>
        ))}
      </ol>
    </section>
  );
};
