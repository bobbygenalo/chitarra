// Screenshot check of the Model view at 28, 42 and 56 strings and at 12 and 18 in. sides,
// plus an offline check of the service worker. Usage:
//   npm run build && npm run screenshots            compare against e2e/baseline
//   npm run build && npm run screenshots -- --update   (re)write the baseline
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

const update = process.argv.includes('--update')
const PORT = 4173
const BASE = `http://localhost:${PORT}/`
const combos = [[28, 18], [42, 18], [56, 18], [56, 12], [42, 12], [28, 12]]
const MAX_DIFF = 0.015 // fraction of pixels allowed to differ
mkdirSync('e2e/baseline', { recursive: true })
mkdirSync('e2e/current', { recursive: true })

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' })
const stop = () => server.kill()
process.on('exit', stop)
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break } catch { /* not up yet */ }
  await new Promise((r) => setTimeout(r, 250))
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, reducedMotion: 'reduce', serviceWorkers: 'allow' })
const page = await ctx.newPage()
await page.addInitScript(() => { window.__debugCam = true })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

let failed = 0
for (const [n, l] of combos) {
  await page.goto(`${BASE}?n=${n}&l=${l}&t=8&u=in&tab=model`)
  await page.waitForSelector('canvas')
  await page.waitForFunction(() => window.__cam && window.__fps !== undefined, null, { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const visible = await page.evaluate(() => {
    const out = []
    window.__scene?.traverse((o) => { if (o.userData?.partId) out.push([o.userData.partId, o.visible && o.children.some((c) => c.isMesh && c.visible)]) })
    return out
  })
  const hidden = visible.filter(([, v]) => !v).map(([id]) => id)
  if (visible.length !== 4 || hidden.length) { console.log('FAIL wooden parts visible?', JSON.stringify(visible)); failed++ }
  const name = `model-${n}strings-${l}in.png`
  const buf = await page.screenshot({ path: `e2e/current/${name}` })
  const base = `e2e/baseline/${name}`
  if (update || !existsSync(base)) { writeFileSync(base, buf); console.log('baseline written', name); continue }
  const a = PNG.sync.read(readFileSync(base)), b = PNG.sync.read(buf)
  if (a.width !== b.width || a.height !== b.height) { console.log('FAIL size changed', name); failed++; continue }
  const diff = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.15 }) / (a.width * a.height)
  const ok = diff <= MAX_DIFF
  console.log(ok ? 'ok  ' : 'FAIL', name, `${(diff * 100).toFixed(2)}% differ`)
  if (!ok) failed++
}

// the wire is built up a little at a time while you step through stringing; make sure the whole path draws
{
  await page.goto(`${BASE}?n=56&l=18&tab=build`)
  await page.evaluate(() => { const k = 'chitarra:v1'; const o = JSON.parse(localStorage.getItem(k) || '{"state":{},"version":2}'); o.state.progress = { step: 18, done: [], pair: 0 }; localStorage.setItem(k, JSON.stringify(o)) })
  const anim = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: 'no-preference' })
  const p2 = await anim.newPage()
  await p2.addInitScript(() => { window.__debugCam = true })
  await p2.goto(`${BASE}?n=56&l=18&tab=build`)
  await p2.evaluate(() => { const k = 'chitarra:v1'; const o = JSON.parse(localStorage.getItem(k) || '{"state":{},"version":2}'); o.state.progress = { step: 18, done: [], pair: 0 }; localStorage.setItem(k, JSON.stringify(o)) })
  await p2.reload(); await p2.waitForSelector('canvas'); await p2.waitForTimeout(2500)
  for (let i = 0; i < 2; i++) { await p2.locator('.navbar').getByRole('button', { name: 'Next', exact: true }).click(); await p2.waitForTimeout(3500) } // step 19 then 20
  const state = await p2.evaluate(() => { const r = []; window.__scene?.traverse((o) => { if (o.isLineSegments2 && o.visible) r.push([o.geometry.attributes.instanceStart.count, o.geometry._maxInstanceCount ?? Infinity]) }); return r })
  const wireOk = state.length > 0 && state.every(([n, max]) => max >= n)
  console.log(wireOk ? 'ok   the wire draws in full when built up step by step' : 'FAIL wire is cut short: ' + JSON.stringify(state))
  if (!wireOk) failed++
  await anim.close()
}

