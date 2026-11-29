// Stills for the app part, in the corrected flow. Each person's real screen at the moment a handoff
// reaches them (real toasts). Writes pitch/deck/shots/*.png. Resets the demo first.
// 12 Sept: warning → town hall → dispatch → fire crew drives on dry roads.
// 15 Sept: Sentinel-1 → a late request for someone whose home is now in the water → boat team.
import { session, seek, incidentId, USERS, WEB } from './rec-lib.mjs'
const DIR = new URL('../deck/shots/', import.meta.url).pathname
const shot = (r, name) => r.p.screenshot({ path: DIR + name })
const open = async (who, path) => { const r = await session({ userId: USERS[who], out: `/tmp/sb-${who}` }); await r.p.goto(WEB + path, { waitUntil: 'load' }); await r.wait(3500); return r }
const request = async (O, name, bring) => {
  await O.p.getByText(name).first().click(); await O.wait(900)
  await O.p.getByText('Needs help', { exact: true }).last().click(); await O.wait(400)
  await O.p.getByText(bring, { exact: true }).click(); await O.wait(300)
}

await seek('2024-09-11T06:00:00Z', true)
const O = await open('officer', '/incidents')
await seek('2024-09-12T06:00:00Z')                                    // Copernicus EFAS warning
await O.wait(5000); await shot(O, '03-townhall-alert.png')
const alert = WEB + '/alerts/' + await incidentId()
await O.p.goto(alert, { waitUntil: 'load' }); await O.wait(3500)
const D = await open('lukas', '/crew')
await request(O, 'Milan Svoboda', 'Generator'); await shot(O, '04b-townhall-request.png')
await O.p.getByText('Send to the response teams').click()
await D.wait(5000); await shot(D, '05-dispatch-request.png')          // request reaches dispatch
const J = await open('jan', '/crew')
await D.p.getByText('Acknowledge request').click(); await D.wait(1200)
await D.p.locator('select[aria-label=Team]').first().selectOption({ label: 'HZS Krnov, shift A' }); await D.wait(300)
await D.p.getByRole('button', { name: 'Assign', exact: true }).click()
await J.wait(5000); await shot(J, '06-crew-assigned.png')             // assignment reaches the crew
await J.p.locator('input[type=number]').first().fill('8'); await J.p.getByText('Accept assignment').click(); await J.wait(1200)
await J.p.getByText('On the way', { exact: true }).click(); await J.wait(800)
await J.p.getByText(/Plan road route/).click(); await J.p.getByText(/drive$/).first().waitFor({ timeout: 30000 }); await J.wait(1500)
await shot(J, '06b-crew-route.png')                                   // dry roads: a normal route
await J.p.getByText('Done…').click(); await J.wait(500)                // delivered before the water
await J.p.locator('textarea').last().fill('Generator delivered and running.'); await J.wait(300)
await J.p.locator('textarea').last().locator('xpath=ancestor::form').locator('button[type=submit]').click(); await J.wait(1500)

await seek('2024-09-15T06:00:00Z')                                    // the water is real; Sentinel-1 pass
const P = await open('petr', '/crew'); await P.wait(1500)
await O.p.goto(alert, { waitUntil: 'load' }); await O.wait(5000); await shot(O, '07b-satellite.png') // Sentinel-1 water on the town hall map
await request(O, 'Jaroslava Veselá', 'Transport'); await O.p.getByText('Send to the response teams').click(); await O.wait(2500)
await D.p.reload({ waitUntil: 'load' }); await D.wait(3500)
await D.p.getByText('Acknowledge request').first().click().catch(() => {}); await D.wait(1200)
await D.p.getByText(/Plan road route/).first().click().catch(() => {}); await D.wait(9000)
await P.wait(5000); await shot(P, '07-boat-cutoff.png')               // the cut-off reaches the boat team
await P.p.getByText(/Take and accept task/).first().click().catch(() => {}); await P.wait(1500)
await O.p.goto(alert, { waitUntil: 'load' }); await O.wait(7000); await shot(O, '08-townhall-overview.png')
console.log('done'); process.exit(0)
