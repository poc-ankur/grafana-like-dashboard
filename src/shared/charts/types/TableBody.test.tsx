/** TableBody — stale rows sorted first and labelled distinctly from live ones. */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeFreshness, makeSnapshotRow } from '../../../test/factories'
import { TableBody } from './TableBody'

describe('TableBody', () => {
  it('sorts stale rows first and labels them distinctly from live ones', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'LIVE-1', stale: false, lastAt: 1_700_000_000_000 }),
      makeSnapshotRow({ deviceId: 'DEAD-1', stale: true, lastAt: 1_699_000_000_000 }),
    ]
    render(<TableBody rows={rows} decimals={1} thresholds={[]} onPickDevice={vi.fn()} />)

    const bodyRows = screen.getAllByRole('row').slice(1) // drop the header row
    expect(bodyRows[0]).toHaveTextContent('DEAD-1')
    expect(bodyRows[0]).toHaveTextContent('stale ·')
    expect(bodyRows[1]).toHaveTextContent('LIVE-1')
    expect(bodyRows[1]).not.toHaveTextContent('stale ·')
  })

  it('names a breach in words, but never on a stale reading', () => {
    const rows = [
      makeSnapshotRow({ deviceId: 'HOT-1', value: 70, stale: false }),
      makeSnapshotRow({ deviceId: 'OLD-1', value: 70, stale: true }),
    ]
    render(<TableBody rows={rows} decimals={1} thresholds={[{ value: 62, level: 'crit' }]} onPickDevice={vi.fn()} />)
    const [stale, live] = screen.getAllByRole('row').slice(1)
    expect(live).toHaveTextContent('critical')
    expect(stale).not.toHaveTextContent('critical')
  })

  it('calls onPickDevice with the row device id', async () => {
    const onPickDevice = vi.fn()
    const rows = [makeSnapshotRow({ deviceId: 'ZYPP-DEL-0007' })]
    render(<TableBody rows={rows} decimals={1} thresholds={[]} onPickDevice={onPickDevice} />)

    await userEvent.click(screen.getByRole('button', { name: 'ZYPP-DEL-0007' }))
    expect(onPickDevice).toHaveBeenCalledWith('ZYPP-DEL-0007')
  })

  it('caps the rendered rows at 60, keeping stale rows ahead of the cut', () => {
    const rows = [
      ...Array.from({ length: 65 }, (_, i) => makeSnapshotRow({ deviceId: `LIVE-${i}`, stale: false, lastAt: i })),
      makeSnapshotRow({ deviceId: 'DEAD-1', stale: true, lastAt: 0 }),
    ]
    render(<TableBody rows={rows} decimals={1} thresholds={[]} onPickDevice={vi.fn()} />)
    expect(screen.getAllByRole('row')).toHaveLength(61) // 60 body rows + header
    expect(screen.getByRole('button', { name: 'DEAD-1' })).toBeInTheDocument()
  })
})

describe('TableBody cut-off note', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => makeSnapshotRow({ deviceId: `D-${i}` }))

  it('counts the devices left out against the whole fleet, not the rows fetched', () => {
    render(<TableBody rows={rows(200)} freshness={makeFreshness({ totalCount: 1200 })} decimals={1} thresholds={[]} onPickDevice={vi.fn()} />)
    expect(screen.getByText('60 of 1,200 devices, stale first')).toBeVisible()
  })

  it('says nothing when every device is shown', () => {
    render(<TableBody rows={rows(60)} freshness={makeFreshness({ totalCount: 60 })} decimals={1} thresholds={[]} onPickDevice={vi.fn()} />)
    expect(screen.queryByText(/stale first/)).not.toBeInTheDocument()
  })
})
