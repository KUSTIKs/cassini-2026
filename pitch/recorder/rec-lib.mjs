// Presentational recordings of the real FirstReach app (stageshow rules, opsis cursor):
// demo chrome hidden, a spring cursor, a centring camera that crops at column edges, one label at a time,
// off-camera cuts for page loads. Frames come from the CDP screencast, re-timed by ffmpeg.
// Needs: the app on :3000/:4000, CHROME_PATH (a Chromium binary), ffmpeg.
import { chromium } from '../../.claude/skills/stageshow/node_modules/playwright-core/index.mjs'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
export const API = 'http://localhost:4000', WEB = 'http://localhost:3000'
export const USERS = {
  officer: '1c7ec9d7-a090-44d4-899d-af3e7904b301', admin: '7c002340-a335-491a-bf3f-a7983449800e',
  jan: '00000000-0000-4000-a000-000000000032', petr: '00000000-0000-4000-a000-000000000033', lukas: '00000000-0000-4000-a000-000000000031',
}
export const token = async (userId) => (await (await fetch(API + '/auth/demo-sign-in', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId }) })).json()).token
export const seek = async (at, reset = false) => {
  const r = await fetch(API + '/replay/seek', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await token(USERS.admin)}` }, body: JSON.stringify({ at, reset }) })
  if (!r.ok) throw new Error('seek ' + r.status + ' ' + await r.text())
}
export const incidentId = async () => (await (await fetch(API + '/incidents', { headers: { Authorization: 'Bearer ' + await token(USERS.officer) } })).json()).items[0]?.id

const INIT = () => {
  const install = () => {
    if (document.getElementById('rc-cursor')) return
    const st = document.createElement('style')
    st.textContent = `nextjs-portal,[aria-label="September 2024 demo replay"],[class*="footnote"]{display:none!important}
      html{background:#fff;overflow:hidden}
      body{transform-origin:0 0;transform:translate(var(--tx,0px),var(--ty,0px)) scale(var(--cz,1));transition:transform var(--cd,.6s) cubic-bezier(.22,1,.36,1)}
      #rc-cursor{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;opacity:0;transition:opacity .25s;will-change:transform}
      #rc-cursor svg{display:block;transition:transform .12s;transform-origin:5px 3px}
      #rc-cursor.down svg{transform:scale(.86)}
      #rc-flow{display:flex;gap:6px;margin-bottom:10px;font:600 13px/1 Inter,system-ui,sans-serif}
      #rc-flow i{font-style:normal;padding:6px 10px;border-radius:999px;color:rgba(255,255,255,.55);background:rgba(255,255,255,.08);transition:background .3s,color .3s}
      #rc-flow i.done{color:rgba(255,255,255,.8)}
      #rc-flow i.now{color:#0b1a18;background:#7fd6cc}
      #rc-flow i.sat{box-shadow:inset 0 0 0 1px rgba(127,214,204,.6)}
      #rc-left{display:flex;flex-direction:column}
      #rc-third{position:fixed;z-index:2147483646;left:0;right:0;bottom:0;height:150px;display:flex;align-items:flex-end;justify-content:space-between;gap:24px;padding:0 40px 30px;background:linear-gradient(to top,rgba(10,12,14,.88),rgba(10,12,14,.55) 55%,rgba(10,12,14,0));pointer-events:none;opacity:0;transition:opacity .3s ease}
      #rc-third.on{opacity:1}
      #rc-cap{color:#fff;font:600 26px/1.25 Inter,system-ui,sans-serif;letter-spacing:-.01em;max-width:1050px;transform:translateY(6px);opacity:0;transition:opacity .25s ease,transform .45s cubic-bezier(.22,1,.36,1)}
      #rc-cap.on{opacity:1;transform:none}
      #rc-cap b{color:#7fd6cc;font-weight:600}
      #rc-timer{color:#fff;font:500 15px/1.2 Inter,system-ui,sans-serif;text-align:right;white-space:nowrap}
      #rc-timer span{display:block;font:700 34px/1.1 ui-monospace,"JetBrains Mono",Menlo,monospace;letter-spacing:-.02em;color:#7fd6cc;margin-top:4px}
      #rc-note{position:fixed;z-index:2147483646;left:0;top:0;padding:9px 14px;border-radius:10px;background:#111418;color:#fff;font:500 17px/1.35 Inter,system-ui,sans-serif;white-space:nowrap;opacity:0;transform:translateY(8px);transition:opacity .35s ease,transform .6s cubic-bezier(.22,1,.36,1);box-shadow:0 8px 28px rgba(0,0,0,.22)}
      #rc-note.on{opacity:1;transform:none}
      #rc-note b{color:#7fd6cc;font-weight:600}`
    document.head.append(st)
    const c = document.createElement('div'); c.id = 'rc-cursor'
    c.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8.5-6.2 1.4 3.6 6.8-2.6 1.3-3.6-6.8L5.5 18.5z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`
    const n = document.createElement('div'); n.id = 'rc-note'
    const third = document.createElement('div'); third.id = 'rc-third'
    third.innerHTML = '<div id="rc-left"><div id="rc-flow"></div><div id="rc-cap"></div></div><div id="rc-timer"></div>'
    document.documentElement.append(c, n, third)
    // a running timer: real seconds since an event (stored in sessionStorage, so it survives reloads)
    const tm = third.querySelector('#rc-timer')
    setInterval(() => {
      const t = JSON.parse(sessionStorage.rcTimer || 'null')
      if (!t) { tm.innerHTML = ''; return }
      const sec = Math.max(0, Math.floor((Date.now() - t.start) / 1000))
      tm.innerHTML = `${t.label}<span>${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}</span>`
    }, 100)
    if (sessionStorage.rcThird === '1') { third.classList.add('on') }
    if (sessionStorage.rcFlow) third.querySelector('#rc-flow').innerHTML = sessionStorage.rcFlow
    if (sessionStorage.rcCap) { const cap = third.querySelector('#rc-cap'); cap.innerHTML = sessionStorage.rcCap; cap.classList.add('on') }
    // spring cursor: stiffness 120, damping 20, mass 0.9 (opsis demo)
    const s = JSON.parse(sessionStorage.rc || '{"x":900,"y":560,"vx":0,"vy":0,"tx":900,"ty":560,"vis":0}')
    window.__rc = s
    let last = performance.now()
    const tick = (t) => {
      const dt = Math.min(0.032, (t - last) / 1000); last = t
      for (const [p, v, tp] of [['x', 'vx', 'tx'], ['y', 'vy', 'ty']]) { const a = (-120 * (s[p] - s[tp]) - 20 * s[v]) / 0.9; s[v] += a * dt; s[p] += s[v] * dt }
      c.style.transform = `translate(${s.x - 5}px, ${s.y - 3}px)`; c.style.opacity = s.vis
      sessionStorage.rc = JSON.stringify(s)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', install); else install()
}

export async function session({ userId, out, width = 1440, height = 900 }) {
  const dir = out + '.frames'; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH })
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
  await ctx.addCookies([{ name: 'fr_session', value: await token(userId), domain: 'localhost', path: '/', httpOnly: true }])
  await ctx.addInitScript(INIT)
  const p = await ctx.newPage()
  const cdp = await ctx.newCDPSession(p)
  const frames = []
  let rec = false
  cdp.on('Page.screencastFrame', async (f) => {
    if (rec) { const file = join(dir, String(frames.length).padStart(5, '0') + '.jpg'); writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, t: f.metadata.timestamp }) }
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  const wait = (ms) => p.waitForTimeout(ms)
  const loc = (sel) => (typeof sel === 'string' ? p.locator(sel) : sel).first()
  const box = async (sel) => { const l = loc(sel); await l.waitFor({ state: 'visible', timeout: 20000 }); return l.boundingBox() }
  const api = {
    p, wait, loc,
    start: async () => { rec = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 2880, maxHeight: 1800, everyNthFrame: 1 }) },
    // an off-camera cut: what happens between pause() and resume() is not filmed
    pause: () => { rec = false; if (frames.length) frames.at(-1).cut = Date.now() / 1000 }, resume: () => { rec = true },
    cursor: async (vis) => p.evaluate((v) => { window.__rc.vis = v ? 1 : 0 }, vis),
    place: async (x, y) => p.evaluate(([x, y]) => Object.assign(window.__rc, { x, y, tx: x, ty: y, vx: 0, vy: 0 }), [x, y]),
    // move to a target, landing a little right of its centre like a hand would (opsis: +4, +3)
    to: async (sel, dx = 4, dy = 3) => {
      await loc(sel).scrollIntoViewIfNeeded().catch(() => {})
      const r = await box(sel)
      const [x, y] = [r.x + Math.min(r.width / 2, 70) + dx, r.y + r.height / 2 + dy]
      await p.evaluate(([x, y]) => Object.assign(window.__rc, { tx: x, ty: y, vis: 1 }), [x, y])
      await p.mouse.move(x, y)
    },
    press: async (real = true) => {
      await p.evaluate(() => document.getElementById('rc-cursor').classList.add('down')); await wait(120)
      await p.evaluate(() => document.getElementById('rc-cursor').classList.remove('down'))
      if (real) { const s = await p.evaluate(() => [window.__rc.tx, window.__rc.ty]); await p.mouse.click(s[0], s[1]) }
    },
    // camera: centre a target and scale, clamped to the page; align 'left' crops at the sidebar's edge,
    // 'right' keeps the right edge. Waits until it settles.
    camera: async (sel, zoom = 1, ms = 600, align = 'center', settle = true) => {
      if (!sel || zoom === 1) { await p.evaluate((ms) => { const s = document.body.style; s.setProperty('--cd', ms + 'ms'); s.setProperty('--cz', 1); s.setProperty('--tx', '0px'); s.setProperty('--ty', '0px') }, ms); return settle ? wait(ms + 50) : undefined }
      const l = loc(sel); await l.waitFor({ state: 'visible', timeout: 20000 })
      await l.evaluate((el, [zoom, ms, align]) => {
        const r = el.getBoundingClientRect(), b = document.body.getBoundingClientRect(), k = b.width / document.body.offsetWidth
        const cx = (r.left - b.left) / k + r.width / k / 2, cy = (r.top - b.top) / k + r.height / k / 2
        const W = innerWidth, H = innerHeight
        let tx = Math.min(0, Math.max(W - W * zoom, W / 2 - cx * zoom))
        const side = document.querySelector('aside')?.offsetWidth ?? 0
        if (align === 'left') tx = -side * zoom + 4
        if (align === 'right') tx = W - W * zoom
        const ty = Math.min(0, Math.max(H - H * zoom, H / 2 - cy * zoom))
        const s = document.body.style; s.setProperty('--cd', ms + 'ms'); s.setProperty('--tx', tx + 'px'); s.setProperty('--ty', ty + 'px'); s.setProperty('--cz', zoom)
      }, [zoom, ms, align])
      return settle ? wait(ms + 50) : undefined
    },
    // lower-third caption (clearly a video overlay, never placed on the UI)
    caption: async (html) => p.evaluate((html) => {
      const third = document.getElementById('rc-third'), cap = document.getElementById('rc-cap')
      third.classList.add('on'); sessionStorage.rcThird = '1'
      if (!html) { cap.classList.remove('on'); sessionStorage.rcCap = ''; return }
      cap.classList.remove('on'); void cap.offsetWidth
      setTimeout(() => { cap.innerHTML = html; cap.classList.add('on') }, 120); sessionStorage.rcCap = html
    }, html),
    // the handoff chain, with the current actor lit; steps marked * are space data
    flow: async (steps, now) => p.evaluate(([steps, now]) => {
      const html = steps.map((t, i) => `<i class="${i < now ? 'done' : i === now ? 'now' : ''} ${t.startsWith('*') ? 'sat' : ''}">${t.replace('*', '')}</i>`).join('')
      document.getElementById('rc-flow').innerHTML = html; sessionStorage.rcFlow = html
      document.getElementById('rc-third').classList.add('on'); sessionStorage.rcThird = '1'
    }, [steps, now]),
    timer: async (label, start = Date.now()) => p.evaluate(([label, start]) => { sessionStorage.rcTimer = JSON.stringify({ label, start }) }, [label, start]),
    // one label at a time, beside a target, in screen space
    note: async (html, sel, place = 'below') => {
      if (!html) return p.evaluate(() => document.getElementById('rc-note').classList.remove('on'))
      await p.evaluate(() => document.getElementById('rc-note').classList.remove('on')); await wait(200)
      const r = await box(sel)
      await p.evaluate(([html, r, place]) => {
        const n = document.getElementById('rc-note'); n.innerHTML = html
        const w = n.offsetWidth, h = n.offsetHeight
        let x = place === 'right' ? r.x + r.width + 16 : place === 'left' ? r.x - w - 16 : r.x
        let y = place === 'below' ? r.y + r.height + 14 : place === 'above' ? r.y - h - 14 : r.y + r.height / 2 - h / 2
        x = Math.max(24, Math.min(innerWidth - w - 24, x)); y = Math.max(24, Math.min(innerHeight - h - 24, y))
        n.style.left = x + 'px'; n.style.top = y + 'px'; n.classList.add('on')
      }, [html, r, place])
    },
    finish: async () => {
      const endAt = Date.now() / 1000; await cdp.send('Page.stopScreencast'); rec = false; await b.close(); if (frames.length) frames.at(-1).cut = frames.at(-1).cut || endAt
      const list = frames.map((f, i) => `file '${f.file}'\nduration ${(f.cut ? Math.max(0.04, f.cut - f.t) : Math.max(0.001, ((frames[i + 1]?.t ?? f.t + 0.04) - f.t))).toFixed(4)}`).join('\n') + `\nfile '${frames.at(-1).file}'\n`
      writeFileSync(join(dir, 'list.txt'), list)
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=30,scale=1920:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-movflags', '+faststart', out])
      rmSync(dir, { recursive: true, force: true })
      console.log(frames.length, 'frames ->', out)
    },
  }
  return api
}
