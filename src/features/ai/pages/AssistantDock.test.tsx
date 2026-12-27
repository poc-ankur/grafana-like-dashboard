/**
 * The side chat, driven as a user drives it: by role and name. The interpreter
 * and store are the real ones; the dashboard is a set of spies, because the
 * promise under test is what the chat asks of it, and when.
 */

import { StrictMode, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useUi } from '../../../app/uiStore'
import { makePanel, type PanelSpec } from '../../dashboards/domain/panelSpec'
import { useScope } from '../../../shared/scope/scopeStore'
import { makeFreshness, makeSeries, makeSnapshotRow } from '../../../test/factories'
import { useAssistant } from '../data/assistantStore'
import { useModelStatus } from '../data/modelStatus'
import { emptyConversation } from '../domain/conversation'
import { AssistantDock, type AssistantDockProps } from './AssistantDock'

vi.mock('../../../shared/storage/workspace', async (importOriginal) => ({ ...(await importOriginal()),  get: vi.fn(async () => undefined), set: vi.fn(async () => {}) }))

const query = vi.hoisted(() => ({ result: { status: 'loading' } as unknown, requests: [] as unknown[] }))
vi.mock('../../../shared/query/useQuery', () => ({
  useQuery: (request: unknown) => {
    query.requests.push(request)
    return { result: request ? query.result : { status: 'loading' }, refreshing: false }
  },
}))

const fetchMock = vi.fn()
const spies = { onAdd: vi.fn(), onEdit: vi.fn(), onShow: vi.fn() }
const onUpdate = vi.fn()
const DASHBOARDS = [{ id: 'default', name: 'Fleet Overview', projectId: 'zypp-del' }]

/** The host in miniature: mounted while open, and it keeps what is added. */
function Host({ initial = [], ...props }: { initial?: PanelSpec[] } & Partial<AssistantDockProps>) {
  const open = useUi((s) => s.assistantOpen)
  const [panels, setPanels] = useState(initial)
  const can: AssistantDockProps['can'] = {
    go: (place) => useScope.setState({ fleetId: place.fleetId, region: place.region, deviceId: place.deviceId, range: place.range }),
    remove: (id) => {
      const spec = panels.find((p) => p.id === id)
      setPanels((all) => all.filter((p) => p.id !== id))
      return spec ? { spec, index: 0, layouts: {} } : null
    },
    putBack: ({ spec }) => {
      setPanels((all) => [spec, ...all])
      return true
    },
    update: onUpdate,
  }
  return (
    <>
      <button type="button" onClick={() => useUi.getState().openAssistant()}>
        Opener
      </button>
      {open && (
        <AssistantDock
          panels={panels}
          dashboards={DASHBOARDS}
          dashboardId="default"
          can={can}
          overlay={false}
          covered={false}
          renderPreview={(spec, range) => <div data-testid="chart">{`${spec.viz} ${spec.query.field} ${range ?? 'dashboard range'}`}</div>}
          {...spies}
          onAdd={(spec) => {
            spies.onAdd(spec)
            setPanels((all) => [...all, spec])
          }}
          {...props}
        />
      )}
    </>
  )
}

const box = () => screen.getByRole('textbox', { name: 'Message' })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const say = async (text: string) => {
  await userEvent.type(box(), `${text}{Enter}`)
  await waitFor(() => expect(screen.getByRole('log')).toHaveAttribute('aria-busy', 'false'))
}
const open = (props: Parameters<typeof Host>[0] = {}) => {
  useUi.setState({ assistantOpen: true })
  return render(<Host {...props} />)
}

beforeEach(() => {
  for (const spy of [...Object.values(spies), onUpdate]) spy.mockClear()
  fetchMock.mockReset().mockImplementation(async () => new Response('{"code":"not_configured"}', { status: 503 }))
  vi.stubGlobal('fetch', fetchMock)
  query.result = { status: 'loading' }
  query.requests = []
  useScope.setState({ fleetId: 'zypp-del', range: '6h', region: null, deviceId: null })
  useUi.setState({ assistantOpen: false, assistantExpanded: false, assistantRequest: null })
  useAssistant.setState({ conversation: emptyConversation(), others: [], busy: false, draft: '' })
  useModelStatus.setState({ on: null })
})

