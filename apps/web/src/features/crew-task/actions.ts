"use server";
import type { TaskActionRequest } from "@firstreach/contracts";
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


/** Every response action goes through one endpoint; the API decides what this user may do to this task. */
export const taskAction = async (taskId: string, body: TaskActionRequest) => {
  const result = await api.taskAction(taskId, body);
  if (result.ok) {
    revalidatePath("/crew");
    revalidatePath("/incidents");
    revalidatePath("/incidents", "layout");
    revalidatePath("/alerts", "layout");
  }
  return result;
};

export const loadTimeline = async (taskId: string) => api.taskTimeline(taskId);
