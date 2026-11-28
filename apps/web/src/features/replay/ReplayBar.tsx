"use client";
import type { ReplayState } from "@firstreach/contracts";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { seekReplayAction } from "./actions";
import styles from "./ReplayBar.module.css";

const when = (at: string) => new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Prague", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
}).format(new Date(at));
const stops = [
  { at: "2024-09-10T22:00:00Z", label: "11 Sep · Before warning" },
  { at: "2024-09-12T06:00:00Z", label: "12 Sep · EFAS warning" },
  { at: "2024-09-13T10:00:00Z", label: "13 Sep · Prepare crews" },
  { at: "2024-09-14T00:00:00Z", label: "14 Sep · Forecast arrival" },
  { at: "2024-09-15T06:00:00Z", label: "15 Sep · Satellite map" },
  { at: "2024-09-16T10:00:00Z", label: "16 Sep · Response" },
];

export const ReplayBar = ({ state }: { state: ReplayState }) => {
  const start = state.start!;
  const current = state.at ?? start;
  const [draft, setDraft] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [pending, transition] = useTransition();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => { setDraft(current); setConfirmReset(false); }, [current]);
  const apply = (reset: boolean, target = draft) => transition(async () => {
    setError(null);
    const result = await seekReplayAction(target, reset, path);
    if (result.error) { setError(result.error); return; }
    setConfirmReset(false);
    if (result.href) router.replace(result.href);
    router.refresh();
  });
  const rewinding = state.at !== null && new Date(draft) < new Date(state.at);
  return (
    <section className={styles.bar} aria-label="September 2024 demo replay" data-print="hide">
      <div className={styles.heading}>
        <strong>Krnov · September 2024 replay</strong>
        <span className={styles.time}>Demo time: {state.at ? when(state.at) : "not started"} · Czech local time</span>
        <span className={styles.note}>Synthetic people · shared across demo users</span>
      </div>
      {state.canControl ? (
        <>
          <div className={styles.controls}>
            <label className={styles.range}>
              <span>{when(draft)}</span>
              <input aria-label="Demo date and time" type="range" min={0}
                max={(new Date(state.end!).getTime() - new Date(start).getTime()) / 3_600_000} step={1} value={(new Date(draft).getTime() - new Date(start).getTime()) / 3_600_000}
                disabled={pending} onChange={(e) => { setDraft(new Date(new Date(start).getTime() + Number(e.target.value) * 3_600_000).toISOString()); setConfirmReset(false); }} />
            </label>
            <Button variant="primary" pending={pending} onClick={() => rewinding || !state.at ? setConfirmReset(true) : apply(false)}>
              {state.at ? "Apply time" : "Start replay"}
            </Button>
            <Button disabled={pending} onClick={() => { setDraft(start); setConfirmReset(true); }}>Reset demo</Button>
          </div>
          <div className={styles.stops} aria-label="Replay milestones">
            {stops.map((s) => <button key={s.at} type="button" disabled={pending}
              onClick={() => { setDraft(new Date(s.at).toISOString()); setConfirmReset(false); }}
              aria-pressed={new Date(draft).getTime() === new Date(s.at).getTime()}>{s.label}</button>)}
          </div>
          {confirmReset && <div className={styles.confirm} role="alert">
            <span>This clears demo alerts, calls, tasks and access logs for all users. Setup and the register stay.</span>
            <Button disabled={pending} onClick={() => apply(true)}>Clear events and replay from {when(draft)}</Button>
            <Button disabled={pending} onClick={() => setConfirmReset(false)}>Cancel</Button>
          </div>}
        </>
      ) : <p className={styles.note}>The regional admin or a municipality officer controls the replay.</p>}
      <p className={styles.note}>EFAS issue hour is assumed; outage timing is a forecast, not a confirmed grid outage.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </section>
  );
};