describe('AssistantDock — preview first', () => {
  it('changes nothing until Add is pressed, then adds exactly what was shown', async () => {
    open()
    await say('battery temperature')
    await say('make it a bar chart')
    expect(screen.getByTestId('chart')).toHaveTextContent('bar cell_temp_max_c')
    expect(spies.onAdd).not.toHaveBeenCalled()

    await userEvent.click(button(/^Add to dashboard/))
    expect(spies.onAdd).toHaveBeenCalledOnce()
    expect(spies.onAdd.mock.calls[0]![0]).toMatchObject({ viz: 'bar', query: { field: 'cell_temp_max_c' } })
    expect(screen.getByText(/^Added “/)).toBeInTheDocument()
    expect(box()).toHaveFocus()

    await userEvent.click(button('Edit details'))
    expect(spies.onEdit).toHaveBeenCalledWith(spies.onAdd.mock.calls[0]![0].id)
  })

  it('draws one live chart, and brings an earlier one back on request', async () => {
    open()
    await say('speed')
    await say('make it a bar chart')
    expect(screen.getAllByTestId('chart')).toHaveLength(1)
    await userEvent.click(button(/^Restore/))
    expect(screen.getAllByTestId('chart')).toHaveLength(1)
    expect(screen.getByTestId('chart')).toHaveTextContent('timeseries')
  })

  it('shows what changed and what could not be done', async () => {
    open()
    await say('speed')
    await say('make it a red bar chart')
    expect(within(screen.getByRole('list', { name: 'Changes' })).getByText('Line chart → Bar chart')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'How this was read' })).getByText(/Not applied: “red”/)).toBeInTheDocument()
  })

  it('previews a new time range without moving the dashboard, moves it on Add, and can undo', async () => {
    open()
    await say('speed for the last 24 hours')
    expect(screen.getByTestId('chart')).toHaveTextContent('24h')
    expect(screen.getByText(/also moves the whole dashboard/)).toBeInTheDocument()
    expect(useScope.getState().range).toBe('6h')

    await userEvent.click(button(/^Add to dashboard/))
    expect(useScope.getState().range).toBe('24h')
    await userEvent.click(button('Undo time range'))
    expect(useScope.getState().range).toBe('6h')
    expect(screen.queryByRole('button', { name: 'Undo time range' })).not.toBeInTheDocument()
  })

  it('updates a saved panel, or adds the change beside it', async () => {
    const speed = makePanel({ title: 'Speed', viz: 'timeseries', stream: 'vehicle', field: 'speed_kmph' })
    open({ initial: [speed] })
    await say('make the speed panel a table')
    expect(button('Add as new')).toBeInTheDocument()
    await userEvent.click(button('Update panel'))
    expect(onUpdate).toHaveBeenCalledWith(speed.id, expect.objectContaining({ viz: 'table' }))
    expect(spies.onAdd).not.toHaveBeenCalled()
  })

  it('discards a preview', async () => {
    open()
    await say('speed')
    await userEvent.click(button('Discard'))
    expect(screen.queryByTestId('chart')).not.toBeInTheDocument()
    expect(screen.getByText(/^Set aside/)).toBeInTheDocument()
    expect(spies.onAdd).not.toHaveBeenCalled()
  })

  it('answers a question from its choices, once', async () => {
    open()
    await say('max temperature by model as a table')
    await userEvent.click(button(/^Motor temperature/))
    expect(screen.getByTestId('chart')).toHaveTextContent('table motor_temp_c')
    for (const b of within(screen.getByRole('list', { name: 'Choices' })).getAllByRole('button')) expect(b).toBeDisabled()
  })
})

describe('AssistantDock — controlling the dashboard', () => {
  it('moves the dashboard at once and offers Undo while that still makes sense', async () => {
    open()
    await say('last 7 days')
    expect(useScope.getState().range).toBe('7d')
    expect(within(screen.getByRole('list', { name: 'Done' })).getByText('Time range: last 7d')).toBeInTheDocument()

    act(() => useScope.setState({ range: '1h' }))
    expect(screen.queryByRole('button', { name: /^Undo/ })).not.toBeInTheDocument()
    act(() => useScope.setState({ range: '7d' }))
    await userEvent.click(button(/^Undo/))
    expect(useScope.getState().range).toBe('6h')
    expect(screen.getByRole('status')).toHaveTextContent('Undone.')
    expect(box()).toHaveFocus()
  })

  it('deletes a panel only on the button, says so, and can undo', async () => {
    open({ initial: [makePanel({ title: 'Speed', viz: 'timeseries', stream: 'vehicle', field: 'speed_kmph' })] })
    await say('delete the speed panel')
    expect(screen.getByRole('status')).toHaveTextContent('Delete “Speed” from Fleet Overview?')
    await userEvent.click(button('Delete panel: Speed'))
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “Speed” from Fleet Overview.')
    expect(box()).toHaveFocus()
    await userEvent.click(button('Undo deleting Speed'))
    expect(screen.getByRole('status')).toHaveTextContent('is back where it was')
  })

  it('keeps the panel on “Keep it”', async () => {
    open({ initial: [makePanel({ title: 'Speed', viz: 'timeseries', stream: 'vehicle', field: 'speed_kmph' })] })
    await say('delete it')
    await userEvent.click(button('Speed'))
    await userEvent.click(button('Keep it'))
    expect(screen.getAllByText('Kept “Speed”.')).not.toHaveLength(0)
    expect(screen.queryByRole('button', { name: /^Delete panel/ })).not.toBeInTheDocument()
  })

  it('takes an added panel off again, and keeps its preview to restore', async () => {
    open()
    await say('speed')
    await userEvent.click(button(/^Add to dashboard/))
    await userEvent.click(button(/^Undo adding/))
    expect(screen.getByText(/^Undone/)).toBeInTheDocument()
    await userEvent.click(button(/^Restore/))
    expect(screen.getByTestId('chart')).toBeInTheDocument()
  })
})

