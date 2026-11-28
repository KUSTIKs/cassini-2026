import type { User } from "../../../domain/access.js";
export type ReplayView = { at: Date | null; start: Date; end: Date; canControl: boolean };
export interface Replay {
  get(actor: User): Promise<ReplayView>;
  seek(actor: User, input: { at: Date; reset: boolean }): Promise<ReplayView>;
}

