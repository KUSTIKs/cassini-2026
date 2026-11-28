import type { AlertDetail } from "@firstreach/contracts";
import { LockIcon } from "@/components/ui/icons";
import { hours, when } from "./labels";
import styles from "./AlertHeader.module.css";

/** What triggered the alert and from which EU space source. Quiet text; the list below carries the work. */
export const AlertHeader = ({ alert }: { alert: AlertDetail }) => {
  const soonest = Math.min(...alert.substations.map((s) => s.hoursUntilOutage));
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>Flood warning: {alert.municipalityName}</h1>
      <p className={styles.meta}>
        {alert.status === "active" ? "Active" : "Closed"} · {alert.people.length} people · {alert.substations.length} substations in the zone ·{" "}
        {Number.isFinite(soonest) && (soonest > 0 ? `power expected to go in ~${hours(soonest)}` : "forecast arrival passed, outage not confirmed")} · as of {when(alert.updatedAt)}
      </p>
      <ul className={styles.signals} aria-label="Sources">
        {alert.signals.map((s) => (
          <li key={s.id}>
            <span className={styles.marker} data-stage={s.stage} aria-hidden />
            <span className={styles.stage}>{s.stage === "forecast" ? "Forecast" : "Observed"}</span>
            <span>{s.label}</span>
            <span className={styles.muted}>
              {s.stage === "forecast" ? `issued ${when(s.issuedAt)}` : `seen ${when(s.issuedAt)}`}
              {s.expectedAt && ` · water expected ${when(s.expectedAt)}`}
              {s.euSpace && ` · ${s.euSpace === "copernicus" ? "Copernicus" : "Galileo"}`}
            </span>
          </li>
        ))}
      </ul>
      {alert.sealed && (
        <p className={styles.sealed}><LockIcon width={12} height={12} /> Names and phone numbers are visible only to {alert.municipalityName}&apos;s officers.</p>
      )}
    </header>
  );
};
