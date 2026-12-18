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
