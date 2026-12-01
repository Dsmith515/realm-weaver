import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScrollRegion } from './ScrollRegion'

/** jsdom has no layout: scroll the box by hand and say how tall it is. */
function scrollBox(box: HTMLElement, top: number, height = 200) {
  Object.defineProperty(box, 'clientHeight', { value: height, configurable: true })
  box.scrollTop = top
  fireEvent.scroll(box)
}

describe('ScrollRegion', () => {
  it('offers a way back to the top once scrolled past its own height', async () => {
    const user = userEvent.setup()
    const { container } = render(<ScrollRegion resetKey="1">rows</ScrollRegion>)
    const box = container.querySelector<HTMLElement>('.scroll-region')!
    const scrollTo = vi.fn()
    box.scrollTo = scrollTo as unknown as HTMLElement['scrollTo']

    scrollBox(box, 150)
    expect(screen.queryByRole('button', { name: 'Back to the top of the list' })).not.toBeInTheDocument()

    scrollBox(box, 450)
    await user.click(screen.getByRole('button', { name: 'Back to the top of the list' }))

    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
  })

  it('starts again at the first row when the page or filters change', () => {
    const { container, rerender } = render(<ScrollRegion resetKey="page 1">rows</ScrollRegion>)
    const box = container.querySelector<HTMLElement>('.scroll-region')!
    scrollBox(box, 900)

    rerender(<ScrollRegion resetKey="page 2">rows</ScrollRegion>)

    expect(box.scrollTop).toBe(0)
  })

  it('brings the list’s top back into view when the page scrolls instead of the box (a short screen)', () => {
    const { container, rerender } = render(<ScrollRegion resetKey="page 1">rows</ScrollRegion>)
    const frame = container.querySelector<HTMLElement>('.scroll-frame')!
    const scrollIntoView = vi.fn()
    frame.scrollIntoView = scrollIntoView
    frame.getBoundingClientRect = () => ({ top: -800 }) as DOMRect

    rerender(<ScrollRegion resetKey="page 2">rows</ScrollRegion>)

    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  })
})
