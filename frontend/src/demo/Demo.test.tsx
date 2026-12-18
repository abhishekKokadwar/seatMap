import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import Demo from './Demo'

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

describe('guided example', () => {
  it('runs the demo from first seating to a blocked replan', async () => {
    render(<Demo />)
    expect(screen.getByTestId('seated')).toHaveTextContent('0 / 396')

    await click('Generate seating')
    expect(screen.getByTestId('seated')).toHaveTextContent('396 / 396')
    expect(screen.getByTestId('available')).toHaveTextContent('4')

    await click('Publish v1')
    await click('Receive late RSVP')
    expect(screen.getByTestId('seated')).toHaveTextContent('396 / 400')

    await click('Replan')
    expect(screen.getByRole('heading', { name: '4 added · 1 existing guest moved' })).toBeInTheDocument()
    expect(screen.getByText('v1 Published')).toBeInTheDocument()
    expect(screen.getByText('v2 Preview')).toBeInTheDocument()
    expect(screen.getByTestId('seated')).toHaveTextContent('400 / 400')

    const map = screen.getByRole('img', { name: /Hall plan/ })
    expect(map).toHaveClass('reveal')
    await click('Show whole hall')
    expect(map).not.toHaveClass('reveal')
    await click('Publish v2')
    await click('Add wheelchair request')
    expect(screen.getByText('9 guests need a wheelchair space; the venue has 8.')).toBeInTheDocument()
    expect(screen.getByText('v2 Published')).toBeInTheDocument()
  })

  it('lets ushers search only the published plan', async () => {
    render(<Demo />)
    expect(screen.getByLabelText('Find a guest')).toBeDisabled()
    await click('Generate seating')
    expect(screen.getByLabelText('Find a guest')).toBeDisabled() // a draft is not visible to ushers
    await click('Publish v1')
    await userEvent.type(screen.getByLabelText('Find a guest'), 'Rohan Verma')
    expect(screen.getByText('Rohan Verma').closest('li')).toHaveTextContent('Rohan Verma T03')
  })
})
