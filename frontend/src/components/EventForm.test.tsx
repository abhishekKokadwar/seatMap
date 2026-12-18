import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { EventForm } from './EventForm'

it('explains invalid entries on blur and removes errors after correction', async () => {
  // jsdom lacks native modal presentation. Playwright exercises the real dialog.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true }
  }
  const user = userEvent.setup()
  const submit = vi.fn()
  render(<EventForm title="Wedding" action="Create" askGuests onClose={vi.fn()} onSubmit={submit} />)
  const name = screen.getByLabelText('Event name')
  await user.type(name, '   ')
  await user.tab()
  expect(name).toHaveAccessibleDescription(/Enter an event name/)
  await user.type(name, 'Wedding')
  const count = screen.getByLabelText('Guests expected')
  await user.clear(count)
  await user.type(count, '1001')
  await user.tab()
  expect(count).toHaveAccessibleDescription(/whole number/)
  await user.clear(count)
  await user.type(count, '400')
  expect(count).toHaveAttribute('aria-invalid', 'false')
  expect(name).toHaveAttribute('aria-invalid', 'false')
  expect(screen.getByLabelText('Date')).toHaveAccessibleDescription(/complete date/)
  await user.click(screen.getByRole('button', { name: 'Create' }))
  expect(submit).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Date')).toHaveFocus()
})
