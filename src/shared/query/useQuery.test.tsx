/** A failed refresh keeps the last data, marked, and only for the same question. */

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { query } from "./queryClient";
import { oldestStuck, useRefreshHealth } from "./refreshHealth";
import { useQuery } from "./useQuery";
import type { QueryRequest, QueryResponse } from "./types";

vi.mock("./queryClient", () => ({ query: vi.fn(), AbortError: class extends Error {} }));

const OK: QueryResponse = { status: "ok", series: [], rows: [], freshness: { lastAt: 0, expectedEverySec: 10, stale: false, staleCount: 0, totalCount: 1 }, tookMs: 1 };
const FAILED: QueryResponse = { status: "error", error: { code: "server-fault", message: "The server could not be reached" }, tookMs: 0 };
const at = (to: number, fleetId = "one"): QueryRequest => ({ stream: "s", fields: ["f"], fleetId, from: to - 1000, to });

const render = () => renderHook(({ request }) => useQuery(request, [JSON.stringify(request)]), { initialProps: { request: at(10_000) } });

beforeEach(() => {
  vi.mocked(query).mockReset();
  useRefreshHealth.setState({ failing: {} });
});

describe("a refresh that fails", () => {
  it("keeps the data, says when it is from, and clears the mark when it recovers", async () => {
    vi.mocked(query).mockResolvedValueOnce(OK).mockResolvedValueOnce(FAILED).mockResolvedValueOnce(OK);
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.result.status).toBe("ok"));

    rerender({ request: at(40_000) });
    await waitFor(() => expect(result.current.result).toMatchObject({ status: "ok", refreshFailed: { dataFrom: 10_000 } }));
    expect(oldestStuck(useRefreshHealth.getState())).toBe(10_000);

    rerender({ request: at(70_000) });
    await waitFor(() => expect(result.current.result).not.toHaveProperty("refreshFailed", expect.anything()));
    await waitFor(() => expect(oldestStuck(useRefreshHealth.getState())).toBeNull());
  });

  it("shows the error instead when the question has changed", async () => {
    vi.mocked(query).mockResolvedValueOnce(OK).mockResolvedValueOnce(FAILED);
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.result.status).toBe("ok"));
    await act(async () => rerender({ request: at(40_000, "two") }));
    await waitFor(() => expect(result.current.result.status).toBe("error"));
  });
});
