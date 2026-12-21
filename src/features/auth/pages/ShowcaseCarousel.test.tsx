/**
 * Product tour carousel — the WAI-ARIA carousel contract: named controls, one
 * visible slide at a time, auto-rotation that the user can stop, that pauses on
 * hover and focus, never starts under reduced motion, and never announces
 * slides while it is rotating on its own.
 */

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { SHOWCASE_INTERVAL_MS, SHOWCASE_SLIDES } from '../domain/showcase'
import { ShowcaseCarousel } from './ShowcaseCarousel'

const activeSlide = () => screen.getAllByRole('group', { hidden: true }).find((g) => g.getAttribute('aria-roledescription') === 'slide' && g.getAttribute('aria-hidden') === 'false')!

function setReducedMotion(reduce: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({ matches: reduce && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  )
}

beforeEach(() => {
  useUi.setState({ theme: 'light' })
  setReducedMotion(false)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ShowcaseCarousel', () => {
  it('is a named carousel showing one labelled slide at a time', () => {
    render(<ShowcaseCarousel theme="light" />)
    expect(screen.getByRole('region', { name: 'BytePrism product tour' })).toHaveAttribute('aria-roledescription', 'carousel')
    expect(activeSlide()).toHaveAccessibleName(`1 of 4: ${SHOWCASE_SLIDES[0]!.name}`)
    expect(screen.getByText(SHOWCASE_SLIDES[0]!.title)).toBeVisible()
  })

  it('shows a visible position counter that follows the slide', async () => {
    render(<ShowcaseCarousel theme="light" />)
    expect(screen.getByText('1 / 4')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(screen.getByText('2 / 4')).toBeInTheDocument()
  })

  it('steps with Next and Previous, wrapping at both ends', async () => {
    render(<ShowcaseCarousel theme="light" />)
    await userEvent.click(screen.getByRole('button', { name: 'Previous slide' }))
    expect(activeSlide()).toHaveAccessibleName(`4 of 4: ${SHOWCASE_SLIDES[3]!.name}`)

    await userEvent.click(screen.getByRole('button', { name: 'Next slide' }))
    expect(activeSlide()).toHaveAccessibleName(`1 of 4: ${SHOWCASE_SLIDES[0]!.name}`)
  })

  it('jumps to a slide from the picker and marks it current', async () => {
    render(<ShowcaseCarousel theme="light" />)
    const pick = screen.getByRole('button', { name: `Show slide 3: ${SHOWCASE_SLIDES[2]!.name}` })
    await userEvent.click(pick)
    expect(pick).toHaveAttribute('aria-current', 'true')
    expect(activeSlide()).toHaveAccessibleName(`3 of 4: ${SHOWCASE_SLIDES[2]!.name}`)
  })

  it('moves with the arrow keys while focus is inside it', async () => {
    render(<ShowcaseCarousel theme="light" />)
    screen.getByRole('button', { name: 'Next slide' }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(activeSlide()).toHaveAccessibleName(`2 of 4: ${SHOWCASE_SLIDES[1]!.name}`)
  })

  it('advances on its own, silently, until paused', () => {
    vi.useFakeTimers()
    const { container } = render(<ShowcaseCarousel theme="light" />)
    const live = container.querySelector('[aria-live]')!
    expect(live).toHaveAttribute('aria-live', 'off')

    act(() => vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS))
    expect(activeSlide()).toHaveAccessibleName(`2 of 4: ${SHOWCASE_SLIDES[1]!.name}`)

    fireEvent.click(screen.getByRole('button', { name: 'Pause product tour' }))
    expect(screen.getByRole('button', { name: 'Play product tour' })).toBeInTheDocument()
    expect(live).toHaveAttribute('aria-live', 'polite')
    act(() => vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS * 3))
    expect(activeSlide()).toHaveAccessibleName(`2 of 4: ${SHOWCASE_SLIDES[1]!.name}`)
  })

  it('suspends rotation while hovered, and resumes on leave', () => {
    vi.useFakeTimers()
    render(<ShowcaseCarousel theme="light" />)
    const region = screen.getByRole('region', { name: 'BytePrism product tour' })

    fireEvent.mouseEnter(region)
    act(() => vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS * 2))
    expect(activeSlide()).toHaveAccessibleName(`1 of 4: ${SHOWCASE_SLIDES[0]!.name}`)

    fireEvent.mouseLeave(region)
    act(() => vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS))
    expect(activeSlide()).toHaveAccessibleName(`2 of 4: ${SHOWCASE_SLIDES[1]!.name}`)
  })

  it('never auto-rotates under prefers-reduced-motion', () => {
    setReducedMotion(true)
    vi.useFakeTimers()
    render(<ShowcaseCarousel theme="light" />)
    expect(screen.getByRole('button', { name: 'Play product tour' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(SHOWCASE_INTERVAL_MS * 2))
    expect(activeSlide()).toHaveAccessibleName(`1 of 4: ${SHOWCASE_SLIDES[0]!.name}`)
  })

  it('shows the screenshot for the theme it is given, with real alt text', () => {
    const { rerender } = render(<ShowcaseCarousel theme="light" />)
    const img = within(activeSlide()).getByRole('img', { hidden: true })
    expect(img).toHaveAttribute('alt', SHOWCASE_SLIDES[0]!.alt)
    expect(img.getAttribute('src')).toMatch(/light/)

    rerender(<ShowcaseCarousel theme="dark" />)
    expect(within(activeSlide()).getByRole('img', { hidden: true }).getAttribute('src')).toMatch(/dark/)
  })

  // The sign-in page's brand column is always dark: the app theme must not
  // leak into which screenshots it shows.
  it('ignores the app theme', () => {
    useUi.setState({ theme: 'light' })
    render(<ShowcaseCarousel theme="dark" />)
    expect(within(activeSlide()).getByRole('img', { hidden: true }).getAttribute('src')).toMatch(/dark/)
  })
})
