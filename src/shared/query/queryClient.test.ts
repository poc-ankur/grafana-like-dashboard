/**
 * Query scheduling. The Worker is replaced with a stub that records what it is
 * sent and answers only when told to, so the order requests reach it — and
 * when a slot is given back — can be asserted exactly.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QueryRequest, WorkerRequestMessage } from "./types";

class StubWorker {
  static instance: StubWorker | null = null;
  posted: WorkerRequestMessage[] = [];
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor() {
    StubWorker.instance = this;
  }
  postMessage(message: WorkerRequestMessage): void {
    this.posted.push(message);
  }
  reply(id: number): void {
    this.onmessage?.({ data: { id, response: { status: "empty", reason: "no-devices", tookMs: 1 } } } as MessageEvent);
  }
  /** The stream names in the order they were sent — each test tags its requests that way. */
  get order(): string[] {
    return this.posted.map((m) => m.request.stream);
  }
}

const req = (stream: string): QueryRequest => ({ stream, fields: ["f"], from: 0, to: 1 });

let client: typeof import("./queryClient");

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", StubWorker);
  client = await import("./queryClient");
  client.resetQueryClientForTests();
  client.setFaults({ latencyMs: [0, 0], errorRate: 0, forced: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  StubWorker.instance = null;
});

const tick = () => vi.advanceTimersByTimeAsync(1);

describe("query scheduling", () => {
  it("sends one request at a time", async () => {
    void client.query(req("a"));
    void client.query(req("b"));
    await tick();
    expect(StubWorker.instance!.order).toEqual(["a"]);
  });

  it("sends a high-priority request ahead of normal ones that were queued first", async () => {
    void client.query(req("first")); // goes straight out
    void client.query(req("panel-1"));
    void client.query(req("panel-2"));
    void client.query(req("header"), undefined, { priority: "high" });
    await tick();

    const w = StubWorker.instance!;
    w.reply(w.posted[0]!.id);
    await tick();
    expect(w.order).toEqual(["first", "header"]);

    w.reply(w.posted[1]!.id);
    await tick();
    w.reply(w.posted[2]!.id);
    await tick();
    expect(w.order).toEqual(["first", "header", "panel-1", "panel-2"]);
  });

  it("keeps first-come-first-served within one priority", async () => {
    void client.query(req("a"));
    void client.query(req("h1"), undefined, { priority: "high" });
    void client.query(req("h2"), undefined, { priority: "high" });
    await tick();
    const w = StubWorker.instance!;
    w.reply(w.posted[0]!.id);
    await tick();
    w.reply(w.posted[1]!.id);
    await tick();
    expect(w.order).toEqual(["a", "h1", "h2"]);
  });

  it("an aborted request that was still waiting is never sent", async () => {
    void client.query(req("a"));
    const controller = new AbortController();
    const doomed = client.query(req("doomed"), controller.signal);
    void client.query(req("c"));
    await tick();
    controller.abort();
    await expect(doomed).rejects.toBeInstanceOf(client.AbortError);

    const w = StubWorker.instance!;
    w.reply(w.posted[0]!.id);
    await tick();
    expect(w.order).toEqual(["a", "c"]);
  });

  it("an aborted request that was already sent still gives its slot back when the Worker replies", async () => {
    const controller = new AbortController();
    const sentOne = client.query(req("sent"), controller.signal);
    void client.query(req("next"));
    await tick();
    controller.abort();
    await expect(sentOne).rejects.toBeInstanceOf(client.AbortError);

    const w = StubWorker.instance!;
    expect(w.order).toEqual(["sent"]); // slot still held until the reply
    w.reply(w.posted[0]!.id);
    await tick();
    expect(w.order).toEqual(["sent", "next"]);
  });

  it("a Worker that never answers cannot freeze the queue: the watchdog releases the slot", async () => {
    void client.query(req("lost"));
    void client.query(req("after"));
    await tick();
    expect(StubWorker.instance!.order).toEqual(["lost"]);

    await vi.advanceTimersByTimeAsync(client.WATCHDOG_MS + 1);
    expect(StubWorker.instance!.order).toEqual(["lost", "after"]);
  });
});

// Regression: the live ticker moves every panel's query window each 5s, which
// aborts and re-queues any query not yet answered. When the whole board takes
// longer than one tick to answer, the queries at the back of the line were
// cancelled before they ever got a turn, so some panels never loaded. The ticker
// skips a beat while queries are outstanding; this is what it asks.
describe("outstanding queries", () => {
  it("counts a query from the moment it is asked until it is answered", async () => {
    expect(client.busyQueryCount()).toBe(0);
    void client.query(req("a"));
    expect(client.busyQueryCount()).toBe(1); // asked, not yet sent: still busy
    await tick();
    expect(client.busyQueryCount()).toBe(1); // with the Worker, unanswered

    StubWorker.instance!.reply(StubWorker.instance!.posted[0]!.id);
    await tick();
    expect(client.busyQueryCount()).toBe(0);
  });

  it("counts every one that is waiting, not just the one with the Worker", async () => {
    void client.query(req("a"));
    void client.query(req("b"));
    void client.query(req("c"));
    await tick();
    expect(client.busyQueryCount()).toBe(3);
  });

  it("stops counting a query that was aborted, whether it was queued or already sent", async () => {
    const queued = new AbortController();
    const sentOne = new AbortController();
    void client.query(req("sent"), sentOne.signal).catch(() => {});
    void client.query(req("queued"), queued.signal).catch(() => {});
    await tick();

    queued.abort();
    sentOne.abort();

    expect(client.busyQueryCount()).toBe(0);
  });

  // A reply that never comes must not stop the live updates for good.
  it("stops counting a query that has gone unanswered for too long", async () => {
    void client.query(req("lost"));
    await tick();
    expect(client.busyQueryCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(15_001);
    expect(client.busyQueryCount()).toBe(0);
  });
});
