import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ImportDialog } from './ImportDialog'

afterEach(() => {
  vi.unstubAllEnvs()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
})

it.each(['false', 'true'])('keeps local import available with Bedrock set to %s', flag => {
  vi.stubEnv('VITE_BEDROCK_IMPORT', flag)
  HTMLDialogElement.prototype.showModal = vi.fn()
  render(<ImportDialog existing={[]} onImport={vi.fn()} onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText(/One guest per line/), { target: { value: 'Maya Shah, Shah, wheelchair' } })
  expect(screen.getByText('Maya Shah')).toBeInTheDocument()
  expect(!!screen.queryByText('Read a photo of a list')).toBe(flag === 'true')
  expect(!!screen.queryByText('Tidy this text')).toBe(flag === 'true')
})