describe('AssistantDock — opening and closing', () => {
  it('sends the message it was opened with once, even when effects run twice', async () => {
    useUi.getState().openAssistant({ prompt: 'speed' })
    render(
      <StrictMode>
        <Host />
      </StrictMode>,
    )
    expect(await screen.findByTestId('chart')).toBeInTheDocument()
    expect(useAssistant.getState().conversation.messages).toHaveLength(2)
  })

  it('offers suggestions from New panel, and stops talking about the last one', async () => {
    open()
    await say('speed')
    act(() => useUi.getState().openAssistant({ newPanel: true }))
    expect(await screen.findByRole('list', { name: 'Suggestions' })).toBeInTheDocument()
    expect(screen.queryByText('About:')).not.toBeInTheDocument()
    expect(box()).toHaveFocus()
  })

  it('returns focus to what opened it on Escape, and keeps unsent text', async () => {
    render(<Host />)
    await userEvent.click(button('Opener'))
    await userEvent.type(box(), 'half a thou')
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('complementary', { name: 'Assistant' })).not.toBeInTheDocument()
    await waitFor(() => expect(button('Opener')).toHaveFocus())
    await userEvent.click(button('Opener'))
    expect(box()).toHaveValue('half a thou')
  })

  it('steps aside after Add when it covers the page', async () => {
    open({ overlay: true })
    await say('speed')
    await userEvent.click(button(/^Add to dashboard/))
    expect(spies.onAdd).toHaveBeenCalledOnce()
    expect(useUi.getState().assistantOpen).toBe(false)
  })
})

