import type { AlertPerson } from "@firstreach/contracts";
import Link from "next/link";
import { cx } from "@/lib/cx";
import { ContactIcon } from "./ContactIcon";
import { hours, sealedName, urgencyOf } from "./labels";
import { ResponseStatus } from "./ResponseStatus";
import styles from "./AlertList.module.css";

type Props = {
  people: AlertPerson[];
  selectedId: string | null;
  /** Link that opens a person; null when the viewer's role can't open anyone. */
  hrefFor: ((personId: string) => string) | null;
};

const Row = ({ person, selected, href }: { person: AlertPerson; selected: boolean; href: string | null }) => {
  // The dot marks the few who are close; once everyone is past the forecast ("now"), it would mark everyone.
  const urgent = person.hoursLeft > 0 && urgencyOf(person.hoursLeft) === "critical";
  const content = (
    <>
      <ContactIcon state={person.contact.state} />
      <span className={styles.rank}>{person.rank}</span>
      <span className={styles.who}>
        <span className={styles.name}>{person.details?.fullName ?? sealedName(person.rank)}</span>
        <span className={styles.reason}>{person.reason}</span>
      </span>
      <span className={styles.phone}>{person.details?.phone}</span>
      <span className={styles.response}>{person.task && <ResponseStatus task={person.task} compact />}</span>
      <span className={styles.left} title="Time until the device stops: outage + battery">
        {urgent && <span className={styles.urgent} aria-label="urgent" />}
        {person.hoursLeft > 0 ? hours(person.hoursLeft) : "now"}
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <Link href={href} scroll={false} className={cx(styles.row, styles.link, selected && styles.selected)} aria-current={selected ? "true" : undefined}>
          {content}
        </Link>
      ) : (
        <div className={styles.row}>{content}</div>
      )}
    </li>
  );
};

/** The ranked list, most urgent first, as quiet rows: an icon for the call status, words in neutral text. */
export const AlertList = ({ people, selectedId, hrefFor }: Props) =>
  people.length === 0 ? (
    <p className={styles.empty}>No one with this outcome.</p>
  ) : (
    <ol className={styles.list}>
      {people.map((p) => (
        <Row key={p.personId} person={p} selected={p.personId === selectedId} href={hrefFor ? hrefFor(p.personId) : null} />
      ))}
    </ol>
  );
