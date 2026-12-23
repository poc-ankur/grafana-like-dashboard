/** HealthLegend — names each colour a scatter uses, with its count, in words. */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { HealthLegend } from './HealthLegend'

describe('HealthLegend', () => {
  it('lists each health class present, with how many devices are in it', () => {
    render(<HealthLegend rows={[{ health: 'live' }, { health: 'live' }, { health: 'degraded' }]} />)
    const legend = screen.getByRole('list', { name: 'Legend' })
    expect(legend).toHaveTextContent('live 2')
    expect(legend).toHaveTextContent('degraded 1')
  })

  it('leaves out classes that have no devices, instead of listing zeros', () => {
    render(<HealthLegend rows={[{ health: 'live' }]} />)
    expect(screen.getByRole('list', { name: 'Legend' })).not.toHaveTextContent('degraded')
    expect(screen.getByRole('list', { name: 'Legend' })).not.toHaveTextContent('dead')
  })

  it('lists them in a fixed, severity-increasing order whatever the data order', () => {
    render(<HealthLegend rows={[{ health: 'dead' }, { health: 'live' }, { health: 'stale' }]} />)
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['live 1', 'stale 1', 'dead 1'])
  })

  it('renders nothing for no rows', () => {
    const { container } = render(<HealthLegend rows={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
