/** useElementSize — must observe an element that appears AFTER the first render
 *  (a chart that shows nothing until data arrives), and report its box. */

import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useElementSize } from './useElementSize'

let callback: ResizeObserverCallback | null = null
const observed: Element[] = []

beforeEach(() => {
  observed.length = 0
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: ResizeObserverCallback) {
        callback = cb
      }
      observe(el: Element) {
        observed.push(el)
      }
      disconnect() {}
      unobserve() {}
    },
  )
})
afterEach(() => vi.unstubAllGlobals())

function Probe({ show }: { show: boolean }) {
  const { ref, width, height } = useElementSize<HTMLDivElement>()
  return show ? (
    <div ref={ref} data-testid="box">
      {width}x{height}
    </div>
  ) : null
}

describe('useElementSize', () => {
  it('observes an element that is only rendered on a later pass', () => {
    const { rerender, getByTestId } = render(<Probe show={false} />)
    expect(observed).toHaveLength(0)
    rerender(<Probe show />)
    expect(observed).toEqual([getByTestId('box')])
  })

  it('reports the measured box', () => {
    const { getByTestId } = render(<Probe show />)
    act(() => callback!([{ contentRect: { width: 640, height: 320 } } as ResizeObserverEntry], {} as ResizeObserver))
    expect(getByTestId('box')).toHaveTextContent('640x320')
  })
})
