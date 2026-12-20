import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { fakeAws } from '../fakeAws'

/*
 * Screen recordings for the demo video: the real SeatMap site, driven at human speed with a
 * visible cursor, and the real solver (the Lambda handler, run locally) answering every
 * seating request. Sign-in is the local stand-in; nothing here touches AWS.
 *
 *   npx playwright test -c playwright.video.config.ts
 *
 * Each test writes video/recordings/<name>.webm and <name>.marks.json (seconds into the video
 * where each moment starts), which video/kit/build.py uses to cut the footage.
 */

const solver = fileURLToPath(new URL('../../../solver', import.meta.url))
const out = fileURLToPath(new URL('../../../video/recordings', import.meta.url))
const python = [resolve(solver, '.venv/Scripts/python.exe'), resolve(solver, '.venv/bin/python')].find(existsSync)

function solve(body: unknown) {
  const result = execFileSync(python!, ['-c', 'import json,sys; from handler import handler; print(json.dumps(handler(json.load(sys.stdin))))'], {
    cwd: solver,
    input: JSON.stringify({ ...(body as object), seed: 0 }),
    env: { ...process.env, PYTHONPATH: [solver, resolve(solver, 'api')].join(delimiter) },
    timeout: 60_000,
  })
  return JSON.parse(result.toString())
}

async function realSeating(page: Page) {
  const runs: unknown[] = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await page.route('https://api.seatmap.test/seatings**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (request.method() === 'POST') {
      runs.push(solve(request.postDataJSON()))
      return route.fulfill({ status: 202, json: { id: `real-${runs.length - 1}` }, headers: cors })
    }
    const id = Number(new URL(request.url()).pathname.split('-').at(-1))
    return route.fulfill({ status: 200, json: { state: 'done', result: runs[id] }, headers: cors })
  })
}

/** A drawn cursor and click ripple, kept above dialogs (which sit in the top layer). */
const CURSOR = `
addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div')
  c.setAttribute('popover', 'manual')
  c.style.cssText = 'all:unset;position:fixed;inset:auto;left:0;top:0;width:28px;height:28px;pointer-events:none;z-index:2147483647;transform:translate(-100px,-100px);overflow:visible;background:transparent;border:0;margin:0;padding:0'
  c.innerHTML = '<svg width="28" height="28" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M4 2l15 11-7 1.2L8 21z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  document.body.appendChild(c)
  const top = () => { try { c.hidePopover(); c.showPopover() } catch {} }
  top()
  new MutationObserver(top).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true })
  let x = -100, y = -100
  addEventListener('mousemove', (e) => { x = e.clientX; y = e.clientY; c.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 2) + 'px)' }, true)
  addEventListener('mousedown', () => {
    const r = document.createElement('div')
    r.setAttribute('popover', 'manual')
    r.style.cssText = 'all:unset;position:fixed;inset:auto;left:' + (x - 18) + 'px;top:' + (y - 18) + 'px;width:36px;height:36px;border-radius:50%;background:rgba(178,58,80,.35);pointer-events:none;transition:transform .45s ease-out,opacity .45s ease-out'
    document.body.appendChild(r)
    try { r.showPopover(); top() } catch {}
    requestAnimationFrame(() => { r.style.transform = 'scale(2.2)'; r.style.opacity = '0' })
    setTimeout(() => r.remove(), 500)
  }, true)
})`

class Director {
  private x = 760
  private y = 520
  private started = Date.now()
  readonly marks: Record<string, number> = {}
  readonly boxes: Record<string, number[]> = {}
  constructor(readonly page: Page) {}

  mark(name: string) {
    this.marks[name] = (Date.now() - this.started) / 1000
  }

  /** Remember where something is on screen, so the video can zoom into it. */
  async box(name: string, target: Locator) {
    const b = (await target.boundingBox())!
    this.boxes[name] = [b.x, b.y, b.width, b.height].map(Math.round)
  }

  pause(ms: number) {
    return this.page.waitForTimeout(ms)
  }

