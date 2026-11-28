"use server";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";

// Read the clock again at submission: the page may have been open while another user moved the replay.
const currentTime = async () => {
  const replay = await api.replay();
  if (!replay.ok) return replay;
  return { ok: true as const, data: replay.data.enabled ?
    replay.data.at ?? replay.data.start! : new Date().toISOString() };
};

export const routeTaskAction = async (taskId: string) => {
  const time = await currentTime();
  if (!time.ok) return time;
  const result = await api.planTaskRoute(taskId, time.data);
  if (result.ok) revalidatePath("/crew");
  return result;
};

export const recheckRoutesAction = async (municipalityId: string) => {
  const time = await currentTime();
  if (!time.ok) return time;
  const result = await api.rerouteOpenTasks(time.data, municipalityId);
  if (result.ok) revalidatePath("/crew");
  return result;
};


export const setTaskProgressAction = async (taskId: string, state: "en_route" | "done", note?: string) => {
  const result = await api.setTaskProgress(taskId, state, note);
  if (result.ok) {
    revalidatePath("/crew");
    revalidatePath("/incidents");
    revalidatePath("/alerts", "layout");
  }
  return result;
};
