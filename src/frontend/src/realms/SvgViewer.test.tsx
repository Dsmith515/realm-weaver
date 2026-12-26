import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SvgViewer } from './SvgViewer'

/** jsdom has no layout: give the frame and the map the sizes a browser would (a 1000×800 map in a 300×200 box). */
function sized(container: HTMLElement) {
  const frame = container.querySelector<HTMLElement>('.svg-viewer__frame')!
  const map = screen.getByTestId('realm-svg')
  Object.defineProperties(frame, { clientWidth: { value: 300 }, clientHeight: { value: 200 } })
  Object.defineProperties(map, { offsetWidth: { value: 1000 }, offsetHeight: { value: 800 } })
  return { frame, map }
}

/** The map's pan offset, from its transform (jsdom writes translate(0px, 0px) as translate(0px)). */
function offset(map: HTMLElement) {
  const [x = 0, y = 0] = (/translate\(([^)]*)\)/.exec(map.style.transform)?.[1] ?? '').split(',').map((n) => parseFloat(n) || 0)
  return { x, y }
}

function dragBy(frame: HTMLElement, dx: number, dy: number) {
  fireEvent.pointerDown(frame, { clientX: 500, clientY: 500, pointerId: 1 })
  fireEvent.pointerMove(frame, { clientX: 500 + dx, clientY: 500 + dy, pointerId: 1 })
  fireEvent.pointerUp(frame, { pointerId: 1 })
}

describe('SvgViewer', () => {
  it('brings a target to the middle of the frame once, so a redraw keeps the GM’s own panning', () => {
    const svg = '<svg><g data-event-id="E1"></g></svg>'
    const target = { id: 'E1' }
    const { container, rerender } = render(<SvgViewer svg={svg} />)
    const { frame, map } = sized(container)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this === frame ? new DOMRect(0, 0, 300, 200) : new DOMRect(500, 400, 20, 20)
    })

    rerender(<SvgViewer svg={svg} target={target} />)
    expect(offset(map)).toEqual({ x: -360, y: -310 })

    dragBy(frame, 50, 0)
    rerender(<SvgViewer svg={`${svg} `} target={target} />)
    expect(offset(map)).toEqual({ x: -310, y: -310 })
  })

  it('stops panning at the map’s edges, so the grid labels and the legend are as far as it goes', () => {
    const { container } = render(<SvgViewer svg="<svg></svg>" />)
    const { frame, map } = sized(container)

    // Past the top-left: the A… column and 1… row stay at the frame's edge.
    dragBy(frame, 150, 120)
    expect(offset(map)).toEqual({ x: 0, y: 0 })

    // Past the bottom-right: the map's far edge (and the legend under it) stops at the frame's edge.
    dragBy(frame, -5000, -5000)
    expect(offset(map)).toEqual({ x: -700, y: -600 })
  })

  it('lets a vertical swipe scroll the page once zoomed out to 65% or less', async () => {
    const user = userEvent.setup()
    const { container } = render(<SvgViewer svg="<svg></svg>" />)
    sized(container)
    const frame = container.querySelector('.svg-viewer__frame')!

    // At 100% the map takes every touch.
    expect(frame).toHaveClass('svg-viewer__frame--grabs-touch')
    await user.click(screen.getByRole('button', { name: 'Zoom out' })) // 80%
    expect(frame).toHaveClass('svg-viewer__frame--grabs-touch')
    await user.click(screen.getByRole('button', { name: 'Zoom out' })) // 64%
    expect(frame).not.toHaveClass('svg-viewer__frame--grabs-touch')
  })
})
