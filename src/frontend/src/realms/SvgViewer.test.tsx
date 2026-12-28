import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SvgViewer } from './SvgViewer'

// jsdom has no layout, so these are the sizes a browser would give: a 1000×800 map in a 558×300 frame. The zoom buttons'
// strip takes 58px, so the map fits at 50%.
const frameSize = { width: 558, height: 300 }
const mapSize = { width: 1000, height: 800 }
const isMap = (e: HTMLElement) => e.classList.contains('svg-viewer__content') && e.innerHTML !== ''

beforeEach(() => {
  Object.assign(frameSize, { width: 558, height: 300 })
  Object.assign(mapSize, { width: 1000, height: 800 })
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => frameSize.width)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => frameSize.height)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return isMap(this) ? mapSize.width : 0
  })
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return isMap(this) ? mapSize.height : 0
  })
})
afterEach(() => vi.useRealTimers())

const map = () => screen.getByTestId('realm-svg')
const frame = () => screen.getByRole('group', { name: 'Map' })

/** The map's place and zoom, from its transform (jsdom writes translate(0px, 0px) as translate(0px)). */
function view() {
  const { transform } = map().style
  const [x = 0, y = 0] = (/translate\(([^)]*)\)/.exec(transform)?.[1] ?? '').split(',').map((n) => parseFloat(n) || 0)
  return { x, y, scale: Number(/scale\(([^)]*)\)/.exec(transform)?.[1]) }
}

/** The spot of the map (in its own pixels) that shows at a point of the frame. */
function spotAt(x: number, y: number) {
  const v = view()
  return { x: (x - v.x) / v.scale, y: (y - v.y) / v.scale }
}

function expectSameSpot(a: { x: number; y: number }, b: { x: number; y: number }) {
  expect(a.x).toBeCloseTo(b.x, 1)
  expect(a.y).toBeCloseTo(b.y, 1)
}

const mouse = { pointerId: 1, pointerType: 'mouse', isPrimary: true }

function dragBy(dx: number, dy: number) {
  fireEvent.pointerDown(frame(), { ...mouse, clientX: 200, clientY: 200 })
  fireEvent.pointerMove(frame(), { ...mouse, clientX: 200 + dx, clientY: 200 + dy })
  fireEvent.pointerUp(frame(), mouse)
  // The browser ends every press on one element with a click.
  fireEvent.click(frame(), { clientX: 200 + dx, clientY: 200 + dy })
}

const fingers = (...points: [number, number][]) => ({ touches: points.map(([clientX, clientY], identifier) => ({ identifier, clientX, clientY, target: frame() })) })
const zoomIn = () => fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))