describe('AssistantDock — keyboard and screen readers', () => {
  it('starts a new line on Shift+Enter and ignores the Enter that ends IME input', async () => {
    open()
    await userEvent.type(box(), 'speed{Shift>}{Enter}{/Shift}by model')
    expect(box()).toHaveValue('speed\nby model')
    fireEvent.keyDown(box(), { key: 'Enter', isComposing: true })
    expect(useAssistant.getState().conversation.messages).toHaveLength(0)
  })

  it('stops a request with Escape before it closes', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    open()
    await userEvent.type(box(), 'speed{Enter}')
    expect(await screen.findByRole('button', { name: 'Stop' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(within(screen.getByRole('log')).getByText('Stopped. Nothing was changed.')).toBeInTheDocument()
    expect(useUi.getState().assistantOpen).toBe(true)
  })

  it('announces the reply in words, outside the log that holds the moving chart', async () => {
    open()
    await say('speed')
    expect(screen.getByRole('log', { name: 'Conversation' })).toHaveAttribute('aria-live', 'off')
    expect(screen.getByRole('status')).toHaveTextContent(/^Preview ready: /)
  })

  it('forgets the panel it is about when told to', async () => {
    open()
    await say('speed')
    await userEvent.click(button(/^Stop talking about/))
    expect(screen.queryByText('About:')).not.toBeInTheDocument()
  })

  it('starts a new conversation', async () => {
    open()
    await say('speed')
    await userEvent.click(button('New conversation'))
    expect(screen.getByRole('heading', { name: 'Assistant' })).toBeInTheDocument()
    expect(useAssistant.getState().others).toHaveLength(1)
  })
})

describe('AssistantDock — answers', () => {
  const rows = [
    makeSnapshotRow({ deviceId: 'D-1', value: 61 }),
    makeSnapshotRow({ deviceId: 'D-2', value: 40 }),
    makeSnapshotRow({ deviceId: 'D-3', value: 99, stale: true }),
  ]
  const ok = (over: object = {}) => ({ status: 'ok', series: [], rows, freshness: makeFreshness({ staleCount: 1, totalCount: 3 }), tookMs: 1, ...over })
  const ask = () => say('which scooters have the hottest battery?')
  const log = () => screen.getByRole('log')

  it('shows the devices behind the answer, who was left out, and where and when it looked', async () => {
    query.result = ok()
    open()
    await ask()
    expect(log()).toHaveTextContent('D-1 is highest at 61.0 °C')
    const list = screen.getByRole('list', { name: 'Highest 2 devices' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['D-161.0 °C · warning', 'D-240.0 °C'])
    expect(log()).toHaveTextContent('1 of 3 devices is not reporting and is left out.')
    expect(log()).not.toHaveTextContent('99')
    expect(log()).toHaveTextContent(/last 6h · As of \d\d:\d\d/)
    expect(screen.getByRole('status')).toHaveTextContent('D-1 is highest at 61.0 °C')
    expect(spies.onAdd).not.toHaveBeenCalled()
  })

  it('says it is fetching, and gives no figure yet', async () => {
    open()
    await ask()
    expect(log()).toHaveTextContent('Fetching readings…')
    expect(log()).not.toHaveTextContent('°C')
  })

  it.each([
    ['no-devices', 'No devices match this scope'],
    ['no-data-in-range', 'Nothing was recorded for'],
    ['never-reported', 'never sends'],
  ])('words the %s empty, never as zero', async (reason, words) => {
    query.result = { status: 'empty', reason, tookMs: 1 }
    open()
    await ask()
    expect(log()).toHaveTextContent(words)
    expect(log()).not.toHaveTextContent(/\b0\b/)
  })

  it('says when every device is silent', async () => {
    query.result = ok({ rows: [rows[2]], freshness: makeFreshness({ stale: true, staleCount: 1, totalCount: 1 }) })
    open()
    await ask()
    expect(log()).toHaveTextContent('This device is not reporting, so there is no current answer.')
    expect(log()).not.toHaveTextContent('99')
  })

  it('offers another try after an error', async () => {
    const retry = vi.fn()
    query.result = { status: 'error', error: { kind: 'network', message: 'The server did not answer.' }, retry }
    open()
    await ask()
    expect(log()).toHaveTextContent("The readings couldn't be loaded. The server did not answer.")
    await userEvent.click(button('Try again'))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('previews the panel behind an answer, and asks the next question in one press', async () => {
    query.result = ok()
    open()
    await ask()
    await userEvent.click(button('Which devices are over the limit?'))
    await waitFor(() => expect(log()).toHaveTextContent('1 of the 2 reporting devices is at or above the warning limit'))
    await userEvent.click(screen.getAllByRole('button', { name: /^Show as panel/ }).at(-1)!)
    expect(screen.getByTestId('chart')).toHaveTextContent('table cell_temp_max_c')
    expect(spies.onAdd).not.toHaveBeenCalled()
  })

  it('opens on a panel sent by Investigate', async () => {
    query.result = ok({ rows: [], series: [makeSeries()] })
    const panel = makePanel({ title: 'Speed', viz: 'timeseries', stream: 'vehicle', field: 'speed_kmph' })
    useUi.setState({ assistantRequest: { investigate: panel.id } })
    open({ initial: [panel] })
    await waitFor(() => expect(log()).toHaveTextContent('Investigate “Speed”'))
    expect(screen.getByText(/^About:/)).toHaveTextContent('Speed')
    expect(screen.queryByRole('button', { name: /^Show as panel/ })).not.toBeInTheDocument()
  })
})

describe('AssistantDock — full view and history', () => {
  const list = () => screen.getByRole('navigation', { name: 'Conversations' })
  const talk = async () => {
    await say('average speed')
    await userEvent.click(button('New conversation'))
    await say('battery temperature')
  }

  it('expands with the history beside the conversation, and docks again', async () => {
    open()
    await talk()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    await userEvent.click(button('Expand assistant'))
    expect(button('Expand assistant')).toHaveAttribute('aria-expanded', 'true')
    expect(within(list()).getByRole('button', { name: 'battery temperature' })).toHaveAttribute('aria-current', 'true')
    expect(within(list()).getByRole('region', { name: 'Today' })).toBeInTheDocument()
    await userEvent.click(button('Expand assistant'))
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('opens another conversation and puts the cursor in the message box', async () => {
    open()
    await talk()
    await userEvent.click(button('Expand assistant'))
    await userEvent.click(within(list()).getByRole('button', { name: 'average speed' }))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('average speed')
    expect(within(list()).getByRole('button', { name: 'average speed' })).toHaveAttribute('aria-current', 'true')
    await waitFor(() => expect(box()).toHaveFocus())
  })

  it('renames in place; Escape leaves the name and the chat as they were', async () => {
    open()
    await talk()
    await userEvent.click(button('Expand assistant'))
    await userEvent.click(button('Rename average speed'))
    await userEvent.keyboard('nonsense{Escape}')
    expect(within(list()).getByRole('button', { name: 'average speed' })).toBeInTheDocument()
    await userEvent.click(button('Rename average speed'))
    await userEvent.keyboard('Speed checks{Enter}')
    await waitFor(() => expect(within(list()).getByRole('button', { name: 'Speed checks' })).toHaveFocus())
  })

  // Regression: focus went back to the row a frame late. Renaming again within
  // that frame sent it to "New conversation" instead, and the typing with it.
  it('keeps what is typed when renaming again straight after cancelling', async () => {
    open()
    await talk()
    await userEvent.click(button('Expand assistant'))
    const late: FrameRequestCallback[] = []
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((run) => late.push(run))
    await userEvent.click(button('Rename average speed'))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(button('Rename average speed'))
    act(() => late.splice(0).forEach((run) => run(0)))
    frame.mockRestore()
    expect(screen.getByRole('textbox', { name: 'Conversation name' })).toHaveFocus()
    await userEvent.keyboard('Speed checks{Enter}')
    expect(within(list()).getByRole('button', { name: 'Speed checks' })).toHaveFocus()
  })

  it('asks before deleting, starting on Keep', async () => {
    open()
    await talk()
    await userEvent.click(button('Expand assistant'))
    await userEvent.click(button('Delete average speed'))
    expect(list()).toHaveTextContent("Delete “average speed”? This can't be undone.")
    expect(button('Keep')).toHaveFocus()
    await userEvent.click(button('Keep'))
    expect(within(list()).getByRole('button', { name: 'average speed' })).toBeInTheDocument()
    await userEvent.click(button('Delete average speed'))
    await userEvent.click(button('Delete'))
    expect(within(list()).queryByRole('button', { name: 'average speed' })).not.toBeInTheDocument()
  })

  it('goes back to the dashboard to show a panel', async () => {
    open()
    await say('average speed')
    await userEvent.click(button('Expand assistant'))
    await userEvent.click(button(/^Add to dashboard/))
    expect(useUi.getState().assistantExpanded).toBe(true)
    await userEvent.click(button('Show panel'))
    expect(useUi.getState()).toMatchObject({ assistantOpen: true, assistantExpanded: false })
    expect(spies.onShow).toHaveBeenCalledOnce()
  })

  it('gives the history a screen of its own where the chat covers the page', async () => {
    open({ overlay: true })
    await talk()
    expect(screen.queryByRole('button', { name: 'Expand assistant' })).not.toBeInTheDocument()
    await userEvent.click(button('Conversation history'))
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Conversations')
    await userEvent.click(within(list()).getByRole('button', { name: 'average speed' }))
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.getByRole('log')).toHaveTextContent('average speed')
  })
})

describe('AssistantDock — what is sent', () => {
  const NOTE = 'Your messages and panel setup are sent to the AI model. Readings are not.'

  it('says so while a model is set up, and only then', () => {
    open()
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()
    act(() => useModelStatus.setState({ on: true }))
    expect(screen.getByText(NOTE)).toBeInTheDocument()
    act(() => useModelStatus.setState({ on: false }))
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument()
  })

  // The figures are on screen by then, so this is where one could slip in.
  it('sends none of the figures it has just shown', async () => {
    query.result = { status: 'ok', series: [], rows: [makeSnapshotRow({ deviceId: 'ZYPP-DEL-0042', value: 61.37 })], freshness: makeFreshness({ totalCount: 1 }), tookMs: 1 }
    fetchMock.mockImplementation(async () => new Response('{"intent":"ask","ask":"highest","stream":"battery","field":"cell_temp_max_c"}'))
    open()
    await say('which scooters have the hottest battery?')
    expect(screen.getByRole('log')).toHaveTextContent('61.4 °C')
    expect(screen.getByRole('log')).toHaveTextContent('Read by the AI model')
    await say('hmm, what about the warmest of them all then')
    const sent = fetchMock.mock.calls.map(([, init]) => String((init as RequestInit | undefined)?.body ?? '')).join('')
    expect(sent).toContain('warmest of them all')
    expect(sent).not.toMatch(/61\.|0042/)
  })

  it('says when the model failed and built-in matching answered', async () => {
    fetchMock.mockImplementation(async () => new Response('{}', { status: 502 }))
    open()
    await say('average speed')
    expect(screen.getByRole('log')).toHaveTextContent("The AI model didn't respond, so this uses built-in matching.")
  })
})
