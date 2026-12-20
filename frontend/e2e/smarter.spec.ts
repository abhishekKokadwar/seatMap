import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { fakeAws } from './fakeAws'

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).click()

async function newEventWithGuests(page: Page) {
  await page.goto('/')
  await page.getByLabel('Username').fill('judge')
  await page.getByLabel('Password', { exact: true }).fill('let-me-in')
  await press(page, 'Sign in')
  await press(page, 'New event')
  await page.getByLabel('Event name').fill('Asha and Ravi')
  await page.getByLabel('Date').fill('2030-01-14')
  await page.getByLabel('Guests expected').fill('20')
  await press(page, 'Create event')
  await page.getByRole('link', { name: 'Next: add guests' }).click()
}

// A 1x1 PNG is enough: the fake reads every photo as the same two guests.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('a photographed list is read on AWS and reviewed before anything is added', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel('Read a photo of a list').setInputFiles({ name: 'list.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByLabel(/One guest per line/)).toHaveValue('Savitri Sharma, Sharma, wheelchair\nShanti Sharma, Sharma, no draught')
  await expect(page.getByText('Please check: The last line is smudged.')).toBeVisible()
  await expect(page.getByRole('heading', { name: '2 new guests found' })).toBeVisible()
  await press(page, 'Add 2 guests')
  await expect(page.getByRole('button', { name: 'Wheelchair: Savitri Sharma' })).toHaveAttribute('aria-pressed', 'true')
})

test('messy pasted text can be tidied into one guest per line', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Kamla Mehta, Raj Mehta')
  await press(page, 'Tidy this text')
  await expect(page.getByLabel(/One guest per line/)).toHaveValue('Kamla Mehta, \nRaj Mehta, ')
  await expect(page.getByRole('heading', { name: '2 new guests found' })).toBeVisible()
})

test('who knows whom is saved and sent to the solver', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Kamla Mehta, Mehta\nRavi Iyer, Iyer')
  await press(page, 'Add 2 guests')
  await page.getByRole('link', { name: 'Next: seating rules' }).click()
  await page.getByRole('radio', { name: 'Close' }).check()
  await page.getByLabel('One guest').fill('kamla')
  await page.keyboard.press('Enter')
  await page.getByLabel('Other guest').fill('ravi')
  await page.keyboard.press('Enter')
  await press(page, 'Add pair')
  await expect(page.getByRole('list', { name: 'Who knows whom' })).toContainText('Kamla Mehta is close to Ravi Iyer')
  await expect(page.getByText('Nobody alone')).toBeVisible()

  const sent = page.waitForRequest((r) => r.url().endsWith('/seatings') && r.method() === 'POST')
  await page.getByRole('link', { name: 'Next: seating' }).click()
  await press(page, /Generate seating/)
  expect((await sent).postDataJSON().relations).toEqual([
    expect.objectContaining({ kind: 'close' }),
  ])
})

test('same-name guests keep distinct needs after explicit review', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  const rows = page.getByLabel(/One guest per line/)
  await rows.fill('Raj, Mehta\nRaj, Mehta, wheelchair')
  const confirm = page.getByLabel('Keep all repeated names as separate guests')
  const add = page.getByRole('button', { name: 'Add 2 guests' })
  await expect(add).toBeDisabled()
  await confirm.check()
  await rows.fill('Raj, Mehta, warm\nRaj, Mehta, wheelchair')
  await expect(confirm).not.toBeChecked()
  await confirm.check()
  await add.click()
  const seats = page.getByRole('button', { name: 'Wheelchair: Raj' })
  await expect(seats).toHaveCount(2)
  await expect(seats.nth(0)).toHaveAttribute('aria-pressed', 'false')
  await expect(seats.nth(1)).toHaveAttribute('aria-pressed', 'true')
})

