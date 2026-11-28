import type { AlertPerson } from "@firstreach/contracts";
import { BRING_LABEL, RESPONSE_LABEL, when } from "./labels";
import styles from "./ResponseStatus.module.css";

type Task = NonNullable<AlertPerson["task"]>;

/** What the response team is doing for this person, as the mayor reads it. `compact` for list rows. */
export const ResponseStatus = ({ task, compact = false }: { task: Task; compact?: boolean }) => {
  const label = task.escalation && task.state === "open" ? "Cut off: water rescue" : RESPONSE_LABEL[task.state];
  const tone = task.escalation && task.state === "open" ? "water" : task.state === "done" ? "done" : task.state === "open" ? "waiting" : "active";
  if (compact)
    return (
      <span className={styles.compact} data-tone={tone}>
        {label}{task.teamName && task.state !== "open" ? ` · ${task.teamName}` : ""}
      </span>
    );
  return (
    <div className={styles.block} data-tone={tone}>
      <strong>{label}</strong>
      <span>
        {task.teamName ?? "No team yet"} · {task.bring.map((b) => BRING_LABEL[b]).join(", ")}
      </span>
      {task.escalation && <span>{task.escalation.reason}</span>}
      {task.lastEvent?.text && <span className={styles.muted}>{task.lastEvent.text} · {when(task.lastEvent.at)}</span>}
      {task.state === "done" && task.completionNote && <span>{task.completionNote}</span>}
    </div>
  );
};
