import { eq, sql } from "drizzle-orm";
import type { ReplaySession, ReplayStore } from "../../../application/ports/out/replay-store.js";
import type { Db } from "./client.js";
import { alerts, auditLog, hazardSignals, replayState } from "./schema.js";
import { PostgresAlertRepository } from "./alert-repository.js";
import { PostgresSignalRepository } from "./signal-repository.js";

export class PostgresReplayStore implements ReplayStore {
  constructor(private readonly db: Db) {}
  async time() {
    const [row] = await this.db.select().from(replayState).where(eq(replayState.id, "demo"));
    return row?.at ?? null;
  }
  async exclusive<T>(work: (session: ReplaySession) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      // Transaction advisory lock covers the first seek as well as existing sessions.
      await tx.execute(sql`select pg_advisory_xact_lock(70112409)`);
      const [row] = await tx.select().from(replayState).where(eq(replayState.id, "demo"));
      return work({
        at: row?.at ?? null,
        alerts: new PostgresAlertRepository(tx),
        signals: new PostgresSignalRepository(tx),
        reset: async () => {
          await tx.delete(auditLog);
          await tx.delete(alerts); // contact records and tasks cascade
          await tx.delete(hazardSignals);
        },
        setTime: async (at) => {
          await tx.insert(replayState).values({ id: "demo", at }).onConflictDoUpdate({ target: replayState.id, set: { at } });
        },
      });
    });
  }
}