test('CSV upload validates rows, summarizes 396 guests and saves their needs', async ({ page }) => {
  const { events } = await fakeAws(page)
  await page.setViewportSize({ width: 1366, height: 768 })
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  const dialog = page.getByRole('dialog')
  const upload = (csv: string) => dialog.locator('input[accept*="csv"]').setInputFiles({
    name: 'wedding.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  })
  await upload('Name,Family,Needs\nMeera,Shah,no wheelchair\n,Patel,warm')
  await expect(dialog.getByRole('alert')).toContainText('Row 3 needs a guest name')
  await expect(dialog.getByRole('button', { name: 'Add 1 guest' })).toBeDisabled()
  const file = page.waitForEvent('download')
  await dialog.getByText('Download CSV template').click()
  const header = (await readFile(await (await file).path(), 'utf8')).trim()
  const rows = Array.from({ length: 396 }, (_, i) => [
    i === 0 ? '"Shah, Meera"' : 'Guest ' + i, 'Family ' + Math.floor(i / 4),
    i < 8, i === 1, i === 2, i === 3, i % 2,
  ].join(','))
  await upload([header, ...rows].join('\r\n'))
  await expect(dialog.getByRole('heading', { name: '396 new guests found' })).toBeVisible()
  await expect(dialog.locator('dd')).toHaveText(['99', '8', '1', '1', '1', '198'])
  await expect(dialog.getByRole('heading', { name: 'Paste or upload guests' })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('button', { name: 'Add 396 guests' })).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: test.info().outputPath('csv.png') })
  await press(page, 'Review all 396 guests')
  await expect(dialog.getByText('Guest 395', { exact: true })).toHaveCount(1)
  await press(page, 'Add 396 guests')
  await expect(page.getByText('All changes saved')).toBeVisible()
  await page.reload()
  await expect(page.getByText('396 of 396 guests shown')).toBeVisible()
  const guests = [...events.values()][0].event.guests
  expect(new Set(guests.map(g => g.id)).size).toBe(396)
  expect(guests[0]).toMatchObject({ name: 'Shah, Meera', wheelchair: true })
  expect(guests.filter(g => g.prefers_warm)).toHaveLength(198)
})

test('saved Gemini extraction can be reviewed without using inference quota', async ({ page }) => {
  await fakeAws(page)
  const calls: string[] = []
  page.on('request', request => {
    if (/generativelanguage|\/imports/.test(request.url())) calls.push(request.url())
  })
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await press(page, 'Try a saved Gemini example')
  await expect(page.getByText('Saved Gemini example', { exact: true })).toBeVisible()
  await expect(page.getByText('4 new guests found')).toBeVisible()
  await expect(page.locator('.import-counts dd')).toHaveText(['1', '1', '1', '1', '1', '1'])
  await press(page, 'Add 4 guests')
  await expect(page.getByRole('button', { name: 'Wheelchair: Mira Shah' })).toHaveAttribute('aria-pressed', 'true')
  expect(calls).toEqual([])
})

test('a spoken or typed sentence becomes guests and rules, reviewed before adding', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Meera Shah, Shah\nRohan Gill, Gill')
  await press(page, 'Add 2 guests')

  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Dadi needs a wheelchair and must sit with Meera. Keep Vikram away from Rohan.')
  const sent = page.waitForRequest((r) => r.url().endsWith('/imports') && r.method() === 'POST')
  await press(page, 'Tidy this text')
  expect((await sent).postDataJSON().known).toEqual(expect.arrayContaining(['Meera Shah', 'Rohan Gill']))

  const found = page.getByRole('list', { name: 'Rules and wishes found' })
  await expect(found).toContainText('Dadi must sit with Meera Shah · rule')
  await expect(found).toContainText('Vikram Chopra must be kept apart from Rohan Gill · rule')
  await expect(found).toContainText('Vikram Chopra knows Dadi · wish')
  await expect(page.getByText("Please check: What is Dadi's name?")).toBeVisible()
  await press(page, 'Leave out: Vikram Chopra knows Dadi')
  await expect(found).not.toContainText('knows')
  await press(page, 'Add 2 guests')

  await page.getByRole('link', { name: 'Next: seating rules' }).click()
  const rules = page.getByRole('list', { name: 'Rules' })
  await expect(rules).toContainText('Dadi')
  await expect(rules).toContainText('Meera Shah')
  await expect(rules).toContainText('Vikram Chopra')
  await expect(rules.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByRole('list', { name: 'Who knows whom' })).toHaveCount(0)
})

