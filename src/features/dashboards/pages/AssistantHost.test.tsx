/** The assistant's code arrives on first use. When it cannot be fetched, the
 *  page stays up and says so, and trying again works. */

import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { AssistantHost } from './AssistantHost'

const net = vi.hoisted(() => ({ down: true }))
vi.mock('../../ai/pages/AssistantDock', () => ({
  // Reading the export is where a missing chunk is felt by the caller.
  get AssistantDock() {
    if (net.down) throw new Error('Failed to fetch dynamically imported module')
    return () => <p>the chat</p>
  },
}))

beforeEach(() => {
  net.down = true
  act(() => useUi.getState().closeAssistant())
})

it('shows nothing until it is opened', () => {
  const { container } = render(<AssistantHost overlay={false} />)
  expect(container).toBeEmptyDOMElement()
})

it('says so when it cannot load, and opens on a second try', async () => {
  render(<AssistantHost overlay={false} />)
  act(() => useUi.getState().openAssistant())
  expect(await screen.findByText(/couldn't load/)).toBeInTheDocument()
  net.down = false
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('the chat')).toBeInTheDocument()
})