  async glide(target: Locator) {
    await target.scrollIntoViewIfNeeded()
    const box = (await target.boundingBox())!
    const tx = box.x + box.width / 2
    const ty = box.y + box.height / 2
    const steps = Math.max(12, Math.min(40, Math.round(Math.hypot(tx - this.x, ty - this.y) / 22)))
    await this.page.mouse.move(tx, ty, { steps })
    this.x = tx
    this.y = ty
    await this.pause(180)
  }

  async click(target: Locator) {
    await this.glide(target)
    await this.page.mouse.down()
    await this.pause(70)
    await this.page.mouse.up()
    await this.pause(350)
  }

  async type(target: Locator, text: string) {
    await this.click(target)
    await this.page.keyboard.type(text, { delay: 45 })
    await this.pause(250)
  }

  button(name: string | RegExp) {
    return this.page.getByRole('button', { name })
  }

  async step(name: RegExp) {
    await this.click(this.page.getByRole('navigation', { name: 'Event steps' }).getByRole('link', { name }))
    await this.pause(900)
  }

  async pick(label: string, name: string) {
    await this.type(this.page.getByRole('combobox', { name: label }), name)
    const option = this.page.getByRole('listbox', { name: label }).getByRole('option', { name })
    await this.glide(option)
    await option.dispatchEvent('pointerdown')
    await this.pause(350)
  }

  async rule(kind: 'Sit together' | 'Keep apart', a: string, b: string) {
    await this.click(this.page.getByRole('radio', { name: kind }))
    await this.pick('First guest', a)
    await this.pick('Second guest', b)
    await this.click(this.button('Add rule'))
    await this.pause(500)
  }

  async lock(name: string, table: string) {
    await this.pick('Guest to lock', name)
    const select = this.page.getByLabel('Required table')
    await this.glide(select)
    await select.selectOption(table)
    await this.pause(300)
    await this.click(this.button('Lock guest to table'))
    await this.pause(500)
  }

  async signInToSample() {
    await this.page.goto('/')
    await this.pause(1200)
    this.mark('open')
    await this.type(this.page.getByLabel('Username'), 'planner')
    await this.type(this.page.getByLabel('Password', { exact: true }), 'let-me-in')
    await this.click(this.button('Sign in'))
    await this.pause(1200)
    this.mark('events')
    await this.click(this.button('Try the sample wedding'))
    await this.pause(1800)
    this.mark('sample')
  }

  async save(name: string) {
    mkdirSync(out, { recursive: true })
    writeFileSync(resolve(out, `${name}.marks.json`), JSON.stringify({ ...this.marks, boxes: this.boxes }, null, 2))
    const video = this.page.video()!
    await this.page.close()
    await video.saveAs(resolve(out, `${name}.webm`))
  }
}

test.beforeEach(async ({ page }) => {
  test.skip(!python, 'solver/.venv is not set up')
  test.setTimeout(240_000)
  await page.addInitScript(CURSOR)
  await fakeAws(page)
  await realSeating(page)
})

test('site: open the sample wedding, seat it, read the quality panel', async ({ page }) => {
  const d = new Director(page)
  await d.signInToSample()
  await d.pause(1500)
  await d.step(/Guests/)
  d.mark('guests')
  await d.pause(1200)
  await page.mouse.wheel(0, 500)
  await d.pause(1200)
  await page.mouse.wheel(0, -500)
  await d.pause(600)
  await d.step(/Seating/)
  d.mark('seating')
  await d.pause(800)
  d.mark('generate')
  await d.click(d.button('Generate seating'))
  await expect(page.getByTestId('seated')).toHaveText('396 / 396', { timeout: 60_000 })
  d.mark('seated')
  await d.pause(3500)
  await d.glide(page.locator('ul.checks.quality'))
  d.mark('quality')
  await d.pause(3000)
  await d.click(d.button('Compare with simple planner'))
  d.mark('compare')
  await d.glide(page.locator('.planner-comparison table'))
  await d.pause(5000)
  await page.keyboard.press('Escape')
  await d.pause(800)
  d.mark('end')
  await d.save('site')
})

