import { can, type User } from "../../domain/access.js";
import { REPLAY_END, REPLAY_START } from "../../domain/replay.js";
import { DomainValidationError } from "../../domain/errors.js";
import { authorize } from "../authorize.js";
import type { Replay, ReplayView } from "../ports/in/replay.js";
import type { ReplayStore } from "../ports/out/replay-store.js";
import { runSignals, type SignalDeps } from "./run-signals.js";

export class ReplayUseCase implements Replay {
  constructor(private readonly deps: Omit<SignalDeps, "alerts" | "signals"> & { replay: ReplayStore }) {}
  private view(actor: User, at: Date | null): ReplayView {
    return { at, start: REPLAY_START, end: REPLAY_END, canControl: can(actor, "replay.control") };
  }
  async get(actor: User) { return this.view(actor, await this.deps.replay.time()); }

  async seek(actor: User, input: { at: Date; reset: boolean }) {
    authorize(actor, "replay.control");
    const { at, reset } = input;
    if (!Number.isFinite(at.getTime()) || at < REPLAY_START || at > REPLAY_END)
      throw new DomainValidationError("Choose a time between 11 and 16 September 2024.", { at: "Outside the replay." });
    return this.deps.replay.exclusive(async (session) => {
      if (session.at && at < session.at && !reset)
        throw new DomainValidationError("Rewinding clears demo calls and tasks. Confirm reset to continue.", { reset: "Confirmation required." });
      // First seek also clears the previous manually run demo.
      if (reset || !session.at) await session.reset();
      const report = await runSignals({ ...this.deps, alerts: session.alerts, signals: session.signals }, at);
      if (report.sources.some((s) => s.error))
        throw new Error("A replay source failed; the replay has not moved.");
      await session.setTime(at);
      return this.view(actor, at);
    });
  }
}

