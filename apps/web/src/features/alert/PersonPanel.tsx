import type { AlertPersonDetail } from "@firstreach/contracts";
import Link from "next/link";
import { BRING_LABEL, DEVICE_LABEL, hours, MOBILITY_LABEL, STATE_LABEL, urgencyOf, when } from "./labels";
import { OutcomeButtons } from "./OutcomeButtons";
import styles from "./PersonPanel.module.css";
import { ResponseStatus } from "./ResponseStatus";

type Props = {
  alertId: string;
  person: AlertPersonDetail;
  municipalityName: string;
  closeHref: string;
  nextHref: string;
  /** e.g. "4 of 23 left to call" */
  progress: string;
};

/** One person on the call queue: what to say, how it went, and what the response team is doing. */
export const PersonPanel = ({ alertId, person, municipalityName, closeHref, nextHref, progress }: Props) => {
  const d = person.details;
  const urgency = urgencyOf(person.hoursLeft);
  const facts: Array<[string, React.ReactNode]> = [
    ["Device", DEVICE_LABEL[person.device]],
    ["Battery", `${hours(person.backupHours)} backup`],
    ["Living", person.livesAlone ? "Alone" : "With someone"],
    ["Mobility", MOBILITY_LABEL[person.mobility]],
    ["Floor", person.floor === 0 ? "Ground floor" : `Floor ${person.floor}`],
    ["Home", person.homeInZone ? "Inside the flood zone" : "Outside the flood zone"],
    ["Carer", d.carerName
      ? <>{d.carerName}{d.carerPhone && <>, <a href={`tel:${d.carerPhone.replace(/\s/g, "")}`}>{d.carerPhone}</a></>}</>
      : <span className={styles.muted}>None listed</span>],
  ];

  return (
    <aside className={styles.panel} aria-labelledby="person-name">
      <header className={styles.head}>
        <p className={styles.rank}>#{person.rank} · {progress}</p>
        <Link href={closeHref} scroll={false} className={styles.close} aria-label="Back to the list">✕</Link>
      </header>
      <h2 id="person-name" className={styles.name}>{d.fullName}</h2>

      {/* The one thing that decides the order of calls: how long until the device stops. */}
      <div className={styles.timeLeft} data-urgency={urgency} role="status">
        <span className={styles.timeValue}>{person.hoursLeft > 0 ? `${hours(person.hoursLeft)} left` : "Battery may be out now"}</span>
        <span className={styles.timeHow}>
          {person.hoursUntilOutage > 0
            ? `Power expected to go in ${hours(person.hoursUntilOutage)}, then ${hours(person.backupHours)} of battery`
            : `Power may already be out; the battery lasts ${hours(person.backupHours)} in total`}
        </span>
      </div>

      <a className={styles.phone} href={`tel:${d.phone.replace(/\s/g, "")}`}>{d.phone}</a>
      <p className={styles.line}>{d.address}</p>

      <dl className={styles.facts}>
        {facts.map(([label, value]) => (
          <div key={label} className={styles.fact}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className={styles.prompt}>
        &ldquo;{municipalityName} flood commission: {person.hoursUntilOutage > 0 ? `the power may go out in about ${hours(person.hoursUntilOutage)}` : "the power may go out at any moment, or is already out"}. Is your device charged, is someone with you, do you need anything?&rdquo;
      </p>

      {person.task ? (
        <>
          <ResponseStatus task={person.task} />
          {person.timeline.length > 1 && (
            <ol className={styles.timeline} aria-label="Response timeline">
              {[...person.timeline].reverse().filter((e) => e.kind !== "position").map((e) => (
                <li key={e.id}><span>{e.text}</span><span className={styles.muted}>{when(e.at)}{e.teamName ? ` · ${e.teamName}` : ""}</span></li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <p className={styles.current}>Now: {STATE_LABEL[person.contact.state]}</p>
      )}

      {/* Keyed by person: moving to the next person starts a clean form (no carried-over choice, items or note). */}
      <OutcomeButtons key={person.personId} alertId={alertId} personId={person.personId} nextHref={nextHref} doneHref={closeHref} attempts={person.contact.attempts} />

      {person.history.length > 0 && (
        <details className={styles.history}>
          <summary>Earlier calls ({person.history.length})</summary>
          <ol>
            {person.history.map((h, i) => (
              <li key={`${h.at}:${i}`}>
                {STATE_LABEL[h.state]}{h.bring.length > 0 && `: ${h.bring.map((b) => BRING_LABEL[b]).join(", ")}`}
                <span className={styles.muted}> · {when(h.at)}{h.byMe ? " · you" : ""}</span>
                {h.note && <span className={styles.note}> “{h.note}”</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      <p className={styles.logged}>Opening this person was logged.</p>
    </aside>
  );
};
