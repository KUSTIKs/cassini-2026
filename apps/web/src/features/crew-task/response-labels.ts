import type { QueueTask, ResponseState } from "@firstreach/contracts";

export const RESPONSE_STATE_LABEL: Record<ResponseState, string> = {
  open: "Open",
  assigned: "Assigned",
  en_route: "On the way",
  on_scene: "On scene",
  done: "Done",
};

export const BRING_LABEL: Record<string, string> = {
  generator: "Generator", oxygen: "Spare oxygen", transport: "Transport", door_check: "Door check",
};

const DEVICE: Record<string, string> = { ventilator: "Ventilator", oxygen_concentrator: "Oxygen concentrator", other: "Powered device" };
const hrs = (h: number) => (h <= 0 ? "battery may be out" : h < 1 ? `${Math.round(h * 60)} min left` : `${Math.round(h * 10) / 10} h left`);
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/** What to bring: the first thing a team reads. */
export const needsLabel = (t: QueueTask) => t.task.bring.map((b) => BRING_LABEL[b] ?? b).join(" + ");

/** The person's name once the team may see it; otherwise what is needed. */
export const taskLabel = (t: QueueTask) => t.person?.fullName ?? needsLabel(t);

/** Why it's urgent and where, without identifying anyone: "Ventilator, 2 h left · Revoluční, Krnov · 1.6 km". */
export const taskContext = (t: QueueTask) =>
  [
    t.summary.device && `${DEVICE[t.summary.device]}${t.summary.hoursLeft !== null ? `, ${hrs(t.summary.hoursLeft)}` : ""}`,
    t.person ? null : t.summary.street,
    t.summary.distanceM !== null && `${km(t.summary.distanceM)} from base`,
  ].filter(Boolean).join(" · ");

/** Open for how long, in replay time. */
export const openFor = (createdAt: string, now: string) => {
  const min = Math.max(0, Math.round((new Date(now).getTime() - new Date(createdAt).getTime()) / 60_000));
  return min < 60 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`;
};

export type QueueGroup = { id: string; title: string; tasks: QueueTask[] };

/** Splits the queue the way a team reads it: our work, cut-off people, open in the area, other teams. */
export const groupQueue = (tasks: QueueTask[]): QueueGroup[] => {
  const mine = tasks.filter((t) => t.access.progress || t.access.accept);
  const rest = tasks.filter((t) => !t.access.progress && !t.access.accept);
  const water = rest.filter((t) => t.response.state === "open" && t.response.escalation);
  const open = rest.filter((t) => t.response.state === "open" && !t.response.escalation);
  const others = rest.filter((t) => t.response.state !== "open");
  return [
    { id: "mine", title: "Yours", tasks: mine },
    { id: "water", title: "Cut off: water rescue", tasks: water },
    { id: "open", title: "Open in your area", tasks: open },
    { id: "others", title: "Other teams", tasks: others },
  ].filter((g) => g.tasks.length > 0);
};
