/** Playback must freeze its window and not refetch history on every tick. */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryRequest } from "../../../shared/query/types";
import { useMapQueries } from "./useMapQueries";

const seen = vi.hoisted(() => [] as unknown[]);
vi.mock("../../../shared/query/useQuery", async () => {
  const { useEffect } = await import("react");
  return {
    useQuery: (request: unknown, deps: unknown[]) => {
      // Records each new question, as the real hook would send it.
      useEffect(() => {
        if (request) seen.push(request);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, deps);
      return { result: { status: "loading" }, refreshing: false };
    },
  };
});

const base: QueryRequest = { mode: "track", stream: "gps", fields: ["hdop"], fleetId: "freight-ind", from: 0, to: 1000, maxPoints: 1 };
const sent = () => seen as QueryRequest[];
beforeEach(() => {
  seen.length = 0;
});

describe("useMapQueries", () => {
  it("asks for nothing extra while live", () => {
    renderHook(() => useMapQueries(base, null));
    expect(sent()).toHaveLength(0);
  });

  it("asks for history once, over the window at the moment of pressing play", () => {
    const hook = renderHook((r: QueryRequest) => useMapQueries(r, null), { initialProps: base });
    act(() => hook.result.current.onStartPlayback());
    hook.rerender({ ...base, from: 500, to: 1500 });
    hook.rerender({ ...base, from: 900, to: 1900 });
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ from: 0, to: 1000, maxPoints: 120 });
  });

  it("drops playback when the question changes", () => {
    const hook = renderHook((r: QueryRequest) => useMapQueries(r, null), { initialProps: base });
    act(() => hook.result.current.onStartPlayback());
    hook.rerender({ ...base, fleetId: "haul-trk" });
    expect(hook.result.current.playbackRequested).toBe(false);
  });

  it("asks for the route of the selected device", () => {
    const hook = renderHook(() => useMapQueries(base, null));
    act(() => hook.result.current.onSelect("FREIGHT-IND-0001"));
    expect(sent().at(-1)).toMatchObject({ deviceId: "FREIGHT-IND-0001", maxPoints: 600 });
  });
});