test('clash: Dadi, Shanti and Vikram cannot all be placed; one click fixes it', async ({ page }) => {
  const d = new Director(page)
  await d.signInToSample()
  await d.step(/Guests/)
  d.mark('add_dadi')
  await d.type(page.locator('#new-name'), 'Savitri Sharma (Dadi)')
  await d.type(page.locator('#new-family'), 'Sharma')
  await d.click(d.button('Add guest'))
  await d.pause(800)
  await d.step(/Rules/)
  d.mark('rules')
  await d.rule('Sit together', 'Savitri Sharma (Dadi)', 'Shanti Sharma')
  await d.rule('Keep apart', 'Savitri Sharma (Dadi)', 'Vikram Chopra')
  await d.lock('Shanti Sharma', 'T03')
  await d.lock('Vikram Chopra', 'T03')
  d.mark('rules_done')
  await d.pause(800)
  await d.step(/Seating/)
  d.mark('generate')
  await d.click(d.button('Generate seating'))
  const card = page.getByRole('alert').filter({ hasText: 'These needs can’t all be met' })
  await expect(card).toBeVisible({ timeout: 60_000 })
  d.mark('clash')
  await d.glide(card.getByText(/must sit with Shanti Sharma/).first())
  await d.pause(2500)
  const fixes = page.getByRole('list', { name: 'Checked fixes' }).getByRole('button')
  await expect(fixes).toHaveCount(3)
  await d.glide(fixes.first())
  await d.pause(900)
  d.mark('fix')
  await d.click(d.button('Unlock Shanti Sharma from T03, then seat again'))
  await expect(card).toHaveCount(0, { timeout: 60_000 })
  await expect(page.getByTestId('seated')).toHaveText('397 / 397')
  d.mark('seated')
  await d.pause(3000)
  d.mark('end')
  await d.save('clash')
})

/** Stands in for the browser's speech recognition: "hears" the planner's sentence phrase by phrase. */
const SPEECH = `
window.SpeechRecognition = class {
  start() {
    const said = ['Dadi bhi aa rahi hai, unko wheelchair chahiye,', 'aur unko Meera ke saath bithana hai.', 'Keep Vikram Chopra away from Rohan Verma.']
    this.timers = said.map((words, i) => setTimeout(() => {
      this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: words } }] })
    }, 1600 + i * 1900))
  }
  stop() { this.timers.forEach(clearTimeout); setTimeout(() => this.onend?.(), 200) }
}`

const none = { household: '', wheelchair: false, needs_accessible: false, needs_draught_free: false, needs_warm: false, prefers_warm: false }

/** Stand-in replies for Claude on Bedrock (no AWS here), shaped like the real reader's. */
function reply(input: { text?: string; image?: unknown }) {
  if (input.image)
    return {
      status: 'done',
      guests: [
        { ...none, name: 'Anil Sharma', household: 'Sharma' },
        { ...none, name: 'Pooja Sharma', household: 'Sharma', needs_draught_free: true },
        { ...none, name: 'Kabir Sharma', household: 'Sharma' },
        { ...none, name: 'Nani', household: 'Sharma', wheelchair: true },
        { ...none, name: 'Neha Bose' },
      ],
      knows: [],
      unsure: ['“Nani” has no full name; add it if you know it.'],
    }
  return {
    status: 'done',
    guests: [{ ...none, name: 'Dadi', household: 'Sharma', wheelchair: true }],
    knows: [],
    rules: [
      { a: 'Dadi', b: 'Meera', kind: 'together' },
      { a: 'Vikram Chopra', b: 'Rohan Verma', kind: 'apart' },
    ],
    unsure: ['10 guests are called Meera (Meera Bansal, Meera Kapoor, Meera Jain and 7 more). Which Meera should Dadi sit with? That rule is left out until you choose.'],
  }
}

