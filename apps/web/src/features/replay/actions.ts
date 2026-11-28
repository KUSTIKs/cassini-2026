"use server";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";

export const seekReplayAction = async (at: string, reset: boolean, path: string) => {
  // Resolve the old alert before reset deletes it.
  const match = /^\/alerts\/([^/]+)$/.exec(path);
  const old = match ? await api.getAlert(match[1]!) : null;
  const result = await api.seekReplay(at, reset);
  if (!result.ok) return { error: result.error.message, href: null };
  revalidatePath("/", "layout");
  let href: string | null = null;
  if (old?.ok) {
    const alerts = await api.listAlerts(old.data.municipalityId);
    const active = alerts.ok ? alerts.data.items.find((a) => a.status === "active") : null;
    if (active?.id !== match?.[1])
      href = active ? `/alerts/${active.id}` : `/municipalities/${old.data.municipalityId}`;
  }
  return { error: null, href };
};

