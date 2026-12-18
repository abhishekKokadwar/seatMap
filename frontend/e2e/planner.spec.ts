import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { fakeAws } from './fakeAws'

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click()
const step = (page: Page, name: RegExp) => page.getByRole('navigation', { name: 'Event steps' }).getByRole('link', { name }).click()

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel('Username').fill('judge')
  await page.getByLabel('Password', { exact: true }).fill('let-me-in')
  await press(page, 'Sign in')
  await expect(page.getByRole('heading', { name: 'Your events' })).toBeVisible()
}

test('a wrong password is explained and shows nothing', async ({ page }) => {
  await fakeAws(page)
  await page.goto('/')
  await page.getByLabel('Username').fill('judge')
  await page.getByLabel('Password', { exact: true }).fill('nope')
  await press(page, 'Sign in')
  await expect(page.getByRole('alert')).toHaveText('That username or password is not right.')
  await expect(page.getByRole('heading', { name: 'Your events' })).toHaveCount(0)
})

test('plan a wedding from an empty event to a saved seating', async ({ page }) => {
  await fakeAws(page)
  await signIn(page)

  await press(page, 'New event')
  await page.getByLabel('Event name').fill('Asha and Ravi')
  await page.getByLabel('Date').fill('2030-01-14')
  await page.getByLabel('Guests expected').fill('30')
  await press(page, 'Create event')

  // Hall: three tables, one of them warm with a wheelchair space.
  await expect(page.locator('[data-table]')).toHaveCount(3)
  await page.locator('[data-table="T01"]').click()
  await page.getByRole('switch', { name: /Warm/ }).check()
  await press(page, 'More: Wheelchair spaces at each')
  await expect(page.locator('[data-table="T01"]')).toHaveClass(/warm/)

  // Guests: one typed, two pasted.
  await page.getByRole('link', { name: 'Next: add guests' }).click()
  await page.getByLabel('Guest name').fill('Kamla Mehta')
  await page.getByLabel('Family', { exact: true }).fill('Mehta')
  await press(page, 'Add')
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Harish Kapoor, Kapoor, wheelchair\nRaj Mehta, Mehta')
  await press(page, 'Add 2 guests')
  await expect(page.getByRole('button', { name: 'Wheelchair: Harish Kapoor' })).toHaveAttribute('aria-pressed', 'true')

  // Rules
  await page.getByRole('link', { name: 'Next: seating rules' }).click()
  await page.getByRole('radio', { name: 'Keep apart' }).check()
  await page.getByLabel('First guest').fill('kamla')
  await page.keyboard.press('Enter')
  await page.getByLabel('Second guest').fill('raj')
  await page.keyboard.press('Enter')
  await press(page, 'Add rule')
  await expect(page.getByRole('list', { name: 'Rules' })).toContainText('Kamla Mehta stays apart from Raj Mehta')

  // Seating
  await page.getByRole('link', { name: 'Next: seating' }).click()
  await press(page, 'Generate seating')
  await expect(page.getByText('Everyone has a seat')).toBeVisible()
  await expect(page.getByTestId('seated')).toHaveText('3 / 3')
  await page.getByLabel('Guest name').fill('harish')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('list', { name: 'Guests at T01' })).toContainText('Harish Kapoor')

  // It is all still there after a reload.
  await expect(page.getByText('All changes saved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('seated')).toHaveText('3 / 3')

  await press(page, 'Publish plan')
  await expect(page.getByRole('region', { name: 'Published plan' }).getByText('Published v1')).toBeVisible()
  await step(page, /Guests/)
  await press(page, 'Wheelchair: Harish Kapoor')
  await expect(page.getByText('All changes saved')).toBeVisible()
  await step(page, /Seating/)
  await page.reload()
  await press(page, 'Replan & Compare')
  await expect(page.getByText('v2 Preview')).toBeVisible()
  await press(page, 'Wheelchair space available')
  await expect(page.getByText('1 of 3 tables match')).toBeVisible()
  await page.getByRole('radio', { name: 'Published' }).check()
  await expect(page.locator('.table.dimmed')).toHaveCount(3)
  await page.getByRole('radio', { name: 'Preview' }).check()
  await expect(page.getByText('1 of 3 tables match')).toBeVisible()
})

test('late RSVP on a phone adds guests directly to the preview and keeps v1 live', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await step(page, /Seating/)
  await press(page, 'Generate seating')
  await press(page, 'Publish plan')
  const live = page.getByRole('region', { name: 'Published plan' })
  await expect(live).toContainText('396 guests')
  await press(page, 'Late RSVP')
  await page.getByLabel(/One guest per line/).fill('Cancel Me')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')
  await press(page, 'Late RSVP')
  await page.getByLabel(/One guest per line/).fill('Late Guest, Kumar, warm\nLate Guest, Kumar, warm')
  await expect(page.getByText(/1 already on the list/)).toBeVisible()
  await press(page, 'Add & Compare')
  await expect(page.getByText('v2 Preview')).toBeVisible()
  await expect(page.getByTestId('seated')).toHaveText('397 / 397')
  await expect(live).toContainText('396 guests')
  await expect(live).toBeInViewport()
  await expect(page.getByRole('region', { name: 'Review changes' })).toContainText('Late Guest')
  await press(page, 'Discard preview')
  await expect(page.getByTestId('seated')).toHaveText('396 / 397')
})

