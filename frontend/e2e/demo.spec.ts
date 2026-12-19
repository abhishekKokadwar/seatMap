import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Scenario } from '../src/demo/scenario'
import type { Assignment } from '../src/lib/event'

const scenario: Scenario = JSON.parse(
  await readFile(new URL('../src/demo/scenario.json', import.meta.url), 'utf8'),
)

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click()

/** Download the usher roster: the full published plan as ushers receive it. */
async function publishedRoster(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download published roster' }).click(),
  ])
  return { file: download.suggestedFilename(), csv: await readFile(await download.path(), 'utf8') }
}

function expectedRoster(assignment: Assignment) {
  const rows = scenario.guests
    .filter(({ id }) => id in assignment)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ id, name }) => `${name},${assignment[id]}`)
  return ['\uFEFFGuest,Table', ...rows].join('\n') + '\n'
}

test('replanning a late RSVP previews v2 without touching published v1', async ({ page }) => {
  await page.goto('/#/demo')
  await press(page, 'Generate seating')
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')
  await expect(page.getByTestId('available')).toHaveText('4')

  await press(page, 'Publish v1')
  const v1 = await publishedRoster(page)
  expect(v1.csv).toBe(expectedRoster(scenario.v1.assignment))
  expect(v1.file).toBe('seatmap-published-v1.csv')

  await press(page, 'Receive late RSVP')
  await expect(page.getByTestId('seated')).toHaveText('396 / 400')

  await press(page, 'Replan')
  await expect(page.getByText('Minimum moves proven')).toBeVisible()
  await expect(page.getByRole('heading', { name: '4 added · 1 existing guest moved' })).toBeVisible()
  await expect(page.getByTestId('seated')).toHaveText('400 / 400')
  await expect(page.locator('[data-table].changed')).toHaveCount(2)
  await expect(page.locator('[data-table="T03"]')).toHaveClass(/changed/)
  await expect(page.locator('[data-table="T12"]')).toHaveClass(/changed/)

  // A preview is not a publish: ushers still get exactly v1.
  await expect(page.getByText('v1 Published', { exact: true })).toBeVisible()
  expect(await publishedRoster(page)).toEqual(v1)

  await press(page, 'Publish v2')
  const v2 = await publishedRoster(page)
  expect(v2.file).toBe('seatmap-published-v2.csv')
  expect(v2.csv).toBe(expectedRoster(scenario.v2.assignment))
})

test('a blocked replan leaves the published plan exactly as it was', async ({ page }) => {
  await page.goto('/#/demo')
  for (const step of ['Generate seating', 'Publish v1', 'Receive late RSVP', 'Replan', 'Publish v2'])
    await press(page, step)
  const before = await publishedRoster(page)
  expect(before.csv).toBe(expectedRoster(scenario.v2.assignment))
  expect(before.csv.trim().split('\n')).toHaveLength(401) // header + 400 seated guests

  await press(page, 'Add wheelchair request')
  await expect(page.getByText('9 guests need a wheelchair space; the venue has 8.')).toBeVisible()
  await expect(page.getByText('Replan blocked · published plan protected')).toBeVisible()

  expect(await publishedRoster(page)).toEqual(before)
  await expect(page.getByText('v2 Published', { exact: true })).toBeVisible()
  await expect(page.getByText(/v3/)).toHaveCount(0)

  await page.getByLabel('Find a guest').fill('Harish Kapoor')
  await expect(page.getByText('No seated guest matches')).toBeVisible()
  await press(page, 'Add space and retry')
  await expect(page.getByText('v3 Preview', { exact: true })).toBeVisible()
  await expect(page.getByTestId('seated')).toHaveText('401 / 401')
  expect(await publishedRoster(page)).toEqual(before)
  await press(page, 'Publish v3')
  expect((await publishedRoster(page)).csv).toBe(expectedRoster({
    ...scenario.v2.assignment, [scenario.blocked_request]: scenario.recovery.table,
  }))
})

