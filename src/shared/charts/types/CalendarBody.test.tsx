/** CalendarBody — counts only readings that actually crossed a threshold;
 *  falls back to presence when the field has no threshold defined. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CalendarBody } from './CalendarBody'

const HOUR = 3_600_000
const START = 1_700_000_000_000

describe('CalendarBody', () => {
  it('counts only the breaching readings as breached periods', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: [
          [START, 10],
          [START + HOUR, 10],
          [START + 40 * HOUR, 90],
        ] as [number, number][],
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<CalendarBody series={series} thresholds={[{ value: 50, level: 'warn' }]} />)
    expect(screen.getByRole('img', { name: /1 of 48 periods had a threshold breach/ })).toBeInTheDocument()
  })

  it('falls back to presence when no thresholds are defined for the field', () => {
    const series = [
      {
        key: 'fleet',
        label: 'Fleet',
        points: [[START, 10]] as [number, number][],
        lastAt: START,
        stale: false,
        deviceCount: 1,
        staleCount: 0,
      },
    ]
    render(<CalendarBody series={series} thresholds={[]} />)
    expect(screen.getByRole('img', { name: /1 of 48 periods reported/ })).toBeInTheDocument()
  })

  it('renders nothing for an empty series', () => {
    const series = [{ key: 'fleet', label: 'Fleet', points: [], lastAt: 0, stale: false, deviceCount: 0, staleCount: 0 }]
    const { container } = render(<CalendarBody series={series} thresholds={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  // ---- what the colours say, what the grid is, and how it is explained -------

  const MIN = 60_000
  const WINDOW = 6 * HOUR // 48 squares of 7.5 minutes
  const oneSeries = (points: [number, number][]) => [
    { key: 'fleet', label: 'Fleet', points, lastAt: START, stale: false, deviceCount: 1, staleCount: 0 },
  ]
  const LIMITS = [
    { value: 55, level: 'warn' as const },
    { value: 62, level: 'crit' as const },
  ]
  /** The squares, in reading order. */
  const cells = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-level]')]
  /** A reading placed in square n of 48 (the window's last point pins the span). */
  const inCell = (n: number, value: number): [number, number] => [START + n * 7.5 * MIN + MIN, value]
  const ends: [number, number][] = [
    [START, 20],
    [START + WINDOW, 20],
  ]

  // Regression: red used to mean "many breaches compared with the busiest slice",
  // so a slice full of 56 degree readings (only a warning) was drawn red though
  // nothing had reached the 62 degree critical line.
  it('colours a square by the worst level reached in it, not by how crowded it is', () => {
    const points = [...ends, inCell(5, 56), inCell(5, 57), inCell(5, 58), inCell(5, 59), inCell(5, 60), inCell(6, 63)]
    const { container } = render(<CalendarBody series={oneSeries(points)} thresholds={LIMITS} unit="°C" />)
    const squares = cells(container)

    expect(squares[5]!.dataset.level).toBe('warn') // five warning readings, none critical
    expect(squares[6]!.dataset.level).toBe('crit') // one reading over 62
    expect(squares[7]!.dataset.level).toBe('none')
  })

  it('shows a square as critical when it holds both warning and critical readings', () => {
    const { container } = render(<CalendarBody series={oneSeries([...ends, inCell(9, 56), inCell(9, 70)])} thresholds={LIMITS} />)
    expect(cells(container)[9]!.dataset.level).toBe('crit')
  })

  it('draws warning and critical squares in different colours, and quiet ones in neither', () => {
    const { container } = render(<CalendarBody series={oneSeries([...ends, inCell(2, 56), inCell(3, 70)])} thresholds={LIMITS} />)
    const [quiet, warn, crit] = [cells(container)[1]!, cells(container)[2]!, cells(container)[3]!]
    expect(new Set([quiet.style.background, warn.style.background, crit.style.background]).size).toBe(3)
    expect(warn.style.background).toContain('warn')
    expect(crit.style.background).toContain('crit')
  })

  // Regression: squares were forced square, so at an ordinary panel width four
  // rows were taller than the panel and the top row and the caption were clipped.
  it('fits its panel instead of forcing square cells that overflow it', () => {
    const { container } = render(<CalendarBody series={oneSeries(ends)} thresholds={LIMITS} />)
    const grid = screen.getByRole('img')
    expect(grid).toHaveClass('grid-rows-4', 'grid-cols-12')
    expect(grid).toHaveClass('flex-1')
    for (const square of cells(container)) expect(square).not.toHaveClass('aspect-square')
    expect(cells(container)).toHaveLength(48)
  })

  it('keeps the start and end times and the breach count visible under the grid', () => {
    render(<CalendarBody series={oneSeries([...ends, inCell(4, 60)])} thresholds={LIMITS} />)
    expect(screen.getByText('1 periods breached')).toBeInTheDocument()
  })

  it('has a legend: how long each square is, and what each colour means, with the real limits', () => {
    render(<CalendarBody series={oneSeries(ends)} thresholds={LIMITS} unit="°C" decimals={0} />)
    const legend = screen.getByRole('list', { name: 'Legend' })

    expect(legend).toHaveTextContent('Each square is about 7.5 min')
    expect(legend).toHaveTextContent('over 55 °C')
    expect(legend).toHaveTextContent('over 62 °C')
    expect(legend).toHaveTextContent('none')
  })

  it.each([
    [30 * MIN * 48, '30 min'],
    [2 * HOUR * 48, '2 h'],
    [3.5 * HOUR * 48, '3.5 h'],
    [4 * 24 * HOUR, '2 h'],
  ])('describes a %d ms window as squares of %s', (span, expected) => {
    render(
      <CalendarBody
        series={oneSeries([
          [START, 20],
          [START + span, 20],
        ])}
        thresholds={LIMITS}
      />,
    )
    expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent(`Each square is about ${expected}`)
  })

  it('writes a whole-number limit without trailing zeros, and a fractional one with the panel decimals', () => {
    render(<CalendarBody series={oneSeries(ends)} thresholds={[{ value: 55, level: 'warn' }, { value: 62.5, level: 'crit' }]} unit="°C" decimals={1} />)
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('over 55 °C')
    expect(legend).toHaveTextContent('over 62.5 °C')
  })

  it('explains a presence view in words when the field has no limits', () => {
    render(<CalendarBody series={oneSeries(ends)} thresholds={[]} />)
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('reported')
    expect(legend).toHaveTextContent('no data')
    expect(legend).not.toHaveTextContent('over')
  })

  it('says what a square holds in its tooltip, in words as well as colour', () => {
    const { container } = render(<CalendarBody series={oneSeries([...ends, inCell(5, 56), inCell(5, 57), inCell(6, 70)])} thresholds={LIMITS} />)
    expect(cells(container)[5]).toHaveAttribute('title', '2 readings over a limit, worst: warning')
    expect(cells(container)[6]).toHaveAttribute('title', '1 reading over a limit, worst: critical')
    expect(cells(container)[7]).toHaveAttribute('title', 'No breaches')
  })
})
