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

/** A short label for a task when the viewer can't see the person's name. */
export const taskLabel = (t: QueueTask) => t.person?.fullName ?? t.task.bring.map((b) => BRING_LABEL[b] ?? b).join(" + ");

export type QueueGroup = { id: string; title: string; tasks: QueueTask[] };

/** Splits the queue the way a team reads it: our work, cut-off people, open in the area, other teams. */
export const groupQueue = (tasks: QueueTask[]): QueueGroup[] => {
  const mine = tasks.filter((t) => t.access.progress);
  const rest = tasks.filter((t) => !t.access.progress);
  const water = rest.filter((t) => t.response.state === "open" && t.response.escalation);
  const open = rest.filter((t) => t.response.state === "open" && !t.response.escalation);
  const others = rest.filter((t) => t.response.state !== "open");
  return [
    { id: "mine", title: "Your team", tasks: mine },
    { id: "water", title: "Cut off: water rescue", tasks: water },
    { id: "open", title: "Open in your area", tasks: open },
    { id: "others", title: "Other teams", tasks: others },
  ].filter((g) => g.tasks.length > 0);
};
