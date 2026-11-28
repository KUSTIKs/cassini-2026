import type { IncidentSummary } from "@firstreach/contracts";
import Link from "next/link";
import { AlertIcon, ChevronRightIcon } from "@/components/ui/icons";
import { hours, urgencyOf, when } from "@/features/alert/labels";
import styles from "./IncidentList.module.css";

export const IncidentList = ({ items }: { items: IncidentSummary[] }) => (
  <>
    <dl className={styles.totals} aria-label="Incident totals">
      <div><dt>Active incidents</dt><dd>{items.length}</dd></div>
      <div><dt>People affected</dt><dd>{items.reduce((n, i) => n + i.people, 0)}</dd></div>
      <div><dt>Not contacted</dt><dd>{items.reduce((n, i) => n + i.notContacted, 0)}</dd></div>
      <div><dt>Open tasks</dt><dd>{items.reduce((n, i) => n + i.openTasks, 0)}</dd></div>
    </dl>
    <ul className={styles.list} aria-label="Active flood incidents">
      {items.map((i) => (
        <li key={i.id}>
          <Link href={`/incidents/${i.id}`} className={styles.row}>
            <div className={styles.title}>
              <AlertIcon /><h2>{i.municipalityName}</h2><span className={styles.active}>Active flood warning</span>
            </div>
            <p className={styles.muted}>{i.region} · Opened {when(i.openedAt)}</p>
            <div className={styles.facts}>
              <span><strong>{i.people}</strong> people affected</span>
              <span><strong>{i.substations}</strong> substations</span>
              <span className={styles.time} data-urgency={i.shortestHoursLeft === null ? "later" : urgencyOf(i.shortestHoursLeft)}>
                {i.shortestHoursLeft === null ? "No people remaining at home" : `${hours(i.shortestHoursLeft)} shortest modeled time left`}
              </span>
            </div>
            <div className={styles.progress}>
              <span>{i.notContacted} not contacted</span>
              <span>{i.needsHelp} need help</span>
              <span>{i.notReached} not reached</span>
              <span>{i.openTasks} open tasks</span>
            </div>
            <div className={styles.footer}><span>Updated {when(i.updatedAt)}</span><span className={styles.open}>Open incident <ChevronRightIcon /></span></div>
          </Link>
        </li>
      ))}
    </ul>
  </>
);