describe('SvgViewer', () => {
  it('fits the map’s width beside the zoom buttons at first, and again on Reset', async () => {
    const user = userEvent.setup()
    render(<SvgViewer svg="<svg></svg>" />)
    expect(view()).toEqual({ x: 0, y: 8, scale: 0.5 })
    expect(screen.getByText('50%')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(view().scale).toBeCloseTo(0.625)
    await user.click(screen.getByRole('button', { name: 'Reset view' }))
    expect(view()).toEqual({ x: 0, y: 8, scale: 0.5 })
  })

  it('centres a map smaller than the frame and never enlarges it to fit', () => {
    Object.assign(mapSize, { width: 200, height: 100 })
    render(<SvgViewer svg="<svg></svg>" />)
    expect(view()).toEqual({ x: 150, y: 100, scale: 1 })
  })

  it('zooms out as far as the fit when a big map fits below the usual minimum', () => {
    Object.assign(mapSize, { width: 5000, height: 5000 })
    render(<SvgViewer svg="<svg></svg>" />)
    expect(view().scale).toBeCloseTo(0.1)
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(view().scale).toBeCloseTo(0.1)
  })

  it('zooms about the frame’s middle with the buttons, and about the pointer with the wheel', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    // Zoomed in and away from the edges, where nothing is held back.
    for (let i = 0; i < 4; i++) zoomIn()
    dragBy(-150, -200)

    const middle = spotAt(279, 150)
    zoomIn()
    expectSameSpot(spotAt(279, 150), middle)

    const pointed = spotAt(400, 100)
    fireEvent.wheel(frame(), { deltaY: -1, clientX: 400, clientY: 100 })
    expectSameSpot(spotAt(400, 100), pointed)
  })

  it('pans a little past the map’s edges and no further', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    for (let i = 0; i < 4; i++) zoomIn()
    dragBy(5000, 5000)
    expect(view()).toMatchObject({ x: 48, y: 48 })
    dragBy(-9000, -9000)
    const { x, y, scale } = view()
    expect(x).toBeCloseTo(558 - 1000 * scale - 48)
    expect(y).toBeCloseTo(300 - 800 * scale - 48)
  })

  it('leaves one finger to the page while the map is fitted, and says how to move it', () => {
    vi.useFakeTimers()
    render(<SvgViewer svg="<svg></svg>" />)
    const hint = screen.getByText('Zoom in, or use two fingers, to move the map')
    const before = view()
    expect(frame()).not.toHaveClass('svg-viewer__frame--grabs-touch')

    fireEvent.touchStart(frame(), fingers([100, 100]))
    // Not prevented, so the browser scrolls the page.
    expect(fireEvent.touchMove(frame(), fingers([100, 60]))).toBe(true)
    expect(view()).toEqual(before)
    expect(hint).toHaveClass('svg-viewer__hint--shown')
    act(() => vi.advanceTimersByTime(2000))
    expect(hint).not.toHaveClass('svg-viewer__hint--shown')
  })

  it('pans with one finger once zoomed in', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    for (let i = 0; i < 4; i++) zoomIn()
    expect(frame()).toHaveClass('svg-viewer__frame--grabs-touch')
    const before = view()
    fireEvent.touchStart(frame(), fingers([100, 100]))
    expect(fireEvent.touchMove(frame(), fingers([80, 70]))).toBe(false)
    expect(view().x).toBeCloseTo(before.x - 20)
    expect(view().y).toBeCloseTo(before.y - 30)
  })

  it('pinches about the point between the fingers, even when fitted', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    const between = spotAt(250, 150)
    fireEvent.touchStart(frame(), fingers([200, 150], [300, 150]))
    fireEvent.touchMove(frame(), fingers([100, 150], [400, 150]))
    expect(view().scale).toBeCloseTo(1.5)
    expectSameSpot(spotAt(250, 150), between)

    // Lifting one finger carries on as a pan from here, without a jump.
    const after = view()
    fireEvent.touchEnd(frame(), fingers([100, 150]))
    fireEvent.touchMove(frame(), fingers([90, 150]))
    expect(view().x).toBeCloseTo(after.x - 10)
  })

  it('brings a clicked spot to the middle when zoomed in, but not after a drag or when fitted', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    const fitted = view()
    fireEvent.pointerDown(frame(), { ...mouse, clientX: 300, clientY: 200 })
    fireEvent.pointerUp(frame(), mouse)
    fireEvent.click(frame(), { clientX: 300, clientY: 200 })
    expect(view()).toEqual(fitted)

    for (let i = 0; i < 4; i++) zoomIn()
    dragBy(-100, -50)
    const dragged = view()
    const spot = spotAt(320, 180)
    fireEvent.pointerDown(frame(), { ...mouse, clientX: 320, clientY: 180 })
    fireEvent.pointerUp(frame(), mouse)
    expect(view()).toEqual(dragged)
    fireEvent.click(frame(), { clientX: 320, clientY: 180 })
    expectSameSpot(spotAt(279, 150), spot)
  })

  it('pans, zooms and resets from the keyboard, leaving keys that move nothing to the page', () => {
    render(<SvgViewer svg="<svg></svg>" />)
    const press = (key: string, more = {}) => fireEvent.keyDown(frame(), { key, ...more })
    expect(frame()).toHaveAttribute('tabindex', '0')
    expect(frame()).toHaveAccessibleDescription(/Arrow keys move the map/)
    // Fitted: there's nothing to the right.
    expect(press('ArrowRight')).toBe(true)
    // The browser's own zoom.
    expect(press('+', { ctrlKey: true })).toBe(true)
    expect(view().scale).toBe(0.5)

    for (let i = 0; i < 4; i++) expect(press('+')).toBe(false)
    dragBy(-100, -100)
    const before = view()
    expect(press('ArrowRight')).toBe(false)
    expect(view().x).toBeCloseTo(before.x - 60)
    press('ArrowDown', { shiftKey: true })
    expect(view().y).toBeCloseTo(before.y - 180)
    press('-')
    expect(view().scale).toBeCloseTo(before.scale * 0.8)
    press('0')
    expect(view()).toEqual({ x: 0, y: 8, scale: 0.5 })
  })

  it('zooms to a target once, so a redraw keeps the GM’s own panning', () => {
    const svg = '<svg><g data-event-id="E1"></g></svg>'
    const { rerender } = render(<SvgViewer svg={svg} />)
    // At 50%, a 20×20 box in the middle of the map (500, 400).
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this === map()) return new DOMRect(0, 8, 500, 400)
      return this === frame() ? new DOMRect(0, 0, 558, 300) : new DOMRect(240, 198, 20, 20)
    })

    const target = { id: 'E1' }
    rerender(<SvgViewer svg={svg} highlight="E1" target={target} />)
    expect(view().scale).toBeCloseTo(1.3)
    expectSameSpot(spotAt(279, 150), { x: 500, y: 400 })
    expect(map().querySelector('[data-event-id="E1"]')).toHaveClass('rw-highlight')

    dragBy(50, 0)
    const dragged = view()
    rerender(<SvgViewer svg={`${svg} `} highlight="E1" target={target} />)
    expect(view()).toEqual(dragged)
  })

  it('fits the whole map for a target with no id', () => {
    const { rerender } = render(<SvgViewer svg="<svg></svg>" />)
    zoomIn()
    zoomIn()
    dragBy(-50, -50)
    rerender(<SvgViewer svg="<svg></svg>" target={{}} />)
    expect(view()).toEqual({ x: 0, y: 8, scale: 0.5 })
  })

  it('keeps the GM’s zoom while another area is drawn for the first time, and fits it if they hadn’t zoomed', () => {
    const { rerender } = render(<SvgViewer svg="<svg></svg>" />)
    rerender(<SvgViewer svg={undefined} status="Drawing the map…" />)
    expect(screen.getByText('Drawing the map…')).toBeInTheDocument()
    Object.assign(mapSize, { width: 800, height: 800 })
    rerender(<SvgViewer svg="<svg><g></g></svg>" status="Drawing the map…" />)
    expect(screen.queryByText('Drawing the map…')).not.toBeInTheDocument()
    expect(view().scale).toBe(0.625)

    zoomIn()
    zoomIn()
    const { scale } = view()
    rerender(<SvgViewer svg={undefined} />)
    Object.assign(mapSize, { width: 1000, height: 800 })
    rerender(<SvgViewer svg="<svg></svg>" />)
    expect(view().scale).toBe(scale)
  })
})
