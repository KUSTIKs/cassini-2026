import { can, canFollowResponse, type Permission, type User } from "../domain/access.js";
import type { DirectoryRepository } from "./ports/out/directory-repository.js";
import { ForbiddenError } from "./errors.js";

/** Use cases call this first; it throws instead of returning, so a forgotten check fails loudly in tests. */
export const authorize = (actor: User, permission: Permission, municipalityId?: string) => {
  if (!can(actor, permission, municipalityId)) throw new ForbiddenError();
};

/** For the response picture of a municipality; without a directory, falls back to municipality.view. */
export const authorizeResponseArea = async (actor: User, municipalityId: string, directory?: DirectoryRepository) => {
  if (directory ? !canFollowResponse(actor, municipalityId, await directory.load()) : !can(actor, "municipality.view", municipalityId))
    throw new ForbiddenError();
};

