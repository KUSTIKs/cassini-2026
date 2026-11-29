# TECH.md: how FirstReach works technically

What we have, what we build, and how each user interacts with it, **one flow per section**.
The why (facts, personas, KPIs) is in `PROJECT.md`. Labels used below:
- **[real]**: real public data, downloaded or confirmed.
- **[synthetic]**: made up for the demo (rules §8.8).
- **[verify]**: not checked yet.

---

## 1. What we have (inputs)

| # | Input | What it gives us | Source / format | Status |
|---|---|---|---|---|
| 1 | **EFAS flood notification** (Copernicus) | "River X, flood expected in N hours" | For the demo: hand-entered from the [EFAS Bulletin, Table 1](https://european-flood.emergency.copernicus.eu/sites/default/files/bulletins-documents/2024/EFAS_Bimonthly_Bulletin_Aug_Sep2024.pdf) (Opava, issued 12 Sept 2024, 60 h lead). Live: EFAS partner feed or the CEMS Early Warning Data Store (EWDS), mentioned in the same bulletin | [real] for demo; live access [verify] |
| 2 | **Flood zones** (Q5/Q20/Q100/Q500) | *Where* the water goes when that river floods | VÚV TGM, ISVS-Voda "Záplavová území", ArcGIS REST service, queried directly in WGS84 ([layer Q100](https://ags.vuv.cz/arcgis/rest/services/isvs_voda/isvs_voda/MapServer/13)); CC BY 4.0 | **Downloaded** (`data/flood/krnov-q100.geojson`). Both Krnov substations lie in the Opava's Q100 zone |
| 3 | **Observed flood extent** (Sentinel-1 via Copernicus GFM) | Where the water actually is, for routing and confirmation | EODC public STAC (collection `GFM`), cloud-optimised GeoTIFFs read and traced into polygons by `apps/api/scripts/fetch-gfm-extent.ts` | **Downloaded** for 15 Sept (`data/flood/opava-gfm-2024-09-15.geojson`): 0.74 km², 6 of 7 areas inside the Q100 zone. **Can't see inside towns** (~80% of Krnov's centre excluded); see `data/flood/README.md` |
| 4 | **Substations** | Which substation feeds which area | OpenStreetMap via the Overpass API. Krnov 110/22 kV substation, ČEZ Distribuce, [way 55375417](https://www.openstreetmap.org/way/55375417), plus 22 kV and minor ones nearby | [real], confirmed |
| 5 | **Road network** | Routing | OSM, through the OpenRouteService routing API, which can avoid polygons (`avoid_polygons`, general knowledge) | [verify]: API key and limits |
| 6 | **Vulnerable-customer register** | Who: name, address, device, backup, contacts | In reality the grid operator holds it. For the demo: ~30 people in Krnov in a CSV/JSON file | [synthetic] |
| 7 | **Supply point → substation link** | Which person loses power when a substation floods | In reality the grid operator knows it exactly. For the demo: each person is assigned to the nearest substation (a stated simplification) | [synthetic] |
| 8 | **Galileo** | The position of rescue crews: their phones' satellite positioning, which includes Galileo | Browser Geolocation API on the crew's phone | [real], general knowledge |

**Inputs 1 and 3 are *signal plugins*.** EFAS and GFM, and later ČHMÚ warnings, the grid operator's outage map, or a zone the mayor draws, all implement one contract and produce the same `HazardSignal` (an area, kind, stage, expected time and confidence). Adding or removing a signal is one folder plus one registry line; see `ARCHITECTURE.md` §6. Inputs 2 and 4–8 are reference data, not signals.

**What we don't have, and say so in the pitch:** live register access (it needs a legal agreement), the real supply-point → substation map, and live EFAS partner access.

---

## 2. Architecture (hackathon-sized)

```
                 ┌──────────── data prep (one-off scripts, Node) ─────────────┐
 EFAS (JSON)     │ reproject flood zones → GeoJSON; clip to Krnov             │
 VÚV Q100 (REST)─┤ fetch OSM substations; generate synthetic people          │
 GFM (GeoTIFF/   │ vectorise GFM extent → GeoJSON polygon                     │
 vector)         └──────────────────────┬────────────────────────────────────┘
                                        ▼  static GeoJSON / JSON in /data
 ┌──────────────────────── Node API (Express or Fastify) ────────────────────┐
 │ signal plugins (efas, gfm, manual…) → HazardSignal → exposure → rank      │
 │ routing proxy: OpenRouteService with avoid_polygons = flood extent         │
 │ state: alerts, tasks, contact statuses, audit log  (Postgres + PostGIS)   │
 │ auth: role per user, checked in every use case (see "Users and roles")    │
 │ replay clock: simulated time, so events fire as on 12–16 Sept 2024        │
 └───────────────▲──────────────────────────────────────▲─────────────────────┘
                 │ REST + Server-Sent Events (live updates)
   ┌─────────────┴──────────────┐            ┌───────────┴───────────┐
   │ React web app (desktop)    │            │ React mobile view     │
   │ Mayor / grid / admin       │            │ Fire crew             │
   │ MapLibre GL map            │            │ (same app, /crew)     │
   └────────────────────────────┘            └───────────────────────┘
```

**Stack (decided 28 Nov):** Turborepo + Next.js (web) + Hono (API) + Postgres with PostGIS (Docker). The code structure is hexagonal; see `ARCHITECTURE.md`. Spatial maths can run in PostGIS or in Node with turf.js; at this data size (tens of people, a handful of substations) either works.

### Data model (minimum)
| Entity | Fields |
|---|---|
| `Person` [synthetic] | id, name, address, lat/lon, device (`ventilator` / `oxygen_concentrator` / other), backupHours, livesAlone, floor, mobility, phone, carerName, carerPhone, substationId |
| `Substation` [real] | id (OSM), name, voltage, lat/lon, operator |
| `HazardSignal` | id, sourceId (plugin), kind, stage (`forecast` / `observed`), area (polygon), issuedAt, expectedAt, expiresAt, confidence, provenance. The same shape for every signal plugin (`ARCHITECTURE.md` §6) |
| `Alert` | id, floodEventId, municipality, createdAt, status (`active` / `closed`), substationIds[], personIds[] |
| `ContactStatus` | alertId, personId, state (`not_contacted` / `reached_ok` / `away` / `needs_help` / `not_reached`), note, by, at |
| `Task` | id, alertId, personId, crewId, bring[] (generator / oxygen / transport), state (`assigned` / `en_route` / `done`), route: `{ basis (observed / forecast / none), avoidedSignalIds, from, to, endPoint, destinationInHazard, walkRemainingM, line, distanceM, durationS, provider, computedAt, version, rerouteReason }` or null. A reroute replaces `route` and bumps `version` |
| `AuditLog` | who, role, action (`view_person` / `export` / `status_change`), personId, at |

### Priority rule (explainable, in one function)
```
hoursUntilOutage  = EFAS lead time until the flood reaches that substation's zone
hoursLeft         = hoursUntilOutage + backupHours(person)   // backup = battery / spare bottle
rank by: hoursLeft ↑, then livesAlone (yes first), then mobility (immobile first), then floor (ground first)
reason string     = "ventilator · ~3 h battery · lives alone · ground floor"
```
*Backup hours per device are general knowledge; we need a medical source [verify]. They're shown as an editable value, not a hidden constant.*

---

### Users, roles and sign-in
**One app for everyone.** The admin portal, the mayor's screen and later the crew view are the same Next.js app and the
same API. The signed-in user's role decides which pages and actions exist for them. The API enforces it in every
use case (`apps/api/src/domain/access.ts`), and the web only hides what the API would refuse anyway.

**A person holds one or more role grants** (a role, plus the municipality for officers), stored in `user_roles`.
Permissions add up across grants. Real cases: one duty officer covering several municipalities (in Czechia, crisis staff
of an extended-powers municipality cover the villages around it; *from general knowledge, unverified for Krnov*), or a
regional crisis manager who is also a town's officer.

| Role | Who in reality | Can |
|---|---|---|
| `regional_admin` | Regional crisis management (or whoever runs FirstReach for a region) | Create municipalities, set area, find substations, upload a register |
| `grid_operator` | The distribution company's register team (ČEZ Distribuce, EG.D, PREdistribuce) | See every municipality's setup, upload the register |
| `municipality_officer` | Mayor or flood duty officer | See their own municipality only (Flow 3 will add the alert list) |
| `dispatcher` | Runs one response organisation (e.g. HZS operations centre) | Its bases and teams; assigns tasks in its area; sees the person once its team has the task |
| `responder` | Member of one team (e.g. HZS Krnov, water rescue) | Open tasks in the organisation's area (no names); takes them; the team's own tasks with names; status updates |

**How people get accounts (no self sign-up):**
1. The first regional admin is created at deployment by a command (`pnpm --filter @firstreach/api users:bootstrap`), never in the portal.
2. When an admin creates a municipality, its alert contact becomes the municipality's officer. If that email already has
   an account, the person gets one more officer grant instead of a second account.
   *Production:* they get an email with a one-time invitation link. *Demo:* they appear on the sign-in screen.
3. Grid operator accounts are created by the regional admin for the operator's register team (*demo:* by the bootstrap command).

**Signing in:**
- *Production:* officials sign in through the state identity service **NIA (Identita občana)** with an eID card or bank
  identity, so FirstReach stores no passwords. *Unverified: that NIA offers OpenID Connect to a regional system like this;
  check the NIA onboarding terms.*
- *Demo:* a sign-in screen lists the users by role; picking one signs in with no password (`DEMO_SIGN_IN=true`, on by
  default; turn it off for anything real). The session is a signed token (12 h) in an httpOnly cookie, sent to the API
  as a bearer token.

## 3. Flows (one per section)

Each flow lists: **actor → trigger → steps → what they see → what's stored → demo vs real.**

### Flow 1: Setup (before any flood)
- **Actor:** admin (in reality, the grid operator and the town).
- **Trigger:** the town signs up.
- **Steps:**
  1. Admin creates the municipality: name, boundary, mayor's contact for alerts.
  2. Grid operator links the register. In reality: a secure feed, with names held **sealed** until an alert. For the demo: import the synthetic CSV.
  3. System links each person to their substation and precomputes, **per river, which substations lie in its Q100 zone**.
- **Mayor sees (no alert active):** a map with substations and **counts only**, e.g. "Krnov: 23 electricity-dependent people, 4 behind substation X". **No names before an alert** (privacy by design).
- **Stored:** Person, Substation, precomputed river → substation mapping.
- **Demo:** pre-seeded; shown in the pitch only as one slide or 10 seconds of the demo.

### Flow 2: Early warning (automatic, the system is the actor)
- **Trigger:** any signal plugin returns a new `forecast` signal. Demo: the `efas` plugin, when the replay clock reaches 12 Sept 2024 (Opava, 60 h).
- **Steps:**
  1. The plugin has already turned "river Opava" into an area (the official Q100 zone); the core only sees the `HazardSignal`.
  2. Find the substations inside the signal's area, then the people fed by them.
  3. Compute `hoursLeft` and rank.
  4. Create an `Alert` and **unseal** names for those people only.
  5. Notify the mayor: SMS or email with a link (demo: a toast or banner).
- **Output:** *"Flood warning, Opava river, ~60 h. 14 people on ventilators or oxygen will likely lose power. Open list."*
- **Stored:** Alert, AuditLog (`unseal`).
- **Demo vs real:** demo uses the EFAS event hand-entered from the bulletin. Real use needs an EFAS feed or a ČHMÚ warning; live access is [verify].

### Flow 3: Mayor works the list (the core screen)
- **Actor:** mayor or a flood commission member, on a laptop.
- **Trigger:** opens the alert.
- **Screen:**
  - **Left:** a map with the flood zone, red substations, and person pins coloured by urgency.
  - **Right:** the ranked list (name, reason string, hours left, phone).
  - **Top:** summary counters (`total / reached / needs help / not reached`).
- **Call queue (built):** "Start calling" opens the most urgent person not yet reached; one tap per outcome (keys 1–4,
  N skip, Esc back) saves and moves to the next person; the panel keeps their street on a map and shows what the response
  team is doing.
- **Steps:**
  1. Click a person to open a detail drawer: address, device, backup, carer, and a call script. **Every open is logged.**
  2. Call, then set a status:
     - `reached_ok`: has backup, staying
     - `away`: with family elsewhere; drops off the active list
     - `needs_help`: then pick what to bring (generator / oxygen / transport), which creates a **Task** for fire and rescue
     - `not_reached`: retry later; after N tries it's escalated as a Task for a door check
  3. **Export / print** the list as a PDF, for when the network fails.
- **Stored:** ContactStatus, Task, AuditLog.
- **This is the mayor's evidence for the Water Act §78 duty** (see `PROJECT.md` §3.1).

### Flow 4: A response team takes the task and goes
- **Who responds** (`domain/response.ts`): organisations (HZS, the town's volunteer firefighters SDH, ambulance ZZS, police,
  NGOs), each with an area (the region or listed municipalities), **bases** (station, depot, shelter, hospital, with
  equipment and a status: operational / limited / flooded / closed) and **teams** (based at a base, with capabilities:
  boat, generator, oxygen, transport, medical, high-clearance vehicle). Demo seed: `pnpm --filter @firstreach/api seed:response`.
- **Task policy** (`taskAccess` in `domain/access.ts`): decided per task from the role, the task and the team.
  Responders see open tasks in their organisation's area **without names** and take them if the team has what's needed;
  the team that has a task sees the person and updates it; dispatchers assign within their area; officers follow their
  town's tasks; the regional admin sees and assigns everything without names; the grid operator sees none.
- **Lifecycle** (`domain/task.ts`): `open → assigned → en_route → on_scene → done` (a completion note is required).
  **Cut off** → back to `open`, handed to **water rescue**: only teams with a boat can take it. It happens when a team
  reports "can't reach", or automatically when routing finds no dry road or the drive ends in the water (unless the
  team has a boat).
- **Timeline** (`task_events`): created, needs updated, assigned, status, escalated, note, position. The team, the
  dispatcher and the mayor see it; the mayor's row shows the latest line ("Team on the way · HZS Krnov, shift A").
  Responders can share their phone position (phone GNSS, including Galileo; *general knowledge*), shown only to those
  who may see the person.
- **Routing** starts from the team's base unless it's flooded or closed, avoiding the flood areas (Flow 5 reroutes).
- **Not built:** a soft lock so two officers don't call the same person; live push (screens poll); team availability.

### Flow 5: Satellite update (automatic)
- **Trigger:** any signal plugin returns an `observed` signal. Demo: the `gfm` plugin, when the replay clock reaches 15 Sept and the Sentinel-1 polygon loads. *This is the same pipeline as Flow 2, only with stage `observed`; there's no GFM-specific code in the core.*
- **Steps:**
  1. Show the observed area on top of the forecast area (solid vs dashed).
  2. **Re-check the substations** against the observed area, and add any newly hit ones (and their people) to the alert.
     *Limit (checked 28 Nov):* Sentinel-1 can't see water inside towns; GFM excludes ~80% of Krnov's centre. So the
     satellite confirms water in the open floodplain and on roads between towns, **not** the Krnov substation itself.
     Inside towns the Q100 zone stays the working answer; a grid outage signal (Flow 6) is what would confirm a substation.
  3. **Re-route open tasks** around the observed water. Changed routes are flagged to the crew. Observed water **adds to**
     the forecast zone and never removes it, because radar is blind inside towns (`domain/route-hazards.ts`).
  4. Banner, e.g. *"Satellite map 15 Sept: water confirmed in the Opava floodplain; 1 route changed. Town centres can't be seen by radar; the forecast zone still applies there."*
- **Stored:** HazardSignal (observed), Alert update, Task routes.

### Flow 6: Grid operator view (aggregate, no names)
- **Actor:** grid operator dispatcher.
- **Trigger:** an active alert in their area.
- **Screen:** a list of substations in the zone with **counts of dependent people and the shortest hours-left behind each one**, e.g. *"Krnov 110/22 kV: 9 people, shortest 3 h"*.
- **Use:** input to restoration order and where to send mobile generators. Precedent: emPOWER in Broome County, NY (`PROJECT.md` §3.4).
- **Stored:** nothing new; it's a read-only view.

### Flow 7: Close and report
- **Actor:** mayor.
- **Trigger:** the alert ends.
- **Steps:**
  1. Close the alert.
  2. Generate the report: for each person, final state, time of first contact, and who acted. Totals: % contacted before the outage, tasks completed, time from EFAS notification to list.
  3. **Names are sealed again**; event data is scheduled for deletion (e.g. 30 days, the emPOWER Missouri rule).
- **Output:** a PDF report, which is the KPI evidence for the mayor, the region, and the ministry or EU (`PROJECT.md` §3.5).

### Flow 8: Person and family (optional, nice-to-have)
- **Actor:** the vulnerable person or their carer.
- **Trigger:** an SMS when the alert starts: *"Flood warning in Krnov. Reply 1 = I have backup and I'm fine, 2 = I'm away, 3 = I need help."*
- **Steps:** the reply sets ContactStatus automatically, so the mayor only calls those who didn't answer or who said 3.
- **Demo:** a mocked SMS panel. Real use needs an SMS gateway; Galileo EWSS is roadmap until we confirm it's operational [verify].

---

## 4. Replay mode (how the demo runs)

A timeline slider at the top of the app drives the **simulated clock**, and each stop fires a real flow:

| Simulated time | What fires | Flow |
|---|---|---|
| 11 Sept | Normal day: counts only, no names | 1 |
| **12 Sept 08:00 CEST** | EFAS formal notification, Opava, 60 h | 2 |
| 12 Sept | Mayor works the list; 3 people set to `needs_help` | 3 |
| 13–14 Sept | Crews dispatched, routes avoid the predicted zone | 4 |
| **15 Sept** | GFM/Sentinel-1 extent arrives (water in the Opava floodplain, agreeing with the Q100 zone); reroute | 5 |
| 16 Sept | Grid view: Krnov substation, N people behind it | 6 |
| After | Report: "100 % contacted before the outage, list ready in X min" | 7 |

The EFAS fixture assumes an issue hour of 06:00 UTC (08:00 CEST) on 12 Sept; the bulletin gives the date only.
Its forecast run plus 60 h puts modeled arrival at 14 Sept 00:00 UTC (02:00 CEST).
GFM becomes available at the recorded sensing time on 15 Sept (05:00:59 UTC).
The clock drives modeled remaining backup time after forecast arrival too, floored at zero; this is
not a confirmed outage or evidence of a real patient's battery state.
The replay is shared across demo users; other open tabs see updates on refresh. Reset operates on the demo
database's event data, so enable it only with synthetic data. Session expiry always uses the real clock.

The demo is **2–3 minutes**: slide → alert → click 2 people → one task with a route → satellite update → report.

---

## 5. Build order (fits the Sunday 13:00 freeze)
1. ~~**Data prep:** Krnov flood zone, OSM substations, ~30 synthetic people, GFM polygon.~~ Done 28 Nov; see `data/flood/README.md`.
2. ~~**Alert engine and ranking** (Flow 2), as a pure function with a unit test.~~ Done 28 Nov: `efas` and `gfm` plugins
   (`adapters/out/signals/`), `domain/exposure.ts` (rank), `domain/alert.ts`, unsealing policy `canViewPersonDetails`
   in `domain/access.ts`. `POST /signals/run {at}` (regional admin) polls the plugins as of a time; the replay slider
   will drive it. On the Krnov data at 12 Sept 12:00 UTC: both Krnov substations exposed, 36 h to outage, 29 of 30
   people listed (the nearest-substation simplification puts almost the whole town behind them).
3. ~~**Mayor screen** (Flow 3): map, list, statuses.~~ Done 28 Nov: `/alerts/[id]` (ranked list, counters as filters, map,
   person panel with call script, outcome form, print). Opening the list or a person and every status change are written
   to `audit_log`; "needs help" and a third "not reached" open a `Task` (`domain/contact.ts`, `domain/task.ts`).
4. ~~**Replay slider** (section 4).~~ Done: app-wide demo controls (11–16 Sept, Czech local time), persistent shared
   clock, hourly slider and milestone shortcuts. Forward seeks preserve calls/tasks; rewind and reset require
   confirmation and clear alerts, signals, calls, tasks and demo access logs, keeping setup, users and register.
   Names are sealed again before the warning. Signal polling and clock changes commit in one serialized transaction.
   The regional admin and municipality officers can control it; the grid operator can read its time.
   `DEMO_REPLAY=false` hides controls and disables seeking (off by default in production).
   Crew dispatch/routing and the grid view remain separate build items; those milestone buttons only select time.
5. **Crew view and one route** (Flow 4): shared queue, real road routing, persisted progress and completion
   notes are built. Specific crew accounts/assignment, phone positioning and live mayor updates remain follow-ups.
6. **GFM update** (Flow 5): observed water joins the forecast map and exposure calculation. Open crew screens
   detect updates and recheck saved routes automatically, preserving the forecast exclusion zone.
7. Report (Flow 7), grid view (Flow 6), SMS mock (Flow 8): only if time allows.

## 6. Open technical decisions
- [x] Map library: **MapLibre GL** with the keyless OpenFreeMap style (decided 28 Nov, `/crew`)
- [x] Routing: live Valhalla/OSM roads by default (`ROUTING=valhalla`, no key); ORS is optional. The schematic grid router is test-only. Recorded cache misses use live road routing.
- [x] Storage: Postgres + PostGIS (decided 28 Nov)
- [x] One app, with what each user sees decided by their role (decided 28 Nov; see "Users, roles and sign-in")
- [x] Where the GFM polygon comes from: EODC's public GFM STAC, no account needed (decided 28 Nov).
- [ ] Hosting for the judges (a live URL is needed on TAIKAI).

### Incident coordination and explicit acknowledgement

`/incidents/[id]` is the operational workspace for the existing municipality-scoped alert; it does not create a
second incident for the same warning or merge municipalities. Forecast and observed signals retain their meanings.
`incident_coordination` stores the named lead, summary and coordination journal, keyed to the alert with cascade
deletion on replay reset. Municipality officers and regional admins can claim or explicitly take over coordination;
version checks prevent stale handovers/summary edits. Dispatchers and responders can follow incidents in their area.
The grid view exposes aggregate information and hides individual requests and their attention counters.

Task acknowledgement (organisation, actor, time) and team acceptance (actor, time, optional expected arrival) are
separate from lifecycle state. Dispatch acknowledges before assigning within the responsible organisation. Only
the assigned team accepts; status progression requires acceptance, while existing en-route/on-scene jobs may
continue. Self-claim explicitly acknowledges and accepts together. Reassignment clears acceptance; escalation to
water rescue clears acknowledgement and acceptance so responsibility cannot silently carry over.

Migration 0009 adds these receipt fields, the coordination table and a task revision counter. Task compare-and-save
uses the revision as well as updated time: the shared replay clock can stand still during competing updates.
The workspace and task actions are behind session middleware and application/domain permissions. This slice has
no delivery channel, acknowledgement timeout or background escalation worker. Coordination history is shared;
individual task timelines continue to hold detailed response events.

### Crew routing integration status

The crew view at `/crew` reads the same Postgres tasks created by mayor call outcomes and locations from the
fictional register. Routes are persisted in `task_routes`, keyed to the task, and cascade on replay reset.
Routing writes only the route so a stale routing request cannot overwrite newly requested supplies.
The shared queue contains unassigned jobs; specific crew assignment is not implemented.
Names, address and phone are returned only for authorized municipality officers on active alerts and access is logged.
Closed alerts and completed tasks disappear from the queue. The person panel links directly to its crew task.

The crew page now lives inside the shared app shell, with sidebar, breadcrumbs and replay controls.
It uses the shared replay clock for map layers and routing submissions; URL dates cannot override it.
Visible crew screens refresh every 15 seconds and on focus/visibility changes, including when the queue is empty.
When flood signals change, the screen rechecks saved routes automatically once per hazard picture; failed checks
require an explicit **Recheck routes** retry. No background rerouting runs while the crew screen is closed.
Outdated routes (including their distance/ETA and final-access lines) are hidden until recalculated. The banner
reports updates and failures. Draft completion notes and the map viewport survive ordinary data refreshes.
Desktop uses a task/map split, mobile stacks them.
Road routing now defaults to Valhalla. Full forecast and observed areas are checked against each returned road
geometry. Flooded road segments are excluded iteratively within public-service limits; routes that still intersect
the original areas are rejected. A flooded destination is approached to a dry road endpoint when possible.
No schematic fallback is used. Old schematic routes are hidden and replaced by planning/rechecking.
Current OSM road data and provider ETAs are used; they do not reconstruct historical road conditions.
Routing types/ports live in `domain/routing-task.ts` and `ports/out/routing-task-repository.ts`; the Postgres
adapter maps mayor `open` tasks to the routing model and keeps the original task status and supplies intact.

### Crew task completion

The shared task supports `open → en_route → done` and direct completion when work was already performed.
Completion requires a note (up to 500 characters), saved with completing user and simulated time.
The state update and audit entry commit together under an expected-state guard. Completed jobs leave the
crew queue, while the mayor sees their final result. A new request for help after completion creates a new
task. Call-outcome history is independent of task progress. Apply migration 0007 before running.
