import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { delimiter, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { fakeAws } from './fakeAws'

// The scene-5 clash of the demo video, on the full 396-guest sample wedding, answered by the
// real solver (the Lambda handler, run locally) instead of the fake. Skipped where the
// solver's Python environment isn't set up.
const solver = fileURLToPath(new URL('../../solver', import.meta.url))
const python = [resolve(solver, '.venv/Scripts/python.exe'), resolve(solver, '.venv/bin/python')].find(existsSync)

function solve(body: unknown) {
  const out = execFileSync(python!, ['-c', 'import json,sys; from handler import handler; print(json.dumps(handler(json.load(sys.stdin))))'], {
    cwd: solver,
    input: JSON.stringify({ ...(body as object), seed: 0 }),
    env: { ...process.env, PYTHONPATH: [solver, resolve(solver, 'api')].join(delimiter) },
    timeout: 60_000,
  })
  return JSON.parse(out.toString())
}

async function realSeating(page: Page) {
  const runs: unknown[] = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  // Registered after fakeAws, so it answers seating requests first.
  await page.route('https://api.seatmap.test/seatings**', (route) => {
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

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click()

async function pick(page: Page, label: string, name: string) {
  await page.getByRole('combobox', { name: label }).fill(name)
  await page.getByRole('listbox', { name: label }).getByRole('option', { name }).dispatchEvent('pointerdown')
}

async function rule(page: Page, kind: 'Sit together' | 'Keep apart', a: string, b: string) {
  await page.getByRole('radio', { name: kind }).check()
  await pick(page, 'First guest', a)
  await pick(page, 'Second guest', b)
  await press(page, 'Add rule')
}

async function lock(page: Page, name: string, table: string) {
  await pick(page, 'Guest to lock', name)
  await page.getByLabel('Required table').selectOption(table)
  await press(page, 'Lock guest to table')
}

test('the video clash on the 396-guest sample is explained and fixed in one click by the real solver', async ({ page }) => {
  test.skip(!python, 'solver/.venv is not set up')
  test.setTimeout(120_000)
  await fakeAws(page)
  await realSeating(page)
  await page.goto('/')
  await page.getByLabel('Username').fill('judge')
  await page.getByLabel('Password', { exact: true }).fill('let-me-in')
  await press(page, 'Sign in')
  await press(page, 'Try the sample wedding')
  const step = (name: RegExp) => page.getByRole('navigation', { name: 'Event steps' }).getByRole('link', { name }).click()

  await step(/Rules/)
  await rule(page, 'Sit together', 'Isha Bhatt', 'Shanti Sharma')
  await rule(page, 'Keep apart', 'Isha Bhatt', 'Rohan Verma')
  await lock(page, 'Shanti Sharma', 'T03')
  await lock(page, 'Rohan Verma', 'T03')

  await step(/Seating/)
  await press(page, 'Generate seating')
  const card = page.getByRole('alert').filter({ hasText: 'These needs can’t all be met' })
  await expect(card).toContainText('Isha Bhatt must sit with Shanti Sharma', { timeout: 30_000 })
  await expect(card).toContainText('Isha Bhatt and Rohan Verma must sit apart')
  const fixes = page.getByRole('list', { name: 'Checked fixes' }).getByRole('button')
  await expect(fixes).toHaveCount(3)

  await press(page, 'Unlock Shanti Sharma from T03, then seat again')
  await expect(card).toHaveCount(0, { timeout: 30_000 })
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')
})
