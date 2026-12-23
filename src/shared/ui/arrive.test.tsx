/**
 * The arrival cue: scroll to a target, wait until the page has stopped moving,
 * then mark it, and bring focus along. The marking is the thing that tells a user
 * where an automatic scroll took them.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARRIVED_MS, SETTLE_FALLBACK_MS, arriveAt } from './arrive'

let target: HTMLElement
let scrollIntoView: ReturnType<typeof vi.fn>

/** jsdom has no layout, so say where the target is. */
function placeAt(top: number, bottom: number) {
  target.getBoundingClientRect = () => ({ top, bottom, left: 10, right: 200, width: 190, height: bottom - top, x: 10, y: top }) as DOMRect
}

beforeEach(() => {
  vi.useFakeTimers()
  target = document.createElement('section')
  document.body.append(target)
  scrollIntoView = vi.fn()
  target.scrollIntoView = scrollIntoView as unknown as typeof target.scrollIntoView
  placeAt(2000, 2300) // far below the window, so it has to scroll
})

afterEach(() => {
  target.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const arrived = () => target.hasAttribute('data-arrived')

describe('arriveAt', () => {
  it('scrolls the target to the centre, smoothly', () => {
    arriveAt(target)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
  })

  it('does not mark it while the page is still scrolling', () => {
    arriveAt(target)
    vi.advanceTimersByTime(SETTLE_FALLBACK_MS - 1)
    expect(arrived()).toBe(false)
  })

  it('marks it when the browser reports the scroll has ended, without waiting out the fallback', () => {
    arriveAt(target)
    document.dispatchEvent(new Event('scrollend'))
    expect(arrived()).toBe(true)
  })

  it('marks it after the fallback for a browser with no scrollend event', () => {
    arriveAt(target)
    vi.advanceTimersByTime(SETTLE_FALLBACK_MS)
    expect(arrived()).toBe(true)
  })

  it('clears the mark after the pulse has run', () => {
    arriveAt(target)
    vi.advanceTimersByTime(SETTLE_FALLBACK_MS)
    vi.advanceTimersByTime(ARRIVED_MS)
    expect(arrived()).toBe(false)
  })

  it('marks at once when the target was already fully in view', () => {
    placeAt(100, 300)
    arriveAt(target)
    expect(arrived()).toBe(true)
  })

  it('does not mark twice for one arrival when both scrollend and the fallback fire', () => {
    const set = vi.spyOn(target, 'setAttribute')
    arriveAt(target)
    document.dispatchEvent(new Event('scrollend'))
    vi.advanceTimersByTime(SETTLE_FALLBACK_MS)
    // The fallback timer must not restart a pulse that scrollend already started.
    expect(set.mock.calls.filter(([name]) => name === 'data-arrived')).toHaveLength(1)
  })

  it('restarts the pulse when arriving at the same target again', () => {
    placeAt(100, 300)
    arriveAt(target)
    vi.advanceTimersByTime(ARRIVED_MS - 100)
    arriveAt(target) // clicked again just before it would have faded
    vi.advanceTimersByTime(ARRIVED_MS - 100)
    expect(arrived()).toBe(true) // the first timer must not have cleared the second pulse
    vi.advanceTimersByTime(200)
    expect(arrived()).toBe(false)
  })

  it('moves focus to the target without scrolling again, and without joining the tab order', () => {
    const focus = vi.spyOn(target, 'focus')
    arriveAt(target)
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(target.tabIndex).toBe(-1)
    expect(document.activeElement).toBe(target)
  })

  it('keeps a tabindex the target already has', () => {
    target.tabIndex = 0
    arriveAt(target)
    expect(target.tabIndex).toBe(0)
  })

  it('can leave focus alone', () => {
    const focus = vi.spyOn(target, 'focus')
    arriveAt(target, { focus: false })
    expect(focus).not.toHaveBeenCalled()
  })

  it('honours the block position it is given', () => {
    arriveAt(target, { block: 'nearest' })
    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'nearest' }))
  })

  it('scrolls without animation for someone who asked for reduced motion', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('reduce'), media: q }) as MediaQueryList)
    arriveAt(target)
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' })
  })

  it('does nothing, without throwing, when there is no target', () => {
    expect(() => arriveAt(null)).not.toThrow()
    expect(() => arriveAt(undefined)).not.toThrow()
  })
})
