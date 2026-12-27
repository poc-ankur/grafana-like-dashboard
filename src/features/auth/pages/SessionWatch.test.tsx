/** An unused screen is signed out; a used one says so to the server. */

import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSessionStatus } from "../../../shared/api/sessionStatus";
import { useAuth } from "../data/authStore";
import { ACTIVITY_PING_MS, CHECK_MS, SessionWatch } from "./SessionWatch";

const MINUTE = 60_000;
let calls: string[];
let answer: { user: object | null; endsInMs: number };

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  answer = { user: { id: "1", email: "a@b.test", guest: false, admin: false }, endsInMs: 15 * MINUTE };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify(answer));
  });
  useAuth.setState({ user: "a@b.test", endsAt: Date.now() + 15 * MINUTE });
  useSessionStatus.setState({ expired: false, asking: false });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("SessionWatch", () => {
  it("tells the server about use, at most once a minute", async () => {
    render(<SessionWatch />);
    window.dispatchEvent(new Event("keydown"));
    expect(calls).toEqual([]);
    await wait(ACTIVITY_PING_MS);
    window.dispatchEvent(new Event("keydown"));
    window.dispatchEvent(new Event("pointerdown"));
    await wait(0);
    expect(calls).toEqual(["POST /api/auth?action=activity"]);
  });

  it("sends nothing while nobody touches the app, then asks to sign in again", async () => {
    render(<SessionWatch />);
    await wait(14 * MINUTE);
    expect(calls).toEqual([]);
    answer = { user: null, endsInMs: 0 };
    await wait(MINUTE + CHECK_MS);
    expect(calls).toEqual(["GET /api/auth"]);
    expect(useSessionStatus.getState().asking).toBe(true);
    expect(useAuth.getState().user).toBe("a@b.test");
  });

  it("carries on when another tab kept the session alive", async () => {
    render(<SessionWatch />);
    await wait(15 * MINUTE + CHECK_MS);
    expect(useSessionStatus.getState().asking).toBe(false);
    expect(useAuth.getState().endsAt).toBeGreaterThan(Date.now());
  });
});
