import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { FilterBar } from './FilterBar'

describe('FilterBar', () => {
  it('folds the filters behind a button that counts the ones set', async () => {
    const user = userEvent.setup()
    render(
      <FilterBar search={<input aria-label="Search" />} active={2} actions={<button type="button">New</button>}>
        <select aria-label="Kind" />
      </FilterBar>,
    )

    const toggle = screen.getByRole('button', { name: 'Filters (2)' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toContainElement(screen.getByRole('combobox', { name: 'Kind' }))

    await user.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('search')).toHaveClass('filters--open')
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument()
  })

  it('says just Filters when none are set', () => {
    render(
      <FilterBar search={<input aria-label="Search" />}>
        <select aria-label="Kind" />
      </FilterBar>,
    )

    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument()
  })
})
