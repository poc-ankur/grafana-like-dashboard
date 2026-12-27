/** Ask bar — the first message of a conversation, handed to the side chat. */

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { useScope } from '../../../shared/scope/scopeStore'
import { useModelStatus } from '../data/modelStatus'
import { AskBar } from './AskBar'

const box = () => screen.getByRole('textbox', { name: 'Ask about your fleet or describe a panel' })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"configured":true}')))
  useModelStatus.setState({ on: null })
  useScope.setState({ fleetId: 'zypp-del', range: '6h' })
  useUi.setState({ assistantOpen: false, assistantRequest: null })
})

describe('AskBar', () => {
  it('opens the assistant with what was typed', async () => {
    render(<AskBar />)
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
    await userEvent.type(box(), '  motor temperature {Enter}')
    expect(useUi.getState()).toMatchObject({ assistantOpen: true, assistantRequest: { prompt: 'motor temperature' } })
  })

  it('does nothing for an empty message', async () => {
    render(<AskBar />)
    await userEvent.type(box(), '   {Enter}')
    expect(useUi.getState().assistantOpen).toBe(false)
  })

  it('shows suggestions only once focused, and only ones this project can answer', async () => {
    useScope.setState({ fleetId: 'platform' })
    render(<AskBar />)
    expect(screen.queryByRole('list', { name: 'Suggestions' })).not.toBeInTheDocument()
    await userEvent.click(box())
    await userEvent.click(within(screen.getByRole('list', { name: 'Suggestions' })).getAllByRole('button')[0]!)
    expect(useUi.getState().assistantRequest?.prompt).toBeTruthy()
  })

  // Enter sends the first message at once, so this is the last chance to say it.
  it('says what a model is sent before anything is sent', async () => {
    render(<AskBar />)
    expect(fetch).not.toHaveBeenCalled()
    await userEvent.click(box())
    expect(await screen.findByText('Your messages and panel setup are sent to the AI model. Readings are not.')).toBeInTheDocument()
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/assistant', expect.objectContaining({ method: 'GET' }))
  })
})
