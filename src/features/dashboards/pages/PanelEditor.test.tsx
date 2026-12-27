/**
 * Panel editor — the sheet layout. With the chart picker open the form can be
 * taller than the window; what must hold is that the actions stay reachable and
 * that only the fields between header and footer scroll, so the sheet never
 * grows a second scroll area that competes with the page's.
 */

import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makePanelSpec } from '../../../test/factories'
import { useDashboard } from '../data/dashboardsStore'
import { PanelEditor } from './PanelEditor'
import { makePanel } from '../domain/panelSpec'

// Edits persist through idb-keyval; jsdom has no IndexedDB.
vi.mock('../../../shared/storage/workspace', async (importOriginal) => ({ ...(await importOriginal()),  get: vi.fn().mockResolvedValue(undefined), set: vi.fn().mockResolvedValue(undefined), del: vi.fn().mockResolvedValue(undefined) }))

const spec = makePanelSpec()

beforeEach(() => {
  const { dashboard } = useDashboard.getState()
  useDashboard.setState({ dashboard: { ...dashboard, panels: [spec] }, editingPanelId: spec.id, hydrated: true })
})

describe('PanelEditor layout', () => {
  it('keeps Done and Cancel outside the scrolling fields', () => {
    render(<PanelEditor />)
    const dialog = screen.getByRole('dialog', { name: `Edit ${spec.title}` })
    const scroller = screen.getByLabelText('Title').closest('.overflow-y-auto') as HTMLElement

    // The sheet itself does not scroll; the fields region does, and contains its scroll.
    expect(dialog).not.toHaveClass('overflow-y-auto')
    expect(scroller).toHaveClass('overscroll-contain')
    expect(scroller).toContainElement(screen.getByLabelText('Title'))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Done' }))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Cancel' }))
    expect(scroller).not.toContainElement(screen.getByRole('button', { name: 'Close editor' }))
  })

  it('swaps the chart type through the picker and applies it to the panel', async () => {
    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    await userEvent.click(screen.getByRole('radio', { name: 'Heatmap' }))

    expect(useDashboard.getState().dashboard.panels[0]?.viz).toBe('heatmap')
  })

  it('Done closes the editor', async () => {
    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(useDashboard.getState().editingPanelId).toBeNull()
  })

  // Regression: the editor is one component reused across panels, so the
  // picker's open group used to carry over from the last panel. It then showed
  // "Gauge" in the summary beside an expanded group that did not contain Gauge,
  // with nothing selected: two parts of one control disagreeing.
  it('shows the new panel\'s own type, selected, when the editor moves to another panel', async () => {
    const other = makePanelSpec({ title: 'Speed dial', viz: 'gauge' })
    const { dashboard } = useDashboard.getState()
    useDashboard.setState({ dashboard: { ...dashboard, panels: [spec, other] } })

    render(<PanelEditor />)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    // Browse to a group that is not the current panel's.
    await userEvent.click(screen.getByRole('button', { name: /Compare/ }))

    act(() => useDashboard.setState({ editingPanelId: other.id }))

    expect(screen.getByRole('button', { name: /^Visualization/ })).toHaveAccessibleName('Visualization Gauge')
    // A new panel starts with the picker closed; opened, it holds the selection.
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: /^Visualization/ }))
    expect(screen.getByRole('radio', { name: 'Gauge' })).toBeChecked()
  })

  // Below md the editor is a bottom sheet, so the panel being edited can stay
  // visible above it. The classes carry the layout (jsdom has no layout), so the
  // contract checked here is the mobile-first shape: full width along the bottom,
  // then a 360px side sheet from md up.
  describe('small screens', () => {
    it('is a bottom sheet by default and a 360px side sheet from md up', () => {
      render(<PanelEditor />)
      const dialog = screen.getByRole('dialog')

      for (const c of ['inset-x-0', 'bottom-0', 'h-[50svh]', 'rounded-t-[var(--radius-panel)]']) expect(dialog).toHaveClass(c)
      for (const c of ['md:right-0', 'md:top-0', 'md:w-[360px]', 'md:h-auto', 'md:inset-x-auto']) expect(dialog).toHaveClass(c)
    })

    it('grows to near full height and back, announcing its state', async () => {
      render(<PanelEditor />)
      const dialog = screen.getByRole('dialog')
      const toggle = screen.getByRole('button', { name: 'Expand editor' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')

      await userEvent.click(toggle)
      expect(dialog).toHaveClass('h-[92svh]')
      expect(screen.getByRole('button', { name: 'Shrink editor' })).toHaveAttribute('aria-expanded', 'true')

      await userEvent.click(screen.getByRole('button', { name: 'Shrink editor' }))
      expect(dialog).toHaveClass('h-[50svh]')
    })

    it('only offers the grow control on small screens', () => {
      render(<PanelEditor />)
      expect(screen.getByRole('button', { name: 'Expand editor' })).toHaveClass('md:hidden')
    })

    function frameAt(top: number) {
      const frame = document.createElement('div')
      frame.dataset.panelId = spec.id
      frame.getBoundingClientRect = () => ({ top }) as DOMRect
      document.body.append(frame)
      return frame
    }

    it('scrolls the panel into the part still showing above the sheet, on a small screen', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: false, media: q }) as MediaQueryList)
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const frame = frameAt(900)

      render(<PanelEditor />)

      expect(scrollTo).toHaveBeenCalledOnce()
      expect(scrollTo.mock.calls[0]![0]).toMatchObject({ top: expect.any(Number) })
      expect((scrollTo.mock.calls[0]![0] as ScrollToOptions).top).toBeGreaterThan(0)
      frame.remove()
    })

    // Regression: the app scrolls inside its main column, not the window, so a
    // window.scrollTo left the panel exactly where it was, under the sheet.
    it('scrolls the container that actually scrolls, when the page scrolls inside one', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: false, media: q }) as MediaQueryList)
      const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const container = document.createElement('div')
      container.style.overflowY = 'auto'
      container.scrollTop = 200
      container.getBoundingClientRect = () => ({ top: 50 }) as DOMRect
      const scrollTo = vi.fn()
      container.scrollTo = scrollTo as unknown as typeof container.scrollTo
      const frame = document.createElement('div')
      frame.dataset.panelId = spec.id
      frame.getBoundingClientRect = () => ({ top: 650 }) as DOMRect
      container.append(frame)
      document.body.append(container)

      render(<PanelEditor />)

      // 200 already scrolled + (650 - 50) distance to the panel, less the gap.
      expect(scrollTo).toHaveBeenCalledOnce()
      expect((scrollTo.mock.calls[0]![0] as ScrollToOptions).top).toBe(200 + 600 - 12)
      expect(windowScroll).not.toHaveBeenCalled()
      container.remove()
    })

    it('leaves the page alone at md and up, where the side sheet reserves its own room', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: q.includes('min-width'), media: q }) as MediaQueryList)
      const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
      const frame = frameAt(900)

      render(<PanelEditor />)

      expect(scrollTo).not.toHaveBeenCalled()
      frame.remove()
    })
  })
})

