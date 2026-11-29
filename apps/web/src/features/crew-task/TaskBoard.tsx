import type { QueueTask, ResponseState } from "@firstreach/contracts";
import Link from "next/link";
import { when } from "@/features/alert/labels";
import { needsLabel, openFor, RESPONSE_STATE_LABEL, taskContext, taskLabel } from "./response-labels";
import styles from "./TaskBoard.module.css";

const COLUMNS: ResponseState[] = ["open", "assigned", "en_route", "on_scene"];

/** Linear-style board: one column per state. A card opens the task in the list, where the actions are. */
export const TaskBoard = ({ tasks, now, hrefFor }: { tasks: QueueTask[]; now: string; hrefFor: (taskId: string) => string }) => (
  <div className={styles.board}>
    {COLUMNS.map((state) => {
      const cards = tasks.filter((t) => t.response.state === state);
      return (
        <section key={state} className={styles.column} aria-label={RESPONSE_STATE_LABEL[state]}>
          <h2 className={styles.head}>{RESPONSE_STATE_LABEL[state]} <span>{cards.length}</span></h2>
          {cards.length === 0 && <p className={styles.empty}>Nothing here</p>}
          {cards.map((t) => (
            <Link key={t.task.id} href={hrefFor(t.task.id)} className={styles.card} data-cutoff={(!!t.response.escalation && state === "open") || undefined}>
              <span className={styles.title}>{taskLabel(t)}{t.person && <span className={styles.muted}> · {needsLabel(t)}</span>}</span>
              <span className={styles.muted}>{taskContext(t)}</span>
              {state === "open" && <span className={styles.muted}>{t.response.acknowledgement ? "Dispatch acknowledged" : "Needs acknowledgement"}</span>}
              {state === "assigned" && <span className={styles.muted}>{t.response.acceptance ? "Team accepted" : "Awaiting team acceptance"}</span>}
              {t.response.escalation && (
                <span className={styles.cutoff}>{state === "open" ? "Cut off: needs a boat team" : "Cut off: by boat"}</span>
              )}
              <span className={styles.foot}>
                {t.response.teamName ?? (state === "open" ? `Open ${openFor(t.response.createdAt, now)}` : "Team not recorded")}
                {t.response.lastEvent && state !== "open" && <> · {when(t.response.lastEvent.at)}</>}
              </span>
            </Link>
          ))}
        </section>
      );
    })}
  </div>
);
