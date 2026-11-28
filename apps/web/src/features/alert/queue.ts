import type { AlertPerson } from "@firstreach/contracts";
import { MAX_ATTEMPTS } from "./labels";

/**
 * Who to call next: people not yet reached, most urgent first (the alert's rank). Someone who didn't
 * answer stays in the queue until the third attempt, when a crew goes to the door instead.
 */
export const toCall = (people: readonly AlertPerson[]) =>
  people.filter((p) => p.contact.state === "not_contacted" || (p.contact.state === "not_reached" && p.contact.attempts < MAX_ATTEMPTS && !p.task));

/** The next person to call after `currentId`, wrapping around; null when nobody is left. */
export const nextToCall = (people: readonly AlertPerson[], currentId: string | null) => {
  const queue = toCall(people).filter((p) => p.personId !== currentId);
  if (queue.length === 0) return null;
  const current = people.find((p) => p.personId === currentId);
  return (current && queue.find((p) => p.rank > current.rank)) ?? queue[0]!;
};