test('reader: a photo, a spoken sentence, and the review before anything is added', async ({ page }) => {
  await page.addInitScript(SPEECH)
  const replies: unknown[] = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  await page.route('https://api.seatmap.test/imports**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (request.method() === 'POST') {
      replies.push(reply(request.postDataJSON()))
      await new Promise((r) => setTimeout(r, 2200)) // about as long as Claude takes
      return route.fulfill({ status: 202, json: { id: `read-${replies.length - 1}` }, headers: cors })
    }
    const id = Number(new URL(request.url()).pathname.split('-').at(-1))
    return route.fulfill({ status: 200, json: { state: 'done', result: replies[id] }, headers: cors })
  })
  const d = new Director(page)
  await d.signInToSample()
  await d.step(/Guests/)
  d.mark('guests')
  await d.click(d.button(/Paste or upload a list/))
  await d.pause(900)
  d.mark('dialog')
  const photo = page.getByText('Read a photo of a list')
  await d.glide(photo)
  const chooser = page.waitForEvent('filechooser')
  await page.mouse.down()
  await page.mouse.up()
  d.mark('photo')
  await (await chooser).setFiles(fileURLToPath(new URL('../../../video/source/handwritten-list.png', import.meta.url)))
  const box = page.locator('#guest-text')
  await expect(box).toHaveValue(/Anil Sharma/, { timeout: 15_000 })
  d.mark('photo_read')
  await d.box('preview', page.getByRole('dialog'))
  await d.glide(page.getByRole('list', { name: 'Guests to import' }))
  await d.pause(2800)
  await d.click(box)
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await d.pause(700)
  d.mark('speak')
  await d.click(d.button('Speak the list'))
  await expect(box).toHaveValue(/Rohan Verma/, { timeout: 15_000 })
  await d.pause(900)
  await d.click(d.button('Stop listening'))
  d.mark('spoken')
  await d.pause(800)
  await d.click(d.button('Tidy this text'))
  d.mark('tidy')
  const found = page.getByRole('list', { name: 'Rules and wishes found' })
  await expect(found).toBeVisible({ timeout: 15_000 })
  d.mark('review')
  await d.glide(page.getByRole('list', { name: 'Guests to import' }))
  await d.pause(1800)
  await d.box('found', page.locator('.found-links'))
  await d.glide(found)
  await d.pause(2200)
  const question = page.getByRole('status').filter({ hasText: 'Which Meera' })
  await d.box('meera', question)
  d.mark('meera')
  await d.glide(question)
  await d.pause(4500)
  d.mark('add')
  await d.click(d.button(/^Add 1 guest$/))
  await d.pause(2000)
  d.mark('end')
  await d.save('reader')
})

test('rsvp: the guided demo seats four late guests and moves only Rohan', async ({ page }) => {
  const d = new Director(page)
  await page.goto('/#/demo')
  await d.pause(1500)
  d.mark('open')
  await d.click(d.button('Generate seating'))
  await expect(page.getByTestId('seated')).toHaveText('396 / 396', { timeout: 15_000 })
  d.mark('seated')
  await d.pause(2000)
  await d.click(d.button('Publish v1'))
  d.mark('published')
  await d.pause(1500)
  await d.click(d.button('Receive late RSVP'))
  d.mark('rsvp')
  await d.box('rsvp_card', page.locator('.moment.rsvp'))
  await d.glide(page.locator('.moment.rsvp'))
  await d.pause(3000)
  await d.click(d.button('Replan'))
  const hero = page.locator('.moment.hero')
  await expect(hero).toBeVisible({ timeout: 15_000 })
  d.mark('replanned')
  await d.box('hero', hero)
  await d.glide(hero.getByText('Minimum moves proven'))
  await d.pause(2200)
  await d.glide(hero.locator('li.moved'))
  d.mark('moved')
  await d.pause(3500)
  await d.click(d.button('Publish v2'))
  d.mark('published2')
  await d.pause(2200)
  d.mark('end')
  await d.save('rsvp')
})

