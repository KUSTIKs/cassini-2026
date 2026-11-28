import type { AlertCounters as Counters, ContactState } from "@firstreach/contracts";
import Link from "next/link";
import { cx } from "@/lib/cx";
import { STATE_LABEL } from "./labels";
import styles from "./AlertCounters.module.css";

const ORDER: Array<ContactState | "all"> = ["all", "not_contacted", "needs_help", "not_reached", "reached_ok", "away"];

/** Counts as a tab bar that filters the list (?filter=). */
export const AlertCounters = ({ counters, filter, hrefFor }: { counters: Counters; filter: ContactState | "all"; hrefFor: (f: ContactState | "all") => string }) => (
  <nav className={styles.tabs} aria-label="Filter by call outcome">
    {ORDER.map((key) => (
      <Link key={key} href={hrefFor(key)} scroll={false} className={cx(styles.tab, filter === key && styles.active)} aria-current={filter === key ? "true" : undefined}>
        {key === "all" ? "All" : STATE_LABEL[key]}
        <span className={styles.count}>{key === "all" ? counters.total : counters[key]}</span>
      </Link>
    ))}
  </nav>
);
