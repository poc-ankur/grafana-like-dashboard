/** The admin's list of accounts and password reset. */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../data/authStore";
import { UsersPage } from "./UsersPage";

const users = [
  { id: "1", email: "admin@byteprism.com", admin: true, createdAt: "2026-12-01T00:00:00.000Z" },
  { id: "2", email: "rider@fleet.test", admin: false, createdAt: "2026-12-02T00:00:00.000Z" },
];
let posted: unknown[];

beforeEach(() => {
  posted = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(JSON.stringify({ users }));
    posted.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ password: "temp-pass-123" }));
  });
  useAuth.setState({ user: "admin@byteprism.com", admin: true });
});

afterEach(() => vi.unstubAllGlobals());

describe("UsersPage", () => {
  it("resets another user's password only after confirming, and shows it once", async () => {
    render(<UsersPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Reset password for rider@fleet.test" }));
    expect(posted).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Confirm reset" }));
    expect(await screen.findByRole("status")).toHaveTextContent("temp-pass-123");
    expect(posted).toEqual([{ userId: "2" }]);
    // Nobody resets themselves from here.
    expect(screen.queryByRole("button", { name: "Reset password for admin@byteprism.com" })).toBeNull();
  });

  it("shows nothing to someone who is not an admin", () => {
    useAuth.setState({ admin: false });
    render(<UsersPage />);
    expect(screen.getByText("Only an admin can manage users.")).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