// keyboard: left and right arrows step through the build, but not while a slider has focus or a sheet is open
{
  const kc = await browser.newContext({ viewport: { width: 1180, height: 820 }, reducedMotion: 'reduce' })
  const kp = await kc.newPage()
  const stepNo = async () => Number((await kp.locator('.progressbar .top span').first().innerText()).match(/Step (\d+)/)[1])
  await kp.goto(`${BASE}?n=56&l=18&p=round&tab=build`)
  await kp.evaluate(() => { const k = 'chitarra:v1'; const o = JSON.parse(localStorage.getItem(k) || '{"state":{},"version":4}'); o.state.progress = { step: 1, done: [], pair: 0 }; localStorage.setItem(k, JSON.stringify(o)) })
  await kp.reload(); await kp.waitForSelector('canvas'); await kp.waitForTimeout(1200)
  const log = []
  await kp.keyboard.press('ArrowLeft'); log.push(['left on step 1 stays', (await stepNo()) === 1])
  await kp.keyboard.press('ArrowRight'); await kp.keyboard.press('ArrowRight'); log.push(['right, right -> 3', (await stepNo()) === 3])
  await kp.keyboard.press('ArrowLeft'); log.push(['left -> 2', (await stepNo()) === 2])
  await kp.locator('.cfg input[type=range]').focus(); await kp.keyboard.press('ArrowRight'); log.push(['arrow on a slider leaves the step alone', (await stepNo()) === 2])
  await kp.locator('body').click({ position: { x: 5, y: 400 } })
  await kp.locator('.navbar').getByRole('button', { name: 'All steps', exact: true }).click(); await kp.keyboard.press('ArrowRight'); log.push(['arrow with a sheet open leaves the step alone', (await stepNo()) === 2])
  await kp.getByRole('button', { name: 'Close' }).click()
  await kp.keyboard.press('Shift+ArrowRight'); log.push(['shift+arrow ignored', (await stepNo()) === 2])
  await kp.locator('.navbar').getByRole('button', { name: 'Last', exact: true }).click(); await kp.keyboard.press('ArrowRight'); log.push(['right on the last step stays', (await stepNo()) === 24])
  await kp.goto(`${BASE}?n=56&l=18&p=point-both&tab=build`)
  await kp.evaluate(() => { const k = 'chitarra:v1'; const o = JSON.parse(localStorage.getItem(k)); o.state.progress = { step: 15, done: [], pair: 0 }; localStorage.setItem(k, JSON.stringify(o)) })
  await kp.reload(); await kp.waitForSelector('canvas'); await kp.waitForTimeout(1200)
  await kp.keyboard.press('ArrowRight'); log.push(['rodless profile: right from 15 skips the rod step', (await stepNo()) === 17])
  for (const [name, ok] of log) { console.log(ok ? 'ok   keyboard:' : 'FAIL keyboard:', name); if (!ok) failed++ }
  await kc.close()
}

// offline: after one online load the app opens and works with the network off
await page.goto(`${BASE}?tab=materials`)
await page.evaluate(() => navigator.serviceWorker.ready)
await page.waitForTimeout(1500)
await ctx.setOffline(true)
await page.goto(`${BASE}?n=42&l=14&tab=model`)
await page.waitForSelector('canvas', { timeout: 15000 })
const offlineText = await page.locator('.cfg').innerText()
const offlineOk = offlineText.includes('Frame 16')
console.log(offlineOk ? 'ok   offline reload works (Frame 16 in. shown)' : 'FAIL offline reload')
if (!offlineOk) failed++
await ctx.setOffline(false)

if (errors.length) { console.log('console/page errors:\n' + errors.join('\n')); failed++ }
await browser.close()
stop()
process.exit(failed ? 1 : 0)
