/**
 * Ask bar — the one route to a panel by sentence. Behaviour under test is what
 * the UI audit changed: one unambiguous submit button ("Generate panel", not a
 * second "Add panel"), and suggestion chips that appear only while the bar is
 * in use so they are not permanent clutter above the first chart.
 */

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AskBar } from './AskBar'

describe('AskBar', () => {
  it('names its submit button "Generate panel" and keeps it disabled until something is asked', async () => {
    render(<AskBar onAddPanel={vi.fn()} />)
    const submit = screen.getByRole('button', { name: 'Generate panel' })
    expect(submit).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Describe a panel to add'), 'motor temperature')
    expect(submit).toBeEnabled()
  })

  it('does not call itself "Add panel": that is the header\'s "New panel"', () => {
    render(<AskBar onAddPanel={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Add panel' })).not.toBeInTheDocument()
  })

  it('shows suggestion chips only once the bar is focused', async () => {
    render(<AskBar onAddPanel={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /show firmware update success for cohort B/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByLabelText('Describe a panel to add'))
    expect(screen.getByRole('button', { name: /show firmware update success for cohort B/ })).toBeInTheDocument()
  })

  // The ask bar hands the panel to its page instead of writing to the dashboard
  // store itself: features do not import each other's data.
  it('offers a generated panel to onAddPanel', async () => {
    const onAddPanel = vi.fn()
    render(<AskBar onAddPanel={onAddPanel} />)

    await userEvent.type(screen.getByLabelText('Describe a panel to add'), 'show battery temperature for the last 6 hours')
    await userEvent.click(screen.getByRole('button', { name: 'Generate panel' }))

    await vi.waitFor(() => expect(onAddPanel).toHaveBeenCalledOnce())
    expect(onAddPanel.mock.calls[0]![0]).toMatchObject({ viz: expect.any(String), query: { stream: 'battery' } })
  })
})
