/** A failure's reply: the right status, a reference that is also in the log, and no cause. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DbNotConfigured, DbUnreachable, isOutage } from "./db.js";
import { guarded } from "./http.js";

const log = vi.spyOn(console, "error");
beforeEach(() => void log.mockReset().mockImplementation(() => {}));
afterEach(() => vi.unstubAllGlobals());

const failing = (error: unknown) => guarded("query", () => Promise.reject(error));

describe("guarded", () => {
  it.each([
    ["a bug", new Error("relation secret_table does not exist"), 500, "server_fault"],
    ["an outage", new DbUnreachable(new Error("connect to secret_table host")), 503, "db_unavailable"],
    ["no database", new DbNotConfigured(), 503, "db_not_configured"],
  ])("answers %s with its own status and code", async (_, error, status, code) => {
    const response = await failing(error);
    const text = await response.text();
    const body = JSON.parse(text);
    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toMatchObject({ code, ref: expect.stringMatching(/^[0-9a-f]{8}$/) });
    expect(text).not.toMatch(/secret_table|DATABASE_URL/);
    expect(log.mock.calls[0]!.join(" ")).toContain(body.ref);
    expect(log.mock.calls[0]!.join(" ")).toContain(error.message);
  });
});

describe("isOutage", () => {
  const dbError = (message: string, extra: object = {}) => Object.assign(new Error(message), extra);

  it("knows a database that did not answer from a statement that is wrong", () => {
    expect(isOutage(dbError("Error connecting to database: x", { sourceError: new TypeError("fetch failed") }))).toBe(true);
    expect(isOutage(dbError("Server error (HTTP status 503): asleep"))).toBe(true);
    expect(isOutage(dbError("shutting down", { code: "57P01" }))).toBe(true);
    expect(isOutage(dbError("syntax error", { code: "42601" }))).toBe(false);
    expect(isOutage(new Error("The database has not been set up"))).toBe(false);
  });

  it("sees through the real driver when the network is down", async () => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://u:p@db.example.test/x");
    vi.stubGlobal("__byteprismDb", undefined);
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    const db = await import("./db.js");
    await expect(db.getDb().query("SELECT 1")).rejects.toMatchObject({ name: "DbUnreachable" });
    vi.unstubAllEnvs();
  });
});
