import { ReplaySeekRequest, ReplayState } from "@firstreach/contracts";
import { Hono } from "hono";
import type { Replay, ReplayView } from "../../../../application/ports/in/replay.js";
import type { AppEnv } from "../auth.js";
import { parseWith } from "../validate.js";

const toState = (v: ReplayView) => ReplayState.parse({
  enabled: true, at: v.at?.toISOString() ?? null,
  start: v.start.toISOString(), end: v.end.toISOString(), canControl: v.canControl,
});

export const replayRoutes = (replay?: Replay) => {
  const routes = new Hono<AppEnv>().get("/replay", async (c) =>
    c.json(replay ? toState(await replay.get(c.get("actor"))) : { enabled: false, at: null, start: null, end: null, canControl: false }));
  if (!replay) return routes;
  return routes.post("/replay/seek", async (c) => {
    const body = parseWith(ReplaySeekRequest, await c.req.json().catch(() => null));
    return c.json(toState(await replay.seek(c.get("actor"), { at: new Date(body.at), reset: body.reset })));
  });
};

