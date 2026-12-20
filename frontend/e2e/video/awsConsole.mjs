// Records a short clip of the AWS console for the demo video (video/README.md).
//
//   node e2e/video/awsConsole.mjs
//
// Opens a recording browser window. You sign in to AWS yourself and open the latest execution
// of the seating state machine (Step Functions → State machines → the seating one → the newest
// execution). Once that page is open the script takes over for about 10 seconds, saves
// video/recordings/aws.webm with aws.marks.json, plus aws-page.txt so the run can be checked.
// The browser profile is temporary: nothing from your sign-in is kept.
import { chromium } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = fileURLToPath(new URL('../../../video/recordings', import.meta.url))
mkdirSync(out, { recursive: true })

const CURSOR = `
addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div')
  c.style.cssText = 'position:fixed;left:0;top:0;width:28px;height:28px;pointer-events:none;z-index:2147483647;transform:translate(-100px,-100px)'
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M4 2l15 11-7 1.2L8 21z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  document.body.appendChild(c)
  addEventListener('mousemove', (e) => { c.style.transform = 'translate(' + (e.clientX - 4) + 'px,' + (e.clientY - 2) + 'px)' }, true)
})`

const browser = await chromium.launch({ headless: false })
const context = await browser.newContext({
  viewport: { width: 1536, height: 864 },
  recordVideo: { dir: resolve(out, '.aws-tmp'), size: { width: 1536, height: 864 } },
})
await context.addInitScript(CURSOR)
const page = await context.newPage()
const started = Date.now()
const at = () => (Date.now() - started) / 1000
await page.goto(process.argv[2] ?? 'https://console.aws.amazon.com/states/home') // an execution's console URL skips the clicking
console.log('Sign in to AWS in the window that opened, then open the newest execution of the seating state machine.')

await page.waitForURL(/executions\/details/, { timeout: 30 * 60_000 })
await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {})
await page.waitForTimeout(3000)
const marks = { shown: at() }
const move = async (x, y, steps = 40) => {
  await page.mouse.move(x, y, { steps })
  await page.waitForTimeout(400)
}
await page.mouse.move(300, 500)
await move(700, 420)
await move(980, 520)
await move(820, 640)
await page.waitForTimeout(1500)
await page.mouse.wheel(0, 380)
await page.waitForTimeout(1800)
await move(600, 450)
await page.waitForTimeout(1200)
marks.end = at()
writeFileSync(resolve(out, 'aws-page.txt'), `${page.url()}\n\n${await page.locator('body').innerText()}`)
writeFileSync(resolve(out, 'aws.marks.json'), JSON.stringify(marks, null, 2))
const video = page.video()
await context.close()
await video.saveAs(resolve(out, 'aws.webm'))
await browser.close()
console.log('Saved video/recordings/aws.webm')