test('first reveal gives way to quick navigation and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#/demo')
  for (const label of ['Generate seating', 'Publish v1', 'Receive late RSVP', 'Replan']) await press(page, label)
  const arrow = page.locator('.move-path')
  await expect(arrow).toHaveCSS('animation-delay', '0.32s')
  const traveler = page.locator('.guest-traveler')
  const route = await traveler.evaluate(el => {
    const animation = el.getAnimations()[0]
    animation.pause()
    const { delay = 0, duration } = animation.effect!.getComputedTiming()
    function sample(progress: number, table: string) {
      animation.currentTime = delay + Number(duration) * progress
      const marker = el.querySelector('circle')!.getScreenCTM()!
      const target = document.querySelector<SVGGElement>(`[data-table="${table}"]`)!.getScreenCTM()!
      return Math.hypot(marker.e - target.e, marker.f - target.f)
    }
    return [sample(0, 'T03'), sample(0.5, 'T03'), sample(0.999, 'T12')]
  })
  expect(route[0]).toBeLessThan(1)
  expect(route[1]).toBeGreaterThan(5)
  expect(route[2]).toBeLessThan(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(traveler).toHaveCSS('animation-name', 'none')
  await expect(traveler).toHaveCSS('opacity', '0')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await press(page, 'Show whole hall')
  await expect(arrow).toHaveCSS('animation-delay', '0s')
  await expect(page.locator('.camera')).toHaveCSS('transition-duration', '0.18s')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(arrow).toHaveCSS('animation-duration', '0.001s')
  await expect(page.locator('.camera')).toHaveCSS('transition-duration', '0.001s')
})

test('fullscreen presentation survives replanning and browser exit preserves the preview', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/#/demo')
  await press(page, 'Present')
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  for (const label of ['Generate seating', 'Publish v1', 'Receive late RSVP', 'Replan']) await press(page, label)
  await expect(page.locator('svg.hall')).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('button', { name: 'Publish v2' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('present.png'), animations: 'disabled' })
  await page.evaluate(() => document.exitFullscreen())
  await expect(page.getByRole('button', { name: 'Present', exact: true })).toBeVisible()
  await expect(page.getByText('v2 Preview', { exact: true })).toBeVisible()
})

test('presentation overlays use the recorded roster and return to seating for the next step', async ({ page }) => {
  await page.goto('/#/demo')
  await press(page, 'Present')
  await press(page, 'Temperature')
  await expect(page.locator('[data-layer-label="Warm"]')).toHaveCount(15)
  await press(page, 'Generate seating')
  await expect(page.locator('svg.hall')).toHaveAttribute('data-overlay', 'seating')
  await press(page, 'Accessibility')
  await expect(page.locator('[data-wheelchair="occupied"]')).toHaveCount(8)
  await press(page, 'Publish v1')
  await expect(page.locator('svg.hall')).toHaveAttribute('data-overlay', 'seating')
  await press(page, 'Exit presentation')
})

test('fullscreen comparison shows the measured trade-offs and preserves the draft', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.goto('/#/demo')
  await press(page, 'Present')
  await press(page, 'Generate seating')
  const compare = page.getByRole('button', { name: 'Compare with simple planner' })
  await expect(compare).toBeInViewport({ ratio: 1 })
  await compare.click()
  const dialog = page.getByRole('dialog', { name: 'Simple planner vs SeatMap' })
  const { baseline, score } = scenario.v1
  if (!baseline) throw new Error('Missing simple planner score')
  for (const [label, key] of [
    ['Close pairs seated apart', 'close_apart'],
    ['Extra tables used by families', 'household_splits'],
    ['Weighted penalty', 'total'],
  ] as const) {
    const row = dialog.getByRole('row').filter({ hasText: label })
    await expect(row.getByRole('cell')).toHaveText([String(baseline[key]), String(score[key])])
    await expect(row).toBeInViewport({ ratio: 1 })
  }
  await page.screenshot({ path: test.info().outputPath('comparison.png') })
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await press(page, 'Publish v1')
  await expect(compare).toHaveCount(0)
})
