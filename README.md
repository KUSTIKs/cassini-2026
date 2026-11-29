# FirstReach

CASSINI Hackathon 2026 entry (Challenge #2). It tells a Czech mayor, before the power goes, which people on home ventilators and oxygen will lose it in a flood, ranks them by hours of battery left, and routes firefighters around the water.

- Product, facts, personas: [`PROJECT.md`](PROJECT.md)
- Technical flows: [`TECH.md`](TECH.md)
- Code structure (hexagonal): [`ARCHITECTURE.md`](ARCHITECTURE.md)

## Quick start
Requirements: Node 22+, pnpm 11, Docker.

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
pnpm db:up
pnpm db:migrate
pnpm --filter @firstreach/api users:bootstrap   # first regional admin + grid operator (fictional)
pnpm dev
```

Open http://localhost:3000 and pick a role on the demo sign-in screen. As the regional admin, create a municipality and
follow its setup steps. For the Krnov demo data, upload `data/demo/krnov-register.csv` (fictional people) in the
Register step, or sign in as the grid operator to do it.


## September 2024 replay

Signed-in users start at `/incidents`, also available as **Incidents** in the sidebar. It lists active alerts
for their authorized municipalities, ordered by shortest modeled time remaining, with affected counts,
call progress and open mayor-created tasks. Open an incident to work its ranked list. Names stay out of the overview.

With `DEMO_REPLAY=true` in the API env (default in development), the timeline appears above the signed-in app.
As the Krnov officer, start at **11 Sep** (counts only), select **12 Sep · EFAS warning** and **Apply time**, then
open the alert. Make calls and advance the clock: ranks, urgency colours, map and recorded call times follow
the demo time. **15 Sep · Satellite map** adds the observed flood extent alongside the forecast.

Rewinding requires confirmation and clears demo events for everyone; setup and the fictional register remain.
The clock persists across API restarts. Visible crew tabs refresh every 15 seconds and on returning to the tab;
other open pages currently need refreshing. Disable replay for real data.
Crew tasks and routing are available from the sidebar; crew assignment and the grid view remain follow-up work.

## Mayor tasks and crew routing

On an active alert, **Needs help** (choose supplies) or three **Not reached** calls create a task in the shared
**Crew tasks** queue. The person panel's **Open crew task** link selects that task directly. Crews use the
registered location, and an authorized officer also sees the address and phone. Routes persist across refreshes.
The crew view uses the same sidebar, visual styles and replay slider as the rest of the app. The shared demo
time controls its map and route calculations. When flood signals change, an open crew screen automatically
rechecks saved routes, including satellite water alongside the forecast zone. Outdated road lines and estimates
are hidden until replaced. The banner reports updated and unchanged routes; errors remain visible with
**Recheck routes** for an explicit retry. Unrouted tasks still use **Plan road route**.

After pulling, run `pnpm db:migrate` for task/route storage and completion fields. To run the database integration regression,
set `TEST_DATABASE_URL` to a migrated test database and run
`pnpm --filter @firstreach/api exec vitest run src/adapters/out/postgres/crew-tasks.integration.test.ts`.
Its writes run in a transaction and roll back.


## Road routing

The default `ROUTING=valhalla` uses Valhalla's public OpenStreetMap road router, with no API key.
`VALHALLA_BASE_URL` selects another Valhalla server (use your own instance for deployment).
`ROUTING=ors` remains available with an ORS key. Recorded mode replays exact saved road requests and uses live
Valhalla for cache misses. There is no schematic fallback in the running app; the grid adapter is only for tests.

The adapter excludes flooded portions of candidate roads and checks every returned route against the full
forecast and satellite polygons. If a detour crosses another flooded road, it retries with that road excluded too.
Provider limits are handled with conservative exclusion shapes; a result is accepted only when it clears the
original polygons. If the service is unavailable or no verified dry road approach is found, the UI shows an error.

Old schematic routes are hidden on the map. **Plan road route** replaces one, or **Recheck routes** replaces all
previously routed schematic tasks. A flooded destination gets a dry driving endpoint when one is reachable;
the final access distance is shown separately. Road data is current OSM, not a reconstruction of 2024 roads.

## Completing crew tasks

After accepting an assignment, use **On the way**, **On scene**, then **Done…** and enter a completion note.
The result records who completed it and the shared demo time. Completed jobs leave the crew queue and
the incident's open-task count decreases. The mayor's list and person panel retain the completed result.
Call outcomes remain their own history; completing a delivery does not rewrite what was said on the call.

## Incident coordination and acknowledgement

**Incidents → Open incident** opens the operational workspace. It shows the coordinator, a shared summary,
participating organisations and requests waiting for dispatch acknowledgement, assignment or team acceptance.
Municipality officers use **Work the call list** to return to the named-person workflow. Response members see
incidents in their organisation's coverage area. The grid role gets aggregate information without individual requests.

An officer or regional admin can **Start coordinating**, save a summary and explicitly take over from another
coordinator. These actions are recorded in the coordination timeline. Stale edits and competing handovers are refused.
Avoid personal details in the operational summary; use the restricted person cards for them.

In **Response tasks**, dispatch first chooses **Acknowledge request** for its organisation, then assigns one of
that organisation's teams. Assignment alone does not mean acceptance: the responder must **Accept assignment**,
optionally entering an ETA, before reporting progress. **Take and accept task** lets a responder explicitly accept
an unassigned job in one action. Reassignment clears team acceptance; water-rescue escalation clears responsibility
so the receiving organisation/team must acknowledge and accept again. Every step is retained on the task timeline.

Run `pnpm db:migrate` for migration 0009. Existing assigned jobs await explicit team acceptance; jobs already on the
way/on scene can continue. Visible workspaces refresh every 15 seconds. Notifications and timed escalation remain
follow-up work; this slice does not send external messages or infer that a forecast is a confirmed outage.
Response updates require an authorised member or dispatcher of the assigned team and an active alert. Officers
follow the result through their call list. Completion is terminal;
retrying the same update is safe, and competing updates cannot reopen a completed job.
