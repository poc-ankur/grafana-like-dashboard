/** Who is signed in, when the server's answers arrive out of order. */

import { afterEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "./authStore";

afterEach(() => vi.unstubAllGlobals());

describe("restore", () => {
  it("does not sign out someone who signed in while it was still waiting", async () => {
    let answerRestore: (response: Response) => void = () => {};
    vi.stubGlobal("fetch", (url: string) =>
      url === "/api/auth"
        ? new Promise<Response>((resolve) => (answerRestore = resolve))
        : Promise.resolve(new Response(JSON.stringify({ user: { id: "1", email: "a@b.test", guest: false } }))),
    );
    const restoring = useAuth.getState().restore();
    await useAuth.getState().login("a@b.test", "password-1");
    answerRestore(new Response(JSON.stringify({ user: null, serverNow: Date.now() })));
    await restoring;
    expect(useAuth.getState().user).toBe("a@b.test");
  });
});

describe("logout", () => {
  it.each([
    ["the server refuses", async () => new Response("", { status: 503 })],
    ["the network is down", async () => Promise.reject(new TypeError("offline"))],
  ])("stays signed in and says so when %s", async (_, fetch) => {
    useAuth.setState({ user: "a@b.test" });
    vi.stubGlobal("fetch", fetch);
    await expect(useAuth.getState().logout()).resolves.toBe(false);
    expect(useAuth.getState().user).toBe("a@b.test");
  });
});
