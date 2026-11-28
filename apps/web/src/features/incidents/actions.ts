"use server";
import type { IncidentCoordinationRequest } from "@firstreach/contracts";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
export const coordinateIncident = async (id: string, body: IncidentCoordinationRequest) => {
  const result = await api.coordinateIncident(id, body);
  if (result.ok) revalidatePath("/incidents", "layout");
  return result;
};
