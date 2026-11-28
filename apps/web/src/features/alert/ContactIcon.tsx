import type { ContactState } from "@firstreach/contracts";
import { STATE_LABEL } from "./labels";

/**
 * Status as a 14 px icon, Linear-style: colour lives here, text stays neutral.
 * Empty circle: not called yet · dashed: no answer · red: needs help · teal check: reached · grey slash: away.
 */
export const ContactIcon = ({ state }: { state: ContactState }) => (
  <svg width={14} height={14} viewBox="0 0 14 14" role="img" aria-label={STATE_LABEL[state]} style={{ flex: "none" }}>
    {state === "not_contacted" && <circle cx={7} cy={7} r={5.5} fill="none" stroke="var(--text-faint)" strokeWidth={1.5} />}
    {state === "not_reached" && <circle cx={7} cy={7} r={5.5} fill="none" stroke="var(--warning)" strokeWidth={1.5} strokeDasharray="2.4 2" />}
    {state === "needs_help" && (
      <>
        <circle cx={7} cy={7} r={6.5} fill="var(--danger)" />
        <path d="M7 3.8v3.6M7 9.6v.4" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
      </>
    )}
    {state === "reached_ok" && (
      <>
        <circle cx={7} cy={7} r={6.5} fill="var(--accent)" />
        <path d="M4.3 7.2l1.8 1.8 3.6-3.8" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      </>
    )}
    {state === "away" && (
      <>
        <circle cx={7} cy={7} r={6.5} fill="var(--text-faint)" />
        <path d="M4.6 9.4l4.8-4.8" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" />
      </>
    )}
  </svg>
);
