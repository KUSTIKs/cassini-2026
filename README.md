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
The clock persists across API restarts. Other open tabs need refreshing. Disable replay for real data.
Crew routing and the grid view are still separate work.
