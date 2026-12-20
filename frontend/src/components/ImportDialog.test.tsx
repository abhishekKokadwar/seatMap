import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ImportDialog } from './ImportDialog'

afterEach(() => {
  vi.unstubAllEnvs()
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
})

it.each(['false', 'true'])('keeps local import available with Bedrock set to %s', flag => {
  vi.stubEnv('VITE_BEDROCK_IMPORT', flag)
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  render(<ImportDialog existing={[]} onImport={vi.fn()} onClose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText(/One guest per line/), { target: { value: 'Maya Shah, Shah, wheelchair' } })
  expect(screen.getByText('Maya Shah')).toBeInTheDocument()
  expect(!!screen.queryByText('Read a photo of a list')).toBe(flag === 'true')
  expect(!!screen.queryByText('Tidy this text')).toBe(flag === 'true')
})

it('blocks both RSVP actions until row errors are corrected and unrecognized needs reviewed', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  const compare = vi.fn()
  render(<ImportDialog existing={[]} onImport={vi.fn()} onClose={vi.fn()} rsvp={{ tables: [], version: 1, compare }} />)
  const source = screen.getByLabelText(/One guest per line/)
  fireEvent.change(source, { target: { value: 'Name,Family,Needs\nMeera,Shah,no wheelchair\n,Patel,warm' } })
  expect(screen.getByRole('alert')).toHaveTextContent('Row 3 needs a guest name')
  expect(screen.getByText('Add 1 guest')).toBeDisabled()
  const action = screen.getByText('Add & Compare')
  expect(action).toBeDisabled()
  fireEvent.change(source, { target: { value: 'Meera,Shah,window seat' } })
  expect(action).toBeDisabled()
  fireEvent.click(screen.getByLabelText('Leave out the unrecognized needs'))
  expect(action).toBeEnabled()
  fireEvent.change(source, { target: { value: 'Meera,Shah,step-free and warm' } })
  fireEvent.click(action)
  expect(compare).toHaveBeenCalledWith([expect.objectContaining({ needs_accessible: true, needs_warm: true })], [])
})
