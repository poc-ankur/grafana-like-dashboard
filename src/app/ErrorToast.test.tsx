/** Background failures: said once, after an undo offer and before a tip. */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useDashboard } from '../features/dashboards/data/dashboardsStore'
import { dismissErrorToast, showErrorToast } from '../shared/ui/errorToast'
import { ErrorToast } from './ErrorToast'
import { useGuide } from './guideStore'
import { TipToast } from './TipToast'

beforeEach(() => {
  dismissErrorToast()
  useDashboard.setState({ undoable: null })
})

describe('ErrorToast', () => {
  it('is announced, runs its action, and goes', async () => {
    const run = vi.fn()
    render(<ErrorToast />)
    act(() => showErrorToast({ message: 'Your earlier chats could not be loaded.', action: { label: 'Try again', run } }))
    expect(screen.getByRole('status')).toHaveTextContent('Your earlier chats could not be loaded.')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(run).toHaveBeenCalledOnce()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('waits for an undo, and goes before a tip', () => {
    const tip = useGuide.getState().tip
    useGuide.setState({ tip: { text: 'Press K.' } as NonNullable<typeof tip> })
    showErrorToast({ message: 'Not saved.' })
    render(
      <>
        <ErrorToast />
        <TipToast />
      </>,
    )
    expect(screen.getByText('Not saved.')).toBeVisible()
    expect(screen.queryByText(/Press K/)).toBeNull()

    const { dashboard } = useDashboard.getState()
    act(() => useDashboard.setState({ undoable: { kind: 'reset', before: dashboard } as never }))
    expect(screen.queryByText('Not saved.')).toBeNull()
    act(() => useDashboard.setState({ undoable: null }))
    expect(screen.getByText('Not saved.')).toBeVisible()
    act(() => dismissErrorToast())
    expect(screen.getByText(/Press K/)).toBeVisible()
    useGuide.setState({ tip })
  })
})
