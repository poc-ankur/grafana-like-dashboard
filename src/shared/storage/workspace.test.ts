/** Saves go in order, carry the revision, and never overwrite what was not read. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionRestored, useSessionStatus } from "../api/sessionStatus";
import { get, resetWorkspace, resumeSaves, set, useSaveStatus, workProblem } from "./workspace";

const KEY = "byteprism.dashboard";
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fetch = vi.fn();
const bodies = () => fetch.mock.calls.filter(([, init]) => init?.method === "PUT").map(([, init]) => JSON.parse(init.body));

const problem = () => workProblem(useSaveStatus.getState())?.type;

beforeEach(() => {
  resetWorkspace();
  sessionRestored();
  fetch.mockReset();
  vi.stubGlobal("fetch", fetch);
});

describe("workspace documents", () => {
  it("reads a document, and undefined when there is none", async () => {
    fetch.mockResolvedValueOnce(reply({ data: { a: 1 }, revision: 3 })).mockResolvedValueOnce(reply({ data: null, revision: 0 }));
    await expect(get(KEY)).resolves.toEqual({ a: 1 });
    await expect(get("byteprism.assistant")).resolves.toBeUndefined();
  });

  it("sends the revision it read, and only the newest of quick edits", async () => {
    fetch.mockResolvedValueOnce(reply({ data: null, revision: 0 }));
    await get(KEY);
    fetch.mockImplementation(async () => reply({ revision: fetch.mock.calls.length - 1 }));
    const first = set(KEY, { v: 1 });
    void set(KEY, { v: 2 });
    void set(KEY, { v: 3 });
    await first;
    expect(bodies()).toEqual([
      { data: { v: 1 }, baseRevision: 0 },
      { data: { v: 3 }, baseRevision: 1 },
    ]);
  });

  it("never writes a document it could not read", async () => {
    fetch.mockResolvedValueOnce(reply({ error: "broke" }, 500));
    await expect(get(KEY)).rejects.toThrow();
    await expect(set(KEY, { starter: true })).rejects.toThrow("never read");
    expect(bodies()).toEqual([]);
    expect(problem()).toBe("unread");
  });

  it("reports a change made elsewhere and a failed save, and recovers from the latter", async () => {
    fetch.mockResolvedValueOnce(reply({ data: null, revision: 0 }));
    await get(KEY);
    fetch.mockResolvedValueOnce(reply({}, 503));
    await expect(set(KEY, {})).rejects.toThrow();
    expect(problem()).toBe("failed");
    fetch.mockResolvedValueOnce(reply({ revision: 1 }));
    await set(KEY, {});
    expect(problem()).toBeUndefined();
    fetch.mockResolvedValueOnce(reply({}, 409));
    await expect(set(KEY, {})).rejects.toThrow();
    expect(problem()).toBe("conflict");
  });

  // Regression: one flag covered every document.
  it("does not clear the warning about one document when another is saved", async () => {
    fetch.mockImplementation(async () => reply({ data: null, revision: 0 }));
    await get(KEY);
    await get("byteprism.preferences");
    fetch.mockResolvedValueOnce(reply({}, 500));
    await expect(set(KEY, {})).rejects.toThrow();
    fetch.mockResolvedValueOnce(reply({ revision: 1 }));
    await set("byteprism.preferences", {});
    expect(problem()).toBe("failed");
  });
});

// Regression: the change was dropped, and the user told the next one would save it.
describe("when the session ends", () => {
  const signedOut = () => reply({ error: "signed out", code: "signed_out" }, 401);

  beforeEach(async () => {
    fetch.mockResolvedValueOnce(reply({ data: null, revision: 4 }));
    await get(KEY);
  });

  it("holds the newest change, asks for a sign-in, and saves it afterwards", async () => {
    fetch.mockImplementation(async () => signedOut());
    await expect(set(KEY, { v: 1 })).rejects.toThrow();
    await expect(set(KEY, { v: 2 })).rejects.toThrow();
    expect(useSessionStatus.getState()).toEqual({ expired: true, asking: true });
    expect(problem()).toBeUndefined();

    fetch.mockReset().mockResolvedValue(reply({ revision: 5 }));
    await resumeSaves();
    expect(bodies()).toEqual([{ data: { v: 2 }, baseRevision: 4 }]);
    expect(useSessionStatus.getState().expired).toBe(false);
    await resumeSaves();
    expect(bodies()).toHaveLength(1);
  });

  it("does not hold a save whose caller handles the failure", async () => {
    fetch.mockResolvedValueOnce(signedOut());
    await expect(set(KEY, { imported: true }, { hold: false })).rejects.toThrow();
    fetch.mockReset();
    await resumeSaves();
    expect(fetch).not.toHaveBeenCalled();
  });
});
