/**
 * Product tour for the sign-in page's brand column: the four Dashboards views
 * as a slow, crossfading carousel, each with one line on why it matters.
 *
 * Real screenshots, in the theme the caller asks for (the sign-in page's brand
 * column is always dark), so the first thing a visitor sees is
 * the product itself rather than a stock illustration. Built to the WAI-ARIA
 * carousel pattern: a rotation control first in tab order, previous/next and
 * per-slide buttons, slides announced only when the user moves them (never while
 * auto-rotating), rotation paused on hover and on keyboard focus, and no
 * auto-rotation at all under prefers-reduced-motion.
 */

import { useEffect, useState, type KeyboardEvent } from 'react'
import type { Theme } from '../../../app/uiStore'
import { Icon } from '../../../shared/ui/Icon'
import { SHOWCASE_INTERVAL_MS, SHOWCASE_SLIDES, stepSlide, type ShowcaseView } from '../domain/showcase'
import orbitLight from '../../../assets/showcase/orbit-light.jpg'
import orbitDark from '../../../assets/showcase/orbit-dark.jpg'
import ledgerLight from '../../../assets/showcase/ledger-light.jpg'
import ledgerDark from '../../../assets/showcase/ledger-dark.jpg'
import topologyLight from '../../../assets/showcase/topology-light.jpg'
import topologyDark from '../../../assets/showcase/topology-dark.jpg'
import boardLight from '../../../assets/showcase/board-light.jpg'
import boardDark from '../../../assets/showcase/board-dark.jpg'

const IMAGES: Record<ShowcaseView, { light: string; dark: string }> = {
  orbit: { light: orbitLight, dark: orbitDark },
  ledger: { light: ledgerLight, dark: ledgerDark },
  topology: { light: topologyLight, dark: topologyDark },
  board: { light: boardLight, dark: boardDark },
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true
}

const controlClass =
  'inline-flex h-10 w-10 items-center justify-center rounded-full border border-shell-line text-shell-muted hover:bg-shell-hover hover:text-shell-ink'

export function ShowcaseCarousel({ theme }: { theme: Theme }) {
  const [index, setIndex] = useState(0)
  // The user's own choice to play or pause; hover and focus only suspend it.
  const [playing, setPlaying] = useState(() => !prefersReducedMotion())
  const [suspended, setSuspended] = useState(false)
  const count = SHOWCASE_SLIDES.length
  const rotating = playing && !suspended

  useEffect(() => {
    if (!rotating) return
    const id = window.setInterval(() => setIndex((i) => stepSlide(i, 1, count)), SHOWCASE_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [rotating, count])

  const go = (delta: number) => setIndex((i) => stepSlide(i, delta, count))

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowRight') go(1)
    else if (event.key === 'ArrowLeft') go(-1)
    else return
    event.preventDefault()
  }

  const active = SHOWCASE_SLIDES[index]!

  return (
    <section
      aria-roledescription="carousel"
      aria-label="BytePrism product tour"
      className="flex min-h-0 shrink flex-col gap-4"
      onMouseEnter={() => setSuspended(true)}
      onMouseLeave={() => setSuspended(false)}
      onFocus={() => setSuspended(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSuspended(false)
      }}
      onKeyDown={onKeyDown}
    >
      {/* Slides: stacked and crossfaded. Announced only when the user moves
          them, so auto-rotation never talks over the form. */}
      <div aria-live={rotating ? 'off' : 'polite'} className="flex min-h-0 shrink flex-col gap-4">
        {/* The frame is the screen's own aspect at full column width, and only
            shrinks (cropping the bottom, which fades out) when the window is too
            short: it never scales the whole screenshot down to a postage stamp
            with unreadable text. */}
        <div className="relative flex aspect-[1208/900] min-h-[180px] shrink flex-col overflow-hidden rounded-t-[var(--radius-panel)] border border-b-0 border-shell-line bg-shell-bg">
          {/* A quiet window bar, so the image reads as a product screen. */}
          <div aria-hidden="true" className="flex h-6 shrink-0 items-center gap-1.5 border-b border-shell-line px-3">
            <span className="h-2 w-2 rounded-full bg-shell-line" />
            <span className="h-2 w-2 rounded-full bg-shell-line" />
            <span className="h-2 w-2 rounded-full bg-shell-line" />
          </div>
          {/* Each capture is 1440 wide with a 232px app sidebar; drawing it 119%
              of the frame and pinning it right crops the sidebar out so the
              dashboard (the part that sells) fills the frame. The bottom edge
              fades out rather than being cut off mid-panel. */}
          <div className="relative min-h-0 flex-1 [mask-image:linear-gradient(to_bottom,#000_82%,transparent)]">
            {SHOWCASE_SLIDES.map((slide, i) => (
              <div
                key={slide.view}
                role="group"
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${count}: ${slide.name}`}
                aria-hidden={i !== index}
                inert={i !== index}
                className={
                  'absolute inset-0 transition-opacity duration-500 ease-out motion-reduce:transition-none ' +
                  (i === index ? 'opacity-100' : 'opacity-0')
                }
              >
                <img
                  src={IMAGES[slide.view][theme]}
                  alt={slide.alt}
                  width={1440}
                  height={900}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="absolute top-0 right-0 h-auto w-[119.2%] max-w-none"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="min-h-[92px] shrink-0">
          <p className="flex items-center gap-2 text-[12px] font-semibold tracking-[0.06em] text-shell-muted uppercase">
            {active.name} view
            {/* Decorative: the slide groups already carry "n of N" for assistive tech. */}
            <span aria-hidden="true" className="font-medium tabular-nums opacity-70">
              {index + 1} / {count}
            </span>
          </p>
          <p className="mt-1 text-[18px] leading-snug font-semibold text-shell-ink">{active.title}</p>
          <p className="mt-1 max-w-[56ch] text-[14px] leading-relaxed text-shell-muted">{active.body}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause product tour' : 'Play product tour'}
          className={controlClass}
        >
          <Icon name={playing ? 'pause' : 'play'} className="text-[12px]" />
        </button>
        <button type="button" onClick={() => go(-1)} aria-label="Previous slide" className={controlClass}>
          <Icon name="chevronLeft" className="text-[12px]" />
        </button>
        <button type="button" onClick={() => go(1)} aria-label="Next slide" className={controlClass}>
          <Icon name="chevronRight" className="text-[12px]" />
        </button>

        <div className="ml-2 flex items-center" role="group" aria-label="Choose a slide">
          {SHOWCASE_SLIDES.map((slide, i) => (
            <button
              key={slide.view}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show slide ${i + 1}: ${slide.name}`}
              aria-current={i === index ? 'true' : undefined}
              // A 40px-tall target around a small visual pip.
              className="group/pip flex h-10 w-7 items-center justify-center"
            >
              <span
                className={
                  'block h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ' +
                  (i === index ? 'w-6 bg-accent-mark' : 'w-1.5 bg-shell-line group-hover/pip:bg-shell-muted')
                }
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
