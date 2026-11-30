import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

describe('Modal', () => {
  it('puts the title and the close button in a header bar above the scrolling body', async () => {
    const onClose = vi.fn()
    render(
      <Modal title="Supplies" onClose={onClose}>
        <p>Body text</p>
      </Modal>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Supplies' })
    const bar = within(dialog).getByRole('banner')
    expect(within(bar).getByRole('heading', { level: 2, name: 'Supplies' })).toBeInTheDocument()
    expect(within(bar).queryByText('Body text')).not.toBeInTheDocument()

    await userEvent.setup().click(within(bar).getByRole('button', { name: 'Close dialog' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('shows a custom heading while keeping the title as the accessible name', () => {
    render(
      <Modal title="Assign Mossgreen Thread" heading="Give Mossgreen Thread to" onClose={() => {}}>
        <p>Body text</p>
      </Modal>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Assign Mossgreen Thread' })
    expect(within(dialog).getByRole('heading', { level: 2, name: 'Give Mossgreen Thread to' })).toBeInTheDocument()
  })
})
