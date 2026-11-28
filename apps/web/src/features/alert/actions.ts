"use server";

import type { Bring, ContactState } from "@firstreach/contracts";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";

const BRINGABLE = ["generator", "oxygen", "transport"] as const;
type Outcome = Exclude<ContactState, "not_contacted">;

/** Records one call outcome. The API checks the unsealing policy, logs it, and opens a task when needed. */
export const recordOutcome = async (
  alertId: string,
  personId: string,
  input: { state: Outcome; bring?: string[]; note?: string | null },
) => {
  const bring = (input.bring ?? []).filter((b): b is Exclude<Bring, "door_check"> => (BRINGABLE as readonly string[]).includes(b));
  const note = input.note?.trim() || null;
  const result = await api.setContactStatus(alertId, personId, { state: input.state, ...(input.state === "needs_help" ? { bring } : {}), note });
  if (result.ok) {
    revalidatePath(`/alerts/${alertId}`);
    revalidatePath("/incidents");
    revalidatePath("/crew");
  }
  return result;
};