test('an impossible change is explained and keeps the last plan', async ({ page }) => {
  await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await step(page, /Seating/)
  await press(page, 'Generate seating')
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')

  await step(page, /Guests/)
  await page.getByLabel('Search guests').fill('Kamla')
  await press(page, 'Wheelchair: Kamla Mehta (Nani)')
  await step(page, /Seating/)
  await expect(page.getByText(/changed since this plan was made/)).toBeVisible()
  await press(page, 'Generate again')
  await expect(page.getByRole('alert')).toContainText('9 guests need a wheelchair space; the venue has 8.')
  await expect(page.getByRole('alert')).toContainText('Your last seating plan is unchanged.')
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')
})

test('places per table, table groups and the sticky bar', async ({ page }) => {
  await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')

  await page.getByRole('textbox', { name: 'Places per table' }).fill('8')
  await page.keyboard.press('Enter')
  await expect(page.getByText('40 tables · 320 places')).toBeVisible()

  const entrance = page.getByRole('button', { name: /Nearest the entrance/ })
  await entrance.click()
  await expect(entrance).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /Nearest the stage/ })).toHaveAttribute('aria-pressed', 'false')
  await entrance.click()
  await expect(page.locator('[data-table][aria-pressed="true"]')).toHaveCount(0)

  // Scrolling the settings leaves the hall where it is, and the steps never leave the screen.
  await page.setViewportSize({ width: 1366, height: 680 })
  await entrance.click()
  await page.locator('#tables-title').hover()
  const hall = page.getByRole('heading', { name: 'Your hall' })
  const before = (await hall.boundingBox())!.y
  await page.mouse.wheel(0, 400)
  await expect.poll(() => page.locator('.panel').evaluate((el) => el.scrollTop)).toBeGreaterThan(100)
  expect((await hall.boundingBox())!.y).toBe(before)
  await step(page, /Guests/)
  await page.mouse.move(400, 600)
  await page.mouse.wheel(0, 3000)
  await expect(page.getByRole('navigation', { name: 'Event steps' })).toBeInViewport()
})

test('removing a guest can be undone', async ({ page }) => {
  await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await step(page, /Guests/)
  await press(page, 'Remove Aarav Agarwal')
  await expect(page.getByText('395 guests').first()).toBeVisible()
  await press(page, 'Undo')
  await expect(page.getByText('396 guests').first()).toBeVisible()
})

