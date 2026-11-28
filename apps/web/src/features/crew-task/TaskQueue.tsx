"use client";

import type { QueueTask } from "@firstreach/contracts";
import { cx } from "@/lib/cx";
import { groupQueue, RESPONSE_STATE_LABEL, taskLabel } from "./response-labels";
import styles from "./crew.module.css";

type Props = { tasks: QueueTask[]; selectedId: string | null; onSelect: (id: string) => void };

/** The queue, grouped the way a team works it. Other teams' tasks show who has them, so nobody goes twice. */
export const TaskQueue = ({ tasks, selectedId, onSelect }: Props) => (
  <nav className={styles.queue} aria-label="Tasks">
    {groupQueue(tasks).map((group) => (
      <section key={group.id} aria-label={group.title}>
        <h3 className={cx(styles.groupTitle, group.id === "water" && styles.groupWater)}>{group.title} · {group.tasks.length}</h3>
        <ul className={styles.rows}>
          {group.tasks.map((t) => (
            <li key={t.task.id}>
              <button type="button" className={cx(styles.row, t.task.id === selectedId && styles.rowActive)} aria-pressed={t.task.id === selectedId} onClick={() => onSelect(t.task.id)}>
                <span className={styles.rowTitle}>{taskLabel(t)}</span>
                <span className={styles.rowMeta}>
                  <span className={styles.state} data-state={t.response.state}>{RESPONSE_STATE_LABEL[t.response.state]}</span>
                  {t.response.teamName && <span>{t.response.teamName}</span>}
                  {t.task.route?.rerouteReason && <span className={styles.dot} aria-label="route changed" />}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </nav>
);
