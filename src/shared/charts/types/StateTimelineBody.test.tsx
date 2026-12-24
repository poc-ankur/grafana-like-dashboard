/** StateTimelineBody — had no coverage before the chart registry move
 *  (CLAUDE.md §2.1: a refactor needs existing coverage, added here if
 *  missing, before being relied on). Confirms the enum states collapse into
 *  bands correctly and every declared state gets a legend entry. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSeries } from '../../../test/factories'
import { StateTimelineBody } from './StateTimelineBody'

describe('StateTimelineBody', () => {
  it('collapses consecutive identical states into one band, and lists every declared state in the legend', () => {
    const now = 1_700_000_000_000
    const minute = 60_000
    // vehicle.mode: 0 ride, 1 charge, 2 idle, 3 fault
    const series = [
      makeSeries({
        points: [
          [now, 0],
          [now + minute, 0],
          [now + 2 * minute, 1],
          [now + 3 * minute, 1],
          [now + 4 * minute, 3],
        ],
      }),
    ]
    render(<StateTimelineBody series={series} stream="vehicle" field="mode" />)

    const image = screen.getByRole('img', { name: 'mode over time' })
    // Three bands: ride, charge, fault — not five, one per point.
    expect(image.children).toHaveLength(3)

    for (const name of ['ride', 'charge', 'idle', 'fault']) {
      expect(screen.getByText(name)).toBeVisible()
    }
  })

  it('stripes a fault band, so trouble is not told apart by colour alone', () => {
    const series = [makeSeries({ points: [[1_700_000_000_000, 0], [1_700_000_060_000, 3]] })]
    render(<StateTimelineBody series={series} stream="vehicle" field="mode" />)
    const [ride, fault] = Array.from(screen.getByRole('img', { name: 'mode over time' }).children) as HTMLElement[]
    expect(ride!.querySelector('[data-stripes]')).toBeNull()
    expect(fault!.querySelector('[data-stripes]')).not.toBeNull()
  })

  it('renders nothing for an empty series rather than an empty, misleading chart', () => {
    const { container } = render(<StateTimelineBody series={[]} stream="vehicle" field="mode" />)
    expect(container).toBeEmptyDOMElement()
  })

  // Regression: logs.level (info / warn / error) fell through to the near-
  // invisible grid colour because only vehicle modes were mapped, so the
  // "Log severity" panel read as an empty stripe in both themes.
  it('gives every log level a visible, distinct colour — never the grid background', () => {
    const now = 1_700_000_000_000
    const series = [
      makeSeries({
        points: [
          [now, 0],
          [now + 60_000, 1],
          [now + 120_000, 2],
        ],
      }),
    ]
    render(<StateTimelineBody series={series} stream="logs" field="level" />)
    const bands = Array.from(screen.getByRole('img', { name: 'level over time' }).children) as HTMLElement[]
    const colours = bands.map((b) => b.style.background)
    expect(colours).toHaveLength(3)
    expect(colours.every((c) => c !== 'var(--color-grid)')).toBe(true)
    expect(new Set(colours).size).toBe(3)
  })

  it('keeps idle as the quiet colour: nothing happening should not shout', () => {
    const series = [makeSeries({ points: [[1_700_000_000_000, 2]] })]
    render(<StateTimelineBody series={series} stream="vehicle" field="mode" />)
    const band = screen.getByRole('img', { name: 'mode over time' }).children[0] as HTMLElement
    expect(band.style.background).toBe('var(--color-grid)')
  })

  // Regression: the start and end times only showed in a panel 480px wide or more,
  // so in the ordinary 400px Vehicle mode panel a strip of coloured bands had no
  // way to say when anything happened.
  it('shows the start and end times of the window at any width, not only in wide panels', () => {
    const now = 1_700_000_000_000
    const series = [makeSeries({ points: [[now, 0], [now + 3_600_000, 1]] })]
    const { container } = render(<StateTimelineBody series={series} stream="vehicle" field="mode" />)

    const times = container.querySelector('div.mt-1\\.5')!
    expect(times.textContent).toMatch(/\d{1,2}:\d{2}.*\d{1,2}:\d{2}/)
    expect(times.className).not.toContain('hidden')
    expect(times.className).not.toContain('@min-[480px]')
  })
})
