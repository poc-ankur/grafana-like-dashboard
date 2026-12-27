/** Every way a request can fail, what is tried again, and what the user reads. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorCopy, errorLine } from "./errorCopy";
import { errorWithoutReply } from "./apiError";
import { READ_TIMEOUT_MS, request, RETRY_WAIT_MS } from "./request";
import { sessionRestored, stopAsking, useSessionStatus } from "./sessionStatus";

const fetch = vi.fn();
const reply = (status: number, body: unknown = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const hang = (_: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new DOMException("x", "AbortError"))));

/** Runs past the pause before a second try. */
async function settle<T>(result: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS[1] + 1);
  return result;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetch.mockReset();
  vi.stubGlobal("fetch", fetch);
  useSessionStatus.setState({ expired: false, asking: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what a failure means", () => {
  it.each([
    [400, "bad-request"],
    [401, "signed-out"],
    [403, "forbidden"],
    [404, "not-found"],
    [405, "bad-request"],
    [409, "conflict"],
    [413, "too-large"],
    [429, "too-many"],
    [500, "server-fault"],
    [502, "upstream"],
    [503, "unavailable"],
    [504, "upstream"],
    [507, "server-fault"],
  ])("reads a %i as %s, whether or not it came with JSON", async (status, kind) => {
    for (const body of [{ error: "x", code: "c", ref: "7f3a91c2" }, "<html>Gateway</html>"]) {
      fetch.mockImplementation(async () => reply(status, body));
      const result = await settle(request("/api/x"));
      expect(result).toMatchObject({ ok: false, error: { kind, status } });
    }
  });

  it("keeps the server's code and reference, but not a reference that is not one", async () => {
    fetch.mockResolvedValueOnce(reply(500, { error: "x", code: "server_fault", ref: "7f3a91c2" }));
    expect(await request("/api/x")).toMatchObject({ error: { code: "server_fault", ref: "7f3a91c2" } });
    fetch.mockResolvedValueOnce(reply(500, { ref: "<b>call this number</b>" }));
    expect(await request("/api/x")).toMatchObject({ error: { ref: null } });
  });

  it("does not take a page for data", async () => {
    fetch.mockResolvedValueOnce(reply(200, "<html>"));
    expect(await request("/api/x")).toMatchObject({ ok: false, error: { kind: "bad-reply" } });
  });

  it("tells no network, a slow server and a cancelled request apart", async () => {
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    expect(await settle(request("/api/x"))).toMatchObject({ error: { kind: "offline" } });

    fetch.mockReset().mockImplementation(hang);
    const slow = request("/api/x");
    await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS + 1);
    expect(await slow).toMatchObject({ error: { kind: "timeout" } });

    const caller = new AbortController();
    const dropped = request("/api/x", { signal: caller.signal });
    caller.abort();
    expect(await dropped).toMatchObject({ error: { kind: "cancelled" } });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe("trying again", () => {
  it.each([502, 503, 504])("reads once more after a %i, and no more than that", async (status) => {
    fetch.mockImplementationOnce(async () => reply(status)).mockImplementationOnce(async () => reply(200, { fine: true }));
    expect(await settle(request("/api/x"))).toEqual({ ok: true, data: { fine: true } });
    fetch.mockReset().mockImplementation(async () => reply(status));
    await settle(request("/api/x"));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 429, 500])("does not repeat a read after a %i", async (status) => {
    fetch.mockImplementation(async () => reply(status));
    await settle(request("/api/x"));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["POST", "PUT"] as const)("never repeats a %s, whatever happens", async (method) => {
    fetch.mockImplementationOnce(async () => reply(503)).mockRejectedValueOnce(new TypeError("offline"));
    await settle(request("/api/x", { method, body: {} }));
    await settle(request("/api/x", { method, body: {} }));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("sends nothing more once cancelled while waiting", async () => {
    fetch.mockImplementation(async () => reply(503));
    const caller = new AbortController();
    const result = request("/api/x", { signal: caller.signal });
    await vi.advanceTimersByTimeAsync(1);
    caller.abort();
    expect(await settle(result)).toMatchObject({ error: { kind: "cancelled" } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("an ended session", () => {
  it("is asked about once, and not again after the user closes the dialog", async () => {
    fetch.mockImplementation(async () => reply(401, { code: "signed_out" }));
    await Promise.all([request("/api/a"), request("/api/b")]);
    expect(useSessionStatus.getState()).toEqual({ expired: true, asking: true });
    stopAsking();
    await request("/api/c");
    expect(useSessionStatus.getState()).toEqual({ expired: true, asking: false });
    sessionRestored();
    expect(useSessionStatus.getState()).toEqual({ expired: false, asking: false });
  });

  it("is not what a wrong password means", async () => {
    fetch.mockResolvedValueOnce(reply(401, { code: "wrong_credentials" }));
    await request("/api/auth?action=login", { method: "POST" });
    expect(useSessionStatus.getState().expired).toBe(false);
  });
});

describe("wording", () => {
  it("gives the reference when there is one, and never the server's own text", () => {
    const error = { ...errorWithoutReply("offline"), kind: "server-fault" as const, status: 500, ref: "7f3a91c2", serverText: "relation users" };
    expect(errorCopy(error)).toEqual({ heading: "We blew a fuse.", body: "Something broke on the server. Try again. Ref 7f3a91c2" });
    expect(errorLine(errorWithoutReply("offline"))).toBe("No signal. The server could not be reached. Check your connection and try again.");
  });
});