test('a rule clash comes with checked fixes that apply in one click', async ({ page }) => {
  await fakeAws(page, (input, result) =>
    input.apart.length
      ? {
          status: 'infeasible',
          messages: [
            'These rules can’t all hold together: Vikram Chopra and Rohan Gill must sit apart; Vikram Chopra is locked to T01.',
            'Fix: allow Vikram Chopra and Rohan Gill at the same table.',
          ],
          fixes: [{ rule: `apart:${input.apart[0][0]}:${input.apart[0][1]}`, text: 'allow Vikram Chopra and Rohan Gill at the same table' }],
        }
      : result,
  )
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Meera Shah, Shah\nRohan Gill, Gill')
  await press(page, 'Add 2 guests')
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Dadi needs a wheelchair and must sit with Meera. Keep Vikram away from Rohan.')
  await press(page, 'Tidy this text')
  await press(page, 'Add 2 guests')
  await page.getByRole('link', { name: 'Next: seating rules' }).click()
  await page.getByRole('link', { name: 'Next: seating' }).click()
  await press(page, /Generate seating/)

  const card = page.getByRole('alert').filter({ hasText: 'These needs can’t all be met' })
  await expect(card).toContainText('Vikram Chopra and Rohan Gill must sit apart')
  await expect(card).not.toContainText('Fix: allow') // shown as a button instead
  const sent = page.waitForRequest((r) => r.url().endsWith('/seatings') && r.method() === 'POST')
  await press(page, 'Allow Vikram Chopra and Rohan Gill at the same table, then seat again')
  expect((await sent).postDataJSON().apart).toEqual([])
  await expect(card).toHaveCount(0)
  await page.getByRole('link', { name: /Rules/ }).first().click()
  await expect(page.getByRole('list', { name: 'Rules' }).getByRole('listitem')).toHaveCount(1)
})

test('the daily reading allowance is explained, not shown as an outage', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('one list too many')
  await press(page, 'Tidy this text')
  await expect(page.getByRole('alert')).toHaveText('You have read 30 lists today. Type the rest in, or try tomorrow.')
  await expect(page.getByLabel(/One guest per line/)).toHaveValue('one list too many')
})

test('Late RSVP sends reviewed rules and wishes to the first repair', async ({ page }) => {
  await fakeAws(page)
  await newEventWithGuests(page)
  await press(page, 'Paste or upload a list')
  await page.getByLabel(/One guest per line/).fill('Meera Shah, Shah\nRohan Gill, Gill')
  await press(page, 'Add 2 guests')
  await page.getByRole('link', { name: /Seating.*Not generated/i }).click()
  await press(page, 'Generate seating')
  await press(page, 'Publish plan')
  await press(page, 'Late RSVP')
  await page.getByLabel(/One guest per line/).fill('Dadi and Vikram Chopra')
  await press(page, 'Tidy this text')
  await expect(page.getByRole('list', { name: 'Rules and wishes found' })).toContainText('Dadi must sit with Meera Shah')
  const repair = page.waitForRequest(r => r.url().endsWith('/seatings') && r.method() === 'POST')
  await press(page, 'Add & Compare')
  const body = (await repair).postDataJSON()
  const id = (name: string) => body.guests.find((g: { name: string }) => g.name === name).id
  expect(body.repair).toBe(true)
  expect(body.together).toEqual([[id('Dadi'), id('Meera Shah')]])
  expect(body.apart).toEqual([[id('Vikram Chopra'), id('Rohan Gill')]])
  expect(body.relations).toEqual([{ a: id('Vikram Chopra'), b: id('Dadi'), kind: 'knows' }])
})
