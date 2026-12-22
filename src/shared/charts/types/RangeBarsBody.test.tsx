/** RangeBarsBody — draws a min–max whisker with an average dot when the
 *  band is available, and falls back to a plain bar (not a blank chart)
 *  while it isn't. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { makeSeries } from '../../../test/factories'
import { foldBuckets, MAX_BUCKETS } from './foldBuckets'
import { RangeBarsBody } from './RangeBarsBody'

describe('RangeBarsBody', () => {
  it('draws a whisker and a dot per bucket when the min/max band is available', () => {
    const avg = makeSeries({ points: [[0, 50], [1, 55]] })
    const min = [makeSeries({ points: [[0, 40], [1, 45]] })]
    const max = [makeSeries({ points: [[0, 60], [1, 65]] })]
    const { container } = render(<RangeBarsBody series={[avg]} bandMin={min} bandMax={max} decimals={1} />)
    // Each bucket: a whisker, plus a zero-length round-capped line as the average
    // dot (a circle would distort into an ellipse under this chart's stretched viewBox).
    expect(container.querySelectorAll('line')).toHaveLength(4)
    expect(container.querySelectorAll('line[stroke-linecap="round"]')).toHaveLength(2)
    expect(container.querySelectorAll('circle')).toHaveLength(0)
    expect(screen.getByRole('img', { name: /Minimum, average and maximum/ })).toBeInTheDocument()
  })

  it('falls back to a plain bar per bucket when the band is not available', () => {
    const avg = makeSeries({ points: [[0, 50], [1, 55]] })
    const { container } = render(<RangeBarsBody series={[avg]} decimals={1} />)
    expect(container.querySelectorAll('rect')).toHaveLength(2)
    expect(container.querySelectorAll('line')).toHaveLength(0)
  })

  it('renders nothing for an empty series', () => {
    const { container } = render(<RangeBarsBody series={[]} decimals={1} />)
    expect(container).toBeEmptyDOMElement()
  })
})

// Regression: bars were scaled from the smallest value, not from zero, so values
// of 2.7 to 3.1 kWh (a 13% spread) drew as a tall bar shrinking to nothing. A bar
// is read by its length, so its baseline has to be zero.
describe('RangeBarsBody — reading the scale', () => {
  const barHeights = (container: HTMLElement) => [...container.querySelectorAll('rect')].map((r) => Number(r.getAttribute('height')))

  it('draws plain bars from zero, so a 13% spread looks like 13%', () => {
    const avg = makeSeries({ points: [[0, 3.1], [1, 2.9], [2, 2.7]] })
    const { container } = render(<RangeBarsBody series={[avg]} unit="kWh" decimals={1} />)
    const [tall, , short] = barHeights(container)
    expect(short! / tall!).toBeGreaterThan(0.8)
    expect(short! / tall!).toBeCloseTo(2.7 / 3.1, 1)
  })

  it('labels the top of the scale and zero when drawing bars', () => {
    const avg = makeSeries({ points: [[0, 3.1], [1, 2.7]] })
    render(<RangeBarsBody series={[avg]} unit="kWh" decimals={1} />)
    expect(screen.getByText('3.1 kWh')).toBeInTheDocument()
    expect(screen.getByText('0 kWh')).toBeInTheDocument()
  })

  it('labels the top and bottom of the band when drawing whiskers', () => {
    const avg = makeSeries({ points: [[0, 50], [1, 55]] })
    const min = [makeSeries({ points: [[0, 40], [1, 45]] })]
    const max = [makeSeries({ points: [[0, 60], [1, 65]] })]
    render(<RangeBarsBody series={[avg]} bandMin={min} bandMax={max} unit="°C" decimals={0} />)
    expect(screen.getByText('65 °C')).toBeInTheDocument()
    expect(screen.getByText('40 °C')).toBeInTheDocument()
  })

  it('says what the marks mean, in words', () => {
    const avg = makeSeries({ points: [[0, 50], [1, 55]] })
    const min = [makeSeries({ points: [[0, 40], [1, 45]] })]
    const max = [makeSeries({ points: [[0, 60], [1, 65]] })]
    const { rerender } = render(<RangeBarsBody series={[avg]} bandMin={min} bandMax={max} decimals={0} />)
    expect(screen.getByText('dot = average, line = min to max')).toBeInTheDocument()

    rerender(<RangeBarsBody series={[avg]} decimals={0} />)
    expect(screen.getByText('average per bucket, from zero')).toBeInTheDocument()
  })
})

describe('foldBuckets', () => {
  const ramp = (n: number): Array<[number, number]> => Array.from({ length: n }, (_, i) => [i, i])

  it('leaves a short series alone', () => {
    expect(foldBuckets(ramp(10), undefined, undefined)).toHaveLength(10)
  })

  it('folds a long series to at most MAX_BUCKETS, keeping the extremes of each bucket', () => {
    const avg = ramp(400)
    const min = avg.map(([t, v]): [number, number] => [t, v - 5])
    const max = avg.map(([t, v]): [number, number] => [t, v + 5])
    const out = foldBuckets(avg, min, max)
    expect(out.length).toBeLessThanOrEqual(MAX_BUCKETS)
    expect(Math.min(...out.map((b) => b.min!))).toBe(-5)
    expect(Math.max(...out.map((b) => b.max!))).toBe(404)
  })

  it('draws at most MAX_BUCKETS bars from a 400-point series', () => {
    const avg = makeSeries({ points: ramp(400) })
    const { container } = render(<RangeBarsBody series={[avg]} decimals={1} />)
    expect(container.querySelectorAll('rect').length).toBeLessThanOrEqual(MAX_BUCKETS)
  })
})