test('a change made elsewhere is never overwritten', async ({ page }) => {
  const { events } = await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await expect(page.getByText('All changes saved')).toBeVisible()
  const [stored] = events.values()
  stored.rev++
  stored.event = { ...stored.event, name: 'Renamed elsewhere' }

  await press(page, 'Fewer: Tables')
  await expect(page.getByText(/changed in another window/)).toBeVisible()
  expect(stored.event.tables).toHaveLength(40)
  await press(page, 'Load the latest version')
  await expect(page.getByRole('heading', { name: 'Renamed elsewhere' })).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 375, height: 800 } })
  test('every screen fits without sideways scrolling', async ({ page }) => {
    await fakeAws(page)
    await signIn(page)
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(await overflow()).toBe(0)
    await press(page, 'Try the sample wedding')
    for (const name of [/Hall/, /Guests/, /Rules/, /Seating/]) {
      await step(page, name)
      expect(await overflow(), String(name)).toBe(0)
      expect((await page.getByRole('heading', { level: 1 }).boundingBox())!.height).toBeLessThan(90)
    }
  })
})


for (const [device, width, height] of [['laptop', 1366, 768], ['phone', 390, 844]] as const) {
  test(`editing multiple tables on a ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeAws(page)
    await signIn(page)
    await press(page, 'Try the sample wedding')
    for (const id of ['T01', 'T02', 'T03', 'T04']) await page.locator(`[data-table="${id}"]`).click()
    const heading = page.getByRole('heading', { name: '4 tables selected' })
    const room = page.getByText('Room settings · 40 tables', { exact: true })
    if (device === 'phone') {
      await expect(heading).toBeHidden()
      const edit = page.getByRole('button', { name: '4 tables selected · Edit tables' })
      await expect(edit).toBeInViewport()
      await edit.click()
      await expect(heading).toBeFocused()
    }
    await expect(heading).toBeInViewport()
    await expect(page.getByRole('textbox', { name: 'Places per table' })).toBeHidden()
    await press(page, 'More: Seats at each')
    await room.click()
    await expect(page.getByRole('textbox', { name: 'Places per table' })).toBeVisible()
    await press(page, 'Clear')
    await expect(page.getByRole('heading', { name: 'Room', exact: true })).toBeVisible()
  })
}

test('published v1 survives reload and four later confirmations', async ({ page }) => {
  test.setTimeout(60000)
  let original: Record<string, string> = {}
  let timeout = true
  await fakeAws(page, ({ guests, repair, baseVersion }, result) => {
    const seats = result.assignment
    if (!seats) return result
    // Put the last four openings at T12 in this browser fixture.
    for (const id in seats) {
      if (seats[id] === 'T40') seats[id] = 'T12'
      else if (seats[id] === 'T12') seats[id] = 'T40'
    }
    if (!repair) original = { ...seats }
    if (repair && baseVersion === 1) {
      if (timeout) {
        timeout = false
        return { status: 'unknown', messages: ['Solver timed out.'] }
      }
      const arrivals = guests.filter((g) => !original[g.id])
      Object.assign(seats, original)
      for (const g of arrivals) seats[g.id] = 'T12'
      const moved = guests.find((g) => seats[g.id] === 'T03' && !g.wheelchair)!
      seats[moved.id] = 'T12'
      seats[arrivals[0].id] = 'T03'
    }
    return result
  })
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await step(page, /Seating/)
  await expect(page.getByRole('button', { name: 'Publish plan' })).toBeDisabled()
  const filters = page.getByRole('group', { name: 'Filter tables' })
  const allTables = page.locator('[data-table]')
  await filters.getByRole('button', { name: 'Warm' }).click()
  await expect(page.getByText('15 of 40 tables match')).toBeVisible()
  await filters.getByRole('button', { name: 'Wheelchair space available' }).click()
  await expect(page.getByText('8 of 40 tables match')).toBeVisible()
  await expect(allTables).toHaveCount(40)
  await expect(page.locator('.table.dimmed')).toHaveCount(32)
  await filters.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('.table.dimmed')).toHaveCount(0)
  await press(page, 'Generate seating')
  await press(page, 'Publish plan')
  await expect(page.getByText('Published v1 · 396 guests')).toBeVisible()
  const roster = async (version = 1) => {
    const downloaded = page.waitForEvent('download')
    await press(page, 'Download published roster')
    const file = await downloaded
    expect(file.suggestedFilename()).toBe(`seatmap-published-v${version}.csv`)
    return readFile(await file.path(), 'utf8')
  }
  const first = await roster()
  expect(first.trim().split('\n')).toHaveLength(397)
  await page.reload()
  expect(await roster()).toBe(first)
  const live = page.getByRole('region', { name: 'Published plan' })
  await expect(live).toContainText('Live for ushers')
  await press(page, 'Late RSVP')
  await page.getByLabel(/One guest per line/).fill('Late One\nLate Two\nLate Three\nLate Four')
  await press(page, 'Add 4 guests')
  await expect(page.getByTestId('seated')).toHaveText('396 / 400')
  await expect(page.getByText('All changes saved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('seated')).toHaveText('396 / 400')
  expect(await roster()).toBe(first)
  await page.getByLabel('Find a published guest').fill('Late Four')
  await expect(page.getByText('No matching published guest.')).toBeVisible()
  await page.getByLabel('Find a published guest').fill('Nani')
  await expect(page.getByRole('region', { name: 'Usher roster' })).toContainText(/Nani\).*T[0-9]+/)

  await press(page, 'Replan & Compare')
  await expect(page.getByRole('alert')).toContainText('Solver timed out.')
  await press(page, 'Retry')
  await expect(page.getByText('v2 Preview')).toBeVisible()
  const publishedMap = page.getByRole('region', { name: 'Published map' })
  const previewMap = page.getByRole('region', { name: 'Preview map' })
  await expect(publishedMap).toContainText('Live for ushers')
  await expect(previewMap).toContainText('Awaiting publication')
  const camera = (map: typeof previewMap) => map.locator('.camera').evaluate((el) => el.getAttribute('style'))
  const movedGuestRow = page.getByRole('region', { name: 'Review changes' }).getByRole('button', { name: /T03.*T12/ })
  await movedGuestRow.click()
  await expect(publishedMap.locator('.table.inspected')).toHaveCount(2)
  await expect(previewMap.locator('.table.inspected')).toHaveCount(2)
  const focusedCamera = await camera(publishedMap)
  expect(focusedCamera).toBe(await camera(previewMap))
  await press(page, 'Show whole hall')
  expect(await camera(publishedMap)).not.toBe(focusedCamera)
  expect(await camera(publishedMap)).toBe(await camera(previewMap))
  await press(page, 'Zoom to changes')
  await movedGuestRow.click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(publishedMap).toHaveCount(0)
  await expect(previewMap).toBeVisible()
  await page.setViewportSize({ width: 1600, height: 1000 })
  await expect(publishedMap).toBeVisible()
  await page.getByRole('radio', { name: 'Preview', exact: true }).check()
  const review = page.getByRole('region', { name: 'Review changes' })
  await expect(review).toContainText('4 added · 1 existing guest moved')
  await expect(review).toContainText('T03 → T12')
  await press(page, 'Show whole hall')
  await press(page, 'Zoom to changes')
  const search = page.getByRole('combobox', { name: 'Guest name' })
  await search.fill('Late One')
  await page.getByRole('option', { name: 'Late One' }).click()
  const locatedTable = page.locator('[data-table="T03"]')
  await expect(locatedTable).toHaveClass(/located/)
  await expect(page.getByRole('list', { name: 'Guests at T03' }).locator('li.found')).toHaveText('Late One')
  await press(page, 'Show T03 on map')
  await expect(locatedTable).toBeFocused()
  await expect(locatedTable).toBeInViewport()
  await expect(locatedTable).toHaveClass(/located/)

  const move = review.getByRole('button', { name: /T03 → T12/ })
  const movedGuest = await move.locator('strong').innerText()
  await move.click()
  await expect(move).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.table.inspected')).toHaveCount(2)
  await expect(page.locator('[data-table="T03"]')).toHaveClass(/inspected/)
  await expect(page.locator('[data-table="T12"]')).toHaveClass(/inspected/)
  await expect(page.getByRole('list', { name: 'Guests at T12' }).locator('li.found')).toContainText(movedGuest)
  await page.getByRole('radio', { name: 'Published' }).check()
  await expect(page.getByRole('heading', { name: 'v1 Published' })).toBeVisible()
  await expect(page.getByTestId('seated')).toHaveText('396 / 396')
  await expect(page.locator('.table.inspected')).toHaveCount(2)
  await filters.getByRole('button', { name: 'Open seats' }).click()
  await expect(page.getByText('1 of 40 tables match')).toBeVisible()
  await expect(page.locator('[data-table="T12"]')).not.toHaveClass(/dimmed/)
  await expect(page.locator('[data-table="T03"]')).toHaveClass(/dimmed/)
  await expect(page.getByRole('list', { name: 'Guests at T03' }).locator('li.found')).toContainText(movedGuest)
  expect(await roster()).toBe(first)
  await page.getByRole('radio', { name: 'Preview' }).check()
  await expect(page.getByTestId('seated')).toHaveText('400 / 400')
  await expect(page.getByText('No tables match.', { exact: false })).toBeVisible()
  await expect(page.locator('.table.dimmed')).toHaveCount(40)
  await expect(allTables).toHaveCount(40)
  await filters.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.locator('.table.dimmed')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Guests at T12' }).locator('li.found')).toContainText(movedGuest)
  expect(await roster()).toBe(first)
  await press(page, 'Discard preview')
  await expect(page.getByTestId('seated')).toHaveText('396 / 400')
  await expect(page.getByText('All changes saved')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('seated')).toHaveText('396 / 400')
  expect(await roster()).toBe(first)
  await press(page, 'Replan & Compare')
  await press(page, 'Publish v2')
  await expect(page.getByText('Published v2 · 400 guests')).toBeVisible()
  const second = await roster(2)
  expect(second.trim().split('\n')).toHaveLength(401)
  await page.reload()
  await expect(review).toBeHidden()
  expect(await roster(2)).toBe(second)
  await step(page, /Guests/)
  await page.getByLabel('Search guests').fill('Kamla')
  await press(page, 'Wheelchair: Kamla Mehta (Nani)')
  await step(page, /Seating/)
  await press(page, 'Replan & Compare')
  await expect(page.getByRole('alert')).toContainText('9 guests need a wheelchair space; the venue has 8.')
  await expect(page.getByRole('alert')).toContainText('Check the wheelchair spaces')
  await expect(page.getByRole('button', { name: 'Publish v3' })).toBeHidden()
  expect(await roster(2)).toBe(second)
})

test('table locks persist through reload, generation and repair', async ({ page }) => {
  await fakeAws(page)
  await signIn(page)
  await press(page, 'Try the sample wedding')
  await step(page, /Rules/)
  const choose = async (table: string, action: string) => {
    await page.getByLabel('Guest to lock').fill('Kamla')
    await page.keyboard.press('Enter')
    await page.getByLabel('Required table').selectOption(table)
    await press(page, action)
    await expect(page.getByText('All changes saved')).toBeVisible()
  }
  await choose('T12', 'Lock guest to table')
  await page.reload()
  await expect(page.getByRole('list', { name: 'Table locks' })).toContainText('must sit at T12')
  await step(page, /Hall/)
  await expect(page.getByText(/T12 has a table lock/)).toBeVisible()
  await step(page, /Seating/)
  await press(page, 'Generate seating')
  const lookup = async (table: string) => {
    await page.getByRole('combobox', { name: 'Guest name' }).fill('Kamla')
    await page.keyboard.press('Enter')
    const roster = page.getByRole('list', { name: 'Guests at ' + table })
    await expect(roster.locator('li.found')).toContainText('Kamla')
    await expect(roster.getByRole('img', { name: 'Locked to this table' })).toBeVisible()
  }
  await lookup('T12')
  await press(page, 'Publish plan')
  await expect(page.getByRole('region', { name: 'Published plan' }).getByText('Published v1')).toBeVisible()
  await step(page, /Rules/)
  await choose('T15', 'Change table lock')
  await step(page, /Seating/)
  await expect(page.getByText(/changed since this plan was made/)).toBeVisible()
  await press(page, 'Replan & Compare')
  await expect(page.getByText('v2 Preview')).toBeVisible()
  await lookup('T15')
  await step(page, /Rules/)
  await press(page, /Unlock Kamla/)
  await expect(page.getByRole('list', { name: 'Table locks' })).toBeHidden()
  await press(page, 'Undo')
  await expect(page.getByRole('list', { name: 'Table locks' })).toContainText('must sit at T15')
})
