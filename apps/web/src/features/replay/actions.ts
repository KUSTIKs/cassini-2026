"use server";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";

export const seekReplayAction = async (at: string, reset: boolean, path: string) => {
  // Both the call list and operational workspace belong to an alert that reset deletes.
  const match = /^\/(alerts|incidents)\/([^/]+)$/.exec(path);
  const before = match ? await api.listIncidents() : null;
  const old = before?.ok ? before.data.items.find(i => i.id === match?.[2]) : null;
  const result = await api.seekReplay(at, reset);
  if (!result.ok) return { error: result.error.message, href: null };
  revalidatePath("/", "layout");
  let href: string | null = null;
  if (match) {
    const incidents = await api.listIncidents();
    const active = incidents.ok && old ? incidents.data.items.find(i => i.municipalityId === old.municipalityId) : null;
    if (active?.id !== match[2]) href = active ? `/${match[1]}/${active.id}` : "/incidents";
  }
  return { error: null, href };
};

