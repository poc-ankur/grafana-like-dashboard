/** The map panel as a user meets it: markers, legend, selection and playback. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { makeTrack } from "../../../test/trackFactory";
import { MapBody } from "./MapBody";
import type { MapView } from "./shared";

const latest = makeTrack({ devices: [{ id: "TRK-1", value: 40 }, { id: "TRK-2", value: 90 }, { id: "TRK-3", value: 70, reporting: false }] });

const view = (extra: Partial<MapView> = {}): MapView => ({
  colorBy: "value",
  cluster: false,
  valueLabel: "Speed (km/h)",
  sizeLabel: null,
  scopedDeviceId: null,
  selectedId: null,
  onSelect: () => {},
  onStartPlayback: () => {},
  onStopPlayback: () => {},
  playbackRequested: false,
  history: null,
  trail: null,
  ...extra,
});

const props = { thresholds: [{ value: 80, level: "crit" as const }], unit: "km/h", decimals: 0, onPickDevice: () => {} };
const show = (map: MapView, more = {}) => render(<MapBody {...props} track={latest} map={map} {...more} />);
const marker = (c: HTMLElement, id: string) => c.querySelector(`[data-marker="${id}"]`)!;

describe("MapBody", () => {
  it("draws one marker per device and says how many are not reporting", () => {
    const { container } = show(view());
    expect(screen.getByRole("group", { name: /3 devices, 1 not reporting/ })).toBeInTheDocument();
    expect(marker(container, "TRK-1")).toHaveAttribute("data-tone", "ok");
    expect(marker(container, "TRK-2")).toHaveAttribute("data-tone", "crit");
    expect(marker(container, "TRK-3")).toHaveAttribute("data-tone", "stale");
    expect(marker(container, "TRK-3")).toHaveTextContent("not reporting, last seen");
  });

  it("has a legend with counts, in words as well as colour", () => {
    show(view());
    const legend = screen.getByRole("list", { name: "Legend" });
    expect(legend).toHaveTextContent("Speed (km/h)");
    expect(legend).toHaveTextContent("normal 1");
    expect(legend).toHaveTextContent("critical 1");
    expect(legend).toHaveTextContent("not reporting 1");
  });

  it("groups nearby devices into one numbered marker when clustering", () => {
    const near = makeTrack({ devices: [{ id: "A", value: 1, lat: 20, lon: 76 }, { id: "B", value: 1, lat: 20, lon: 76 }, { id: "C", value: 1, lat: 30, lon: 90 }] });
    const { container } = show(view({ cluster: true }), { track: near });
    expect(container.querySelectorAll("[data-cluster]")).toHaveLength(1);
    expect(container.querySelector("[data-cluster] text")).toHaveTextContent("2");
  });

  it("selects a device by click and by search", async () => {
    const onSelect = vi.fn();
    const { container } = show(view({ onSelect }));
    fireEvent.click(marker(container, "TRK-1"));
    expect(onSelect).toHaveBeenLastCalledWith("TRK-1");
    await userEvent.type(screen.getByRole("combobox", { name: "Find a device" }), "trk-2");
    expect(onSelect).toHaveBeenLastCalledWith("TRK-2");
  });

  it("offers to open the selected device", async () => {
    const onPickDevice = vi.fn();
    show(view({ selectedId: "TRK-2" }), { onPickDevice });
    await userEvent.click(screen.getByRole("button", { name: "Open device" }));
    expect(onPickDevice).toHaveBeenCalledWith("TRK-2");
  });

  it("draws the selected device's route", () => {
    const trail = makeTrack({ times: [1, 2, 3], devices: [{ id: "TRK-1", value: 40 }] });
    const { container } = show(view({ selectedId: "TRK-1", trail }));
    expect(container.querySelectorAll("[data-trail]")).toHaveLength(2);
  });

  it("asks for history on play, then steps through it and returns to live", () => {
    vi.useFakeTimers();
    const onStartPlayback = vi.fn();
    const onStopPlayback = vi.fn();
    const map = view({ onStartPlayback, onStopPlayback });
    const { rerender, container } = show(map);
    fireEvent.click(screen.getByRole("button", { name: "Play history" }));
    expect(onStartPlayback).toHaveBeenCalledOnce();
    rerender(<MapBody {...props} track={latest} map={{ ...map, playbackRequested: true }} />);
    expect(screen.getByText("Loading history…")).toBeInTheDocument();

    const history = makeTrack({ times: [0, 60_000, 120_000], devices: [{ id: "TRK-1", value: 40, reportingAt: [false, true, true] }] });
    rerender(<MapBody {...props} track={latest} map={{ ...map, playbackRequested: true, history }} />);
    expect(marker(container, "TRK-1")).toHaveAttribute("data-tone", "stale");
    act(() => vi.advanceTimersByTime(400));
    expect(marker(container, "TRK-1")).toHaveAttribute("data-tone", "ok");
    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("button", { name: "Play history" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to live" }));
    expect(onStopPlayback).toHaveBeenCalledOnce();
    expect(screen.getByRole("slider", { name: "Time shown" })).toHaveAttribute("aria-valuetext", "Live");
  });

  it("zooms from the keyboard and refits", () => {
    const { container } = show(view());
    const before = marker(container, "TRK-1").getAttribute("cx");
    fireEvent.keyDown(screen.getByRole("group", { name: /Map of India/ }), { key: "+" });
    expect(marker(container, "TRK-1")?.getAttribute("cx")).not.toBe(before);
    fireEvent.click(screen.getByRole("button", { name: "Fit all devices" }));
    expect(marker(container, "TRK-1").getAttribute("cx")).toBe(before);
  });
});

describe("MapBody with a reading that has no limits", () => {
  it("does not ring clusters in the normal green", () => {
    const near = makeTrack({ devices: [{ id: "A", value: 1, lat: 20, lon: 76 }, { id: "B", value: 9, lat: 20, lon: 76 }] });
    const { container } = render(<MapBody {...props} thresholds={[]} track={near} map={view({ cluster: true })} />);
    expect(container.querySelector("[data-cluster] circle")).toHaveAttribute("stroke", "var(--color-series-1)");
  });
});
