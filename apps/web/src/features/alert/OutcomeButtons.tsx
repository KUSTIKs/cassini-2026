"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { ContactIcon } from "./ContactIcon";
import { recordOutcome } from "./actions";
import { BRING_LABEL } from "./labels";
import styles from "./OutcomeButtons.module.css";

type Outcome = "reached_ok" | "needs_help" | "not_reached" | "away";
const OUTCOMES: Array<{ id: Outcome; key: string; label: string; hint: string }> = [
  { id: "reached_ok", key: "1", label: "Reached, OK", hint: "Has backup, staying" },
  { id: "needs_help", key: "2", label: "Needs help", hint: "Choose what to bring" },
  { id: "not_reached", key: "3", label: "No answer", hint: "Try again later" },
  { id: "away", key: "4", label: "Away", hint: "Staying elsewhere" },
];
const BRINGABLE = ["generator", "oxygen", "transport"] as const;

type Props = { alertId: string; personId: string; nextHref: string; doneHref: string; attempts: number };

/**
 * One tap per call outcome, then straight on to the next person. Keys: 1–4 outcomes, N skip, Esc close.
 * "Needs help" asks what to bring first, because that is what the team will load.
 */
export const OutcomeButtons = ({ alertId, personId, nextHref, doneHref, attempts }: Props) => {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [helping, setHelping] = useState(false);
  const [bring, setBring] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useCallback((state: Outcome) => {
    if (state === "needs_help" && bring.length === 0) return setHelping(true);
    setError(null);
    start(async () => {
      const res = await recordOutcome(alertId, personId, { state, bring, note });
      if (!res.ok) return setError(res.error.fields?.bring ?? res.error.message);
      router.push(nextHref, { scroll: false });
    });
  }, [alertId, personId, bring, note, nextHref, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (pending || e.metaKey || e.ctrlKey || e.altKey || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const outcome = OUTCOMES.find((o) => o.key === e.key);
      if (outcome) { e.preventDefault(); save(outcome.id); }
      else if (e.key === "n" || e.key === "N") router.push(nextHref, { scroll: false });
      else if (e.key === "Escape") router.push(doneHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, pending, nextHref, doneHref, router]);

  return (
    <section className={styles.outcomes} aria-label="Call outcome">
      <div className={styles.grid}>
        {OUTCOMES.map((o) => (
          <button key={o.id} type="button" className={styles.outcome} data-outcome={o.id} disabled={pending}
            aria-pressed={o.id === "needs_help" ? helping : undefined} onClick={() => (o.id === "needs_help" ? setHelping(true) : save(o.id))}>
            <ContactIcon state={o.id} />
            <span className={styles.label}>{o.label}</span>
            <kbd>{o.key}</kbd>
            <span className={styles.hint}>{o.id === "not_reached" && attempts > 0 ? `${attempts} unanswered so far` : o.hint}</span>
          </button>
        ))}
      </div>
      {helping && (
        <div className={styles.help}>
          <span className={styles.helpTitle}>What should the team bring?</span>
          <div className={styles.chips}>
            {BRINGABLE.map((b) => (
              <label key={b} className={styles.chip}>
                <input type="checkbox" checked={bring.includes(b)} onChange={() => setBring((s) => (s.includes(b) ? s.filter((x) => x !== b) : [...s, b]))} />
                {BRING_LABEL[b]}
              </label>
            ))}
          </div>
          <Button variant="primary" pending={pending} disabled={bring.length === 0} onClick={() => save("needs_help")}>Send to the response teams</Button>
        </div>
      )}
      <input className={styles.note} placeholder="Note (optional), e.g. daughter is on her way" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      <p className={styles.keys}><kbd>N</kbd> skip to next · <kbd>Esc</kbd> back to the list</p>
      {error && <Notice tone="error">{error}</Notice>}
    </section>
  );
};