test('finale: an impossible request is blocked safely, fixed, and looked up by the usher', async ({ page }) => {
  const d = new Director(page)
  await page.goto('/#/demo')
  await d.pause(800)
  for (const step of ['Generate seating', 'Publish v1', 'Receive late RSVP', 'Replan', 'Publish v2']) {
    await d.button(step).click()
    await d.pause(700)
  }
  await d.pause(800)
  d.mark('open')
  await d.click(d.button('Add wheelchair request'))
  const blocked = page.locator('.moment.blocked')
  await expect(blocked).toBeVisible({ timeout: 15_000 })
  d.mark('blocked')
  await d.box('blocked', blocked)
  await d.glide(blocked.locator('.assurances'))
  await d.pause(3500)
  await d.click(d.button('Add space and retry'))
  await expect(page.getByTestId('seated')).toHaveText('401 / 401', { timeout: 15_000 })
  d.mark('recovered')
  await d.pause(2500)
  await d.click(d.button('Publish v3'))
  await d.pause(1200)
  d.mark('lookup')
  const lookup = page.locator('.card.lookup')
  await d.box('lookup', lookup)
  await d.type(page.getByLabel('Find a guest'), 'Harish')
  d.mark('found')
  await d.pause(3000)
  await d.glide(lookup.getByText(/Download published roster/))
  await d.pause(1500)
  await d.glide(page.locator('.hall-card'))
  d.mark('hall')
  await d.pause(4000)
  d.mark('end')
  await d.save('finale')
})

test('intro: tour the sample wedding the way the voice describes it', async ({ page }) => {
  const d = new Director(page)
  await d.signInToSample()
  await d.pause(600)
  d.mark('hall')
  await d.box('hall', page.locator('svg[aria-label^="Hall plan"]').first())
  for (const t of ['T01', 'T05', 'T10', 'T14', 'T35', 'T39']) {
    await d.glide(page.locator(`[data-table="${t}"]`).first())
    await d.pause(450)
  }
  await d.step(/Guests/)
  d.mark('guests')
  const search = page.locator('#guest-search')
  await d.box('list', page.locator('.guest-list'))
  await d.type(search, 'Meera')
  d.mark('meera')
  await d.glide(page.locator('.guest-list li').nth(3))
  await d.pause(2600)
  await search.fill('')
  await d.pause(300)
  const wheelchair = page.getByRole('group', { name: 'Show only guests with this need' }).getByRole('button', { name: /Wheelchair/ })
  await d.box('filters', page.locator('.filters'))
  await d.click(wheelchair)
  d.mark('wheelchair')
  await d.glide(page.locator('.guest-list li').nth(2))
  await d.pause(2600)
  await d.click(wheelchair)
  await d.type(search, 'Vikram Chopra')
  d.mark('vikram')
  await d.pause(1600)
  await search.fill('')
  await d.type(search, 'Rohan Verma')
  d.mark('rohan')
  await d.pause(1800)
  d.mark('end')
  await d.save('intro')
})

test('tour: seat everyone, then open a table to see who sits there', async ({ page }) => {
  const d = new Director(page)
  await d.signInToSample()
  await d.step(/Seating/)
  d.mark('seating')
  await d.pause(600)
  d.mark('generate')
  await d.click(d.button('Generate seating'))
  await expect(page.getByTestId('seated')).toHaveText('396 / 396', { timeout: 60_000 })
  d.mark('seated')
  await d.pause(1500)
  const table = page.locator('[data-table="T03"]').first()
  await d.click(table)
  const guests = page.locator('ul.table-guests')
  await expect(guests).toBeVisible()
  d.mark('table')
  await d.box('table_guests', guests)
  await d.glide(guests.locator('li').nth(2))
  await d.pause(1400)
  await d.glide(guests.locator('li').nth(6))
  await d.pause(1400)
  const second = page.locator('[data-table="T12"]').first()
  await d.click(second)
  d.mark('table2')
  await d.glide(guests.locator('li').nth(3))
  await d.pause(2000)
  d.mark('end')
  await d.save('tour')
})
