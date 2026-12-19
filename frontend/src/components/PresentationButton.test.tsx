import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { PresentationButton } from './PresentationButton'

it('keeps presentation available without fullscreen and exits with Escape', async () => {
  const user = userEvent.setup()
  render(<PresentationButton />)
  const button = screen.getByRole('button', { name: 'Present' })
  await user.click(button)
  expect(button).toHaveAttribute('aria-pressed', 'true')
  await user.keyboard('{Escape}')
  expect(button).toHaveAttribute('aria-pressed', 'false')
  expect(button).toHaveFocus()
})

it('keeps windowed presentation when the browser rejects fullscreen', async () => {
  const user = userEvent.setup()
  const root = document.documentElement
  const request = vi.fn().mockRejectedValue(new Error('Blocked'))
  Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true })
  Object.defineProperty(root, 'requestFullscreen', { configurable: true, value: request })
  try {
    render(<PresentationButton />)
    await user.click(screen.getByRole('button', { name: 'Present' }))
    expect(request).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: 'Exit presentation' }))
    expect(screen.getByRole('button', { name: 'Present' })).toHaveAttribute('aria-pressed', 'false')
  } finally {
    Reflect.deleteProperty(document, 'fullscreenEnabled')
    Reflect.deleteProperty(root, 'requestFullscreen')
  }
})
