"use server";

import type { SaveFacilityRequest } from "@firstreach/contracts";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";

/** Adds or updates a base. The API checks that the user manages this organisation. */
export const saveFacilityAction = async (organisationId: string, body: SaveFacilityRequest, facilityId?: string) => {
  const result = await api.saveFacility(organisationId, body, facilityId);
  if (result.ok) {
    revalidatePath("/organisations");
    revalidatePath("/crew");
  }
  return result;
};
