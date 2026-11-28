import type { AlertRepository } from "./alert-repository.js";
import type { SignalRepository } from "./signal-repository.js";

export type ReplaySession = {
  at: Date | null;
  alerts: AlertRepository;
  signals: SignalRepository;
  /** Clears demo events only; municipality setup, register and users remain. */
  reset(): Promise<void>;
  setTime(at: Date): Promise<void>;
};

/** All seeking effects commit together, serialized across API processes. */
export interface ReplayStore {
  time(): Promise<Date | null>;
  exclusive<T>(work: (session: ReplaySession) => Promise<T>): Promise<T>;
}

