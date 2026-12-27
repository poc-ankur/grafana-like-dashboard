/**
 * Query scheduling. fetch is replaced with a stub that records what it is asked
 * and answers only when told to, so the order requests leave in — and when a
 * slot is given back — can be asserted exactly.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "./queryClient";
import type { QueryRequest } from "./types";

interface Sent {
  request: QueryRequest;
  signal: AbortSignal;
  reply: (body?: unknown, status?: number) => void;
  drop: () => void;
}

let sent: Sent[] = [];

const stubFetch = (url: string, init: { signal: AbortSignal }) =>
  new Promise<Response>((resolve, reject) => {
    sent.push({
      request: JSON.parse(new URL(url, "http://app.test").searchParams.get("q")!) as QueryRequest,
      signal: init.signal,
      reply: (body = { status: "empty", reason: "no-devices", tookMs: 1 }, status = 200) => resolve(new Response(JSON.stringify(body), { status })),
      drop: () => reject(new TypeError("offline")),
    });
    init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });

/** The stream names in the order they were sent — each test tags its requests that way. */
const order = () => sent.map((s) => s.request.stream);
const req = (stream: string): QueryRequest => ({ stream, fields: ["f"], from: 0, to: 1 });
const tick = () => vi.advanceTimersByTimeAsync(1);
/** Fill every connection, so the next requests have to wait. */
const fill = () => {
  for (let i = 0; i < client.MAX_IN_FLIGHT; i++) void client.query(req(`busy-${i}`)).catch(() => {});
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", stubFetch);
  sent = [];
  client.resetQueryClientForTests();
  client.setFaults({ latencyMs: [0, 0], errorRate: 0, forced: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("query scheduling", () => {
  it("sends a few requests at a time, not the whole page at once", async () => {
    fill();
    void client.query(req("extra"));
    await tick();
    expect(sent).toHaveLength(client.MAX_IN_FLIGHT);
    sent[0]!.reply();
    await tick();
    expect(order().at(-1)).toBe("extra");
  });

  it("sends a high-priority request ahead of normal ones queued first, then first come first served", async () => {
    fill();
    void client.query(req("panel-1"));
    void client.query(req("panel-2"));
    void client.query(req("header-1"), undefined, { priority: "high" });
    void client.query(req("header-2"), undefined, { priority: "high" });
    await tick();
    for (let i = 0; i < 4; i++) {
      sent[i]!.reply();
      await tick();
    }
    expect(order().slice(client.MAX_IN_FLIGHT)).toEqual(["header-1", "header-2", "panel-1", "panel-2"]);
  });

  it("never sends an aborted request that was still waiting", async () => {
    fill();
    const controller = new AbortController();
    const doomed = client.query(req("doomed"), controller.signal);
    void client.query(req("kept"));
    await tick();
    controller.abort();
    await expect(doomed).rejects.toBeInstanceOf(client.AbortError);
    sent[0]!.reply();
    await tick();
    expect(order()).not.toContain("doomed");
    expect(order()).toContain("kept");
  });

  it("cancels the fetch of an aborted request and reuses its connection", async () => {
    const controller = new AbortController();
    const first = client.query(req("sent"), controller.signal);
    await tick();
    controller.abort();
    await expect(first).rejects.toBeInstanceOf(client.AbortError);
    expect(sent[0]!.signal.aborted).toBe(true);
    await tick();
    fill();
    await tick();
    expect(sent).toHaveLength(client.MAX_IN_FLIGHT + 1);
  });

  it("reports an unanswered request as failed rather than waiting for ever", async () => {
    const answer = client.query(req("lost"));
    await vi.advanceTimersByTimeAsync(client.WATCHDOG_MS + 1);
    await expect(answer).resolves.toMatchObject({ status: "error", error: { code: "server-fault" } });
  });
});

describe("failures", () => {
  it.each([
    ["the server refuses", (s: Sent) => s.reply({ error: "unavailable" }, 503)],
    ["the network drops", (s: Sent) => s.drop()],
  ])("answers with an error when %s", async (_, fail) => {
    const answer = client.query(req("a"));
    await tick();
    fail(sent[0]!);
    // Tried once more, in the same connection, before anyone is told.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent).toHaveLength(2);
    fail(sent[1]!);
    await expect(answer).resolves.toMatchObject({ status: "error", error: { heading: expect.any(String) } });
  });

  it("gives up within the time limit, second try included, and frees the connection", async () => {
    const answer = client.query(req("a"));
    await tick();
    sent[0]!.reply({}, 503);
    await vi.advanceTimersByTimeAsync(client.WATCHDOG_MS);
    await expect(answer).resolves.toMatchObject({ status: "error" });
    sent = [];
    fill();
    await tick();
    expect(sent).toHaveLength(client.MAX_IN_FLIGHT);
  });

  it.each(["error", "empty"] as const)("shows the forced %s state without calling the server", async (forced) => {
    client.setFaults({ forced });
    const answer = client.query(req("a"));
    await tick();
    await expect(answer).resolves.toMatchObject({ status: forced });
    expect(sent).toHaveLength(0);
  });
});

// The live ticker moves every panel's query window, which aborts and re-queues
// any query not yet answered, so it skips a beat while queries are outstanding.
describe("outstanding queries", () => {
  it("counts a query from the moment it is asked until it is answered", async () => {
    expect(client.busyQueryCount()).toBe(0);
    void client.query(req("a"));
    expect(client.busyQueryCount()).toBe(1);
    await tick();
    sent[0]!.reply();
    await tick();
    expect(client.busyQueryCount()).toBe(0);
  });

  it("counts every one that is waiting, and stops counting an aborted one", async () => {
    fill();
    const controller = new AbortController();
    void client.query(req("waiting"), controller.signal).catch(() => {});
    await tick();
    expect(client.busyQueryCount()).toBe(client.MAX_IN_FLIGHT + 1);
    controller.abort();
    expect(client.busyQueryCount()).toBe(client.MAX_IN_FLIGHT);
  });
});