/* The metric picker: the Bytebeam catalog as an engineer reads it — streams by
 * label and stream name, fields with units, a description and MQTT topic under
 * the picker, and a per-panel cohort filter. Its own block, so its panel and
 * setup shadow the layout tests' above. */
describe("PanelEditor — metric picker", () => {
  const spec = makePanel({ title: "Pack temperature", viz: "timeseries", stream: "battery", field: "cell_temp_max_c", aggregation: "max" });

  beforeEach(() => {
    const dashboard = { id: "default", name: "Fleet Overview", panels: [spec] };
    useDashboard.setState({ dashboard, dashboards: [dashboard], activeId: "default", editingPanelId: spec.id });
  });

  const current = () => useDashboard.getState().dashboard.panels[0]!;

  describe("PanelEditor metric picker", () => {
    it("lists each stream by its plain label, leaving the stream name to Technical details", () => {
      render(<PanelEditor />);
      const stream = screen.getByRole("combobox", { name: "Stream" });
      expect(stream).toHaveDisplayValue("Battery");
      expect(screen.getByRole("option", { name: "Device shadow" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Firmware update status" })).toBeInTheDocument();
    });

    it("shows each field with its unit", () => {
      render(<PanelEditor />);
      expect(screen.getByRole("combobox", { name: "Field" })).toHaveDisplayValue("Max cell temperature (°C)");
      expect(screen.getByRole("option", { name: "Cell imbalance (mV)" })).toBeInTheDocument();
    });

    // One plain sentence describes the field; the stream's source, interval and
    // MQTT topic are for people who know Bytebeam, so they sit behind a
    // collapsed "Technical details" rather than in every user's way.
    it("describes the chosen field in one plain sentence, wired to the field picker", () => {
      render(<PanelEditor />);
      const fieldPicker = screen.getByRole("combobox", { name: "Field" });
      expect(fieldPicker).toHaveAccessibleDescription("Temperature of the hottest part of the battery. Warning at 55 °C, critical at 62 °C.");
    });

    it("keeps the stream source and MQTT topic under a collapsed Technical details", async () => {
      render(<PanelEditor />);
      const details = screen.getByText("Technical details").closest("details");
      expect(details).not.toBeNull();
      expect(details).not.toHaveAttribute("open");
      expect(within(details!).getByText(/Battery management system \(BMS\) signals/)).not.toBeVisible();

      await userEvent.click(screen.getByText("Technical details"));
      expect(details).toHaveAttribute("open");
      expect(within(details!).getByText("/tenants/{tenant_id}/devices/{device_id}/events/battery/jsonarray")).toBeVisible();
    });

    it("updates the description when the field changes", async () => {
      render(<PanelEditor />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Field" }), "pack_voltage_v");
      expect(screen.getByRole("combobox", { name: "Field" })).toHaveAccessibleDescription(/^Battery voltage\./);
    });

    it("says a derived stream is computed by the platform rather than naming a topic", async () => {
      render(<PanelEditor />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Stream" }), "connectivity");
      expect(screen.getByRole("combobox", { name: "Field" })).toHaveDisplayValue("Devices online (devices)");
      expect(screen.getByText("Computed by the platform.")).toBeInTheDocument();
      expect(screen.queryByText(/\/tenants\//)).toBeNull();
    });

    it("pins a panel to one rollout cohort, and back to all", async () => {
      render(<PanelEditor />);
      const cohort = screen.getByRole("combobox", { name: "Cohort" });
      expect(cohort).toHaveDisplayValue("All cohorts");
      await userEvent.selectOptions(cohort, "B");
      expect(current().query.cohort).toBe("B");
      expect(cohort).toHaveDisplayValue("Cohort B · phase 1");
      await userEvent.selectOptions(cohort, "");
      expect(current().query.cohort).toBeNull();
    });

    it("offers cohort as a grouping", async () => {
      render(<PanelEditor />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Group by" }), "cohort");
      expect(current().query.groupBy).toBe("cohort");
    });
  });

  describe("PanelEditor — platform-computed streams", () => {
    it("does not offer an aggregation choice the Worker would ignore", async () => {
      render(<PanelEditor />);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "Stream" }), "connectivity");
      const aggregation = screen.getByRole("combobox", { name: "Aggregation" });
      expect(aggregation).toBeDisabled();
      expect(aggregation).toHaveDisplayValue("total");
      expect(current().query.aggregation).toBe("sum");
    });
  });
});

describe('PanelEditor for a map', () => {
  const map = makePanelSpec({ title: 'Positions', viz: 'map', stream: 'gps', field: 'hdop' })
  beforeEach(() => {
    const { dashboard } = useDashboard.getState()
    useDashboard.setState({ dashboard: { ...dashboard, panels: [map] }, editingPanelId: map.id })
  })
  const panel = () => useDashboard.getState().dashboard.panels[0]!

  it('colours by health without asking for a field, and offers no aggregation', () => {
    render(<PanelEditor />)
    expect(screen.getByRole('combobox', { name: 'Colour markers by' })).toHaveValue('health')
    expect(screen.queryByRole('combobox', { name: 'Field' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Aggregation' })).not.toBeInTheDocument()
  })

  it('asks for the reading once colouring by one', async () => {
    render(<PanelEditor />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Colour markers by' }), 'value')
    expect(screen.getByRole('combobox', { name: 'Field' })).toBeInTheDocument()
    expect(panel().options.map?.colorBy).toBe('value')
  })

  it('saves marker size and clustering', async () => {
    render(<PanelEditor />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Marker size by' }), 'battery.soc_pct')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Group nearby devices' }))
    expect(panel().options.map).toMatchObject({ size: { stream: 'battery', field: 'soc_pct' }, cluster: false })
  })
})

// Regression: a map offered latitude and longitude as marker colours.
describe('PanelEditor map colour choices', () => {
  const show = (field: string, colorBy: 'health' | 'value') => {
    const map = makePanelSpec({ title: 'Positions', viz: 'map', stream: 'gps', field, map: { colorBy } })
    const { dashboard } = useDashboard.getState()
    useDashboard.setState({ dashboard: { ...dashboard, panels: [map] }, editingPanelId: map.id })
    render(<PanelEditor />)
  }
  const query = () => useDashboard.getState().dashboard.panels[0]!.query

  it('never offers a coordinate as the colour', () => {
    show('hdop', 'value')
    const field = screen.getByRole('combobox', { name: 'Field' })
    expect(within(field).queryByRole('option', { name: /Latitude|Longitude/ })).not.toBeInTheDocument()
  })

  it('moves a saved coordinate off when a reading is chosen', async () => {
    show('lat', 'value')
    const colour = screen.getByRole('combobox', { name: 'Colour markers by' })
    expect(colour).toHaveValue('health')
    await userEvent.selectOptions(colour, 'value')
    expect(query().field).toBe('hdop')
  })
})
