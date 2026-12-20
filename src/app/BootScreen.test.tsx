/** BootScreen — the picture and the hand-off; AppShell decides when it shows. */

import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BOOT_FADE_MS, BootScreen } from './BootScreen'

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('BootScreen', () => {
  it('announces itself as a polite status named for the app, with the status line it was given', () => {
    render(<BootScreen leaving={false} onGone={() => {}} status="Restoring your saved dashboard…" />)
    const status = screen.getByRole('status', { name: 'Loading BytePrism' })
    expect(status).toHaveTextContent('Bringing your fleet into view')
    expect(status).toHaveTextContent("Restoring your saved dashboard…")
    expect(status).toHaveAttribute('aria-live', 'polite')
  })

  it('keeps the fleet picture out of the accessibility tree — it is decoration, not information', () => {
    const { container } = render(<BootScreen leaving={false} onGone={() => {}} status="x" />)
    expect(container.querySelector('.boot-trace')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.boot-devices')).toHaveAttribute('aria-hidden', 'true')
  })

  it('shows a few devices as silent: dim and still, never drawn as live', () => {
    const { container } = render(<BootScreen leaving={false} onGone={() => {}} status="x" />)
    const silent = container.querySelectorAll('.boot-device-silent')
    expect(silent.length).toBeGreaterThan(0)
    expect(silent.length).toBeLessThan(container.querySelectorAll('.boot-device').length)
  })

  it('stays put while loading and hands off only after fading out', () => {
    const onGone = vi.fn()
    const { rerender, container } = render(<BootScreen leaving={false} onGone={onGone} status="x" />)
    act(() => vi.advanceTimersByTime(BOOT_FADE_MS * 3))
    expect(onGone).not.toHaveBeenCalled()
    expect(container.querySelector('.boot-screen')).not.toHaveClass('boot-screen-leaving')

    rerender(<BootScreen leaving onGone={onGone} status="x" />)
    expect(container.querySelector('.boot-screen')).toHaveClass('boot-screen-leaving')
    act(() => vi.advanceTimersByTime(BOOT_FADE_MS - 1))
    expect(onGone).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onGone).toHaveBeenCalledOnce()
  })
})
