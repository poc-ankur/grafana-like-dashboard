/** The admin's screen: the list, each action with its confirmation, the history
 *  and the states either list can be in. */

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../data/authStore";
import { UsersPage } from "./UsersPage";

const account = (id: string, email: string, status = "active", admin = false) => ({ id, email, admin, status, createdAt: "2026-12-01T00:00:00.000Z" });

let users: ReturnType<typeof account>[];
let events: object[];
let guests: object[];
let posted: [string, unknown][];
/** What the next POST or a failing GET answers instead. */
let refusal: { status: number; body: object } | null;
let reads: "ok" | "fail";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  users = [account("1", "admin@byteprism.com", "active", true), account("2", "rider@fleet.test"), account("3", "new@fleet.test", "password_not_set"), account("4", "gone@fleet.test", "disabled")];
  events = [];
  guests = [];
  posted = [];
  refusal = null;
  reads = "ok";
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const action = new URL(url, "http://local").searchParams.get("action")!;
    if (init?.method !== "POST") {
      if (reads === "fail") return json({ error: "broke" }, 500);
      return json(action === "users" ? { users, guests, guestTotal: guests.length } : { events });
    }
    posted.push([action, JSON.parse(String(init.body))]);
    if (refusal) return json(refusal.body, refusal.status);
    return json(action === "add-user" || action === "reset-password" ? { password: "temp-pass-123" } : { ok: true });
  });
  useAuth.setState({ user: "admin@byteprism.com", admin: true });
});

afterEach(() => vi.unstubAllGlobals());

const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));

async function open() {
  render(<UsersPage />);
  await screen.findByRole("list", { name: "Accounts" });
}

describe("UsersPage", () => {
  it("lists each account with its role and status, and offers nothing on your own", async () => {
    await open();
    const rows = within(screen.getByRole("list", { name: "Accounts" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/admin@byteprism\.com.*Admin · Active.*You/),
      expect.stringMatching(/rider@fleet\.test.*User · Active/),
      expect.stringMatching(/new@fleet\.test.*User · Password not set yet/),
      expect.stringMatching(/gone@fleet\.test.*User · Disabled/),
    ]);
    expect(screen.queryByRole("button", { name: "Delete admin@byteprism.com" })).toBeNull();
  });

  it("searches by email, and says when nothing matches", async () => {
    await open();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search users" }), "RIDER");
    expect(within(screen.getByRole("list", { name: "Accounts" })).getAllByRole("listitem")).toHaveLength(1);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search users" }), "zz");
    expect(screen.getByText("No user matches “RIDERzz”.")).toBeVisible();
  });

  it("adds a user, shows the temporary password once and copies it", async () => {
    await open();
    // userEvent provides a clipboard to read back.
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Email"), "Fresh@fleet.test");
    await user.selectOptions(screen.getByLabelText("Role"), "admin");
    await user.click(screen.getByRole("button", { name: "Add user" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Temporary password for fresh@fleet.test: temp-pass-123");
    expect(posted).toEqual([["add-user", { email: "Fresh@fleet.test", role: "admin" }]]);
    expect(screen.getByLabelText("Email")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe("temp-pass-123");
    expect(screen.getByRole("status")).toHaveTextContent("Copied.");
  });

  it("checks the address before asking, and shows the server's refusal", async () => {
    await open();
    await userEvent.type(screen.getByLabelText("Email"), "nope");
    await press("Add user");
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription("Enter a valid email address.");
    expect(posted).toEqual([]);

    refusal = { status: 409, body: { error: "That email already has an account.", code: "email_taken" } };
    await userEvent.type(screen.getByLabelText("Email"), "@fleet.test");
    await press("Add user");
    expect(await screen.findByRole("alert")).toHaveTextContent("That email already has an account.");
    expect(screen.getByLabelText("Email")).toHaveValue("nope@fleet.test");
  });

  it.each([
    ["Reset password for rider@fleet.test", "Confirm reset", "reset-password", { userId: "2" }],
    ["Make admin: rider@fleet.test", "Confirm role change", "set-role", { userId: "2", role: "admin" }],
    ["Disable rider@fleet.test", "Confirm disable", "set-disabled", { userId: "2", disabled: true }],
  ])("%s only after confirming", async (trigger, confirm, action, body) => {
    await open();
    await press(trigger);
    expect(posted).toEqual([]);
    expect(screen.getByRole("button", { name: confirm })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(posted).toEqual([[action, body]]);
  });

  it("gives focus back when a confirmation is left with Escape", async () => {
    await open();
    await press("Disable rider@fleet.test");
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Disable rider@fleet.test" })).toHaveFocus();
    expect(posted).toEqual([]);
  });

  it("enables a disabled user at once", async () => {
    await open();
    await press("Enable gone@fleet.test");
    expect(posted).toEqual([["set-disabled", { userId: "4", disabled: false }]]);
    expect(await screen.findByText("gone@fleet.test is enabled.")).toBeVisible();
  });

  it("deletes only once the address has been typed", async () => {
    await open();
    await press("Delete rider@fleet.test");
    const box = screen.getByLabelText("This cannot be undone. Type rider@fleet.test to delete it.");
    expect(box).toHaveFocus();
    await userEvent.type(box, "rider@fleet");
    expect(screen.getByRole("button", { name: "Delete user" })).toBeDisabled();
    await userEvent.type(box, ".test{Enter}");
    expect(posted).toEqual([["delete-user", { userId: "2" }]]);
  });

  it("lists demo guests, active and inactive, with nothing to press", async () => {
    guests = [
      { id: "g1", name: "aaa111", active: true, createdAt: "2026-12-30T08:00:00.000Z" },
      { id: "g2", name: "bbb222", active: false, createdAt: "2026-12-29T08:00:00.000Z" },
    ];
    await open();
    expect(screen.getByText(/1 active, 1 inactive, as of/)).toBeVisible();
    const list = screen.getByRole("list", { name: "Demo guests" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent(/Demo guest aaa111Active · started/);
    expect(rows[1]).toHaveTextContent(/Demo guest bbb222Inactive · started/);
    expect(within(list).queryByRole("button")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search users" }), "bbb");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });

  it("says when there are no demo guests", async () => {
    await open();
    expect(screen.getByText("No demo guests.")).toBeVisible();
  });

  it("shows the history in words, and says when there is none", async () => {
    await open();
    expect(await screen.findByText("No admin actions yet.")).toBeVisible();
    events = [
      { id: "2", at: "2026-12-29T10:00:00.000Z", adminEmail: "a@b.co", action: "role", userEmail: "rider@fleet.test", role: "admin" },
      { id: "1", at: "2026-12-29T09:00:00.000Z", adminEmail: "a@b.co", action: "add", userEmail: "rider@fleet.test", role: "user" },
    ];
    await press("Enable gone@fleet.test");
    const entries = within(await screen.findByRole("list", { name: "History" })).getAllByRole("listitem");
    expect(entries[0]).toHaveTextContent("a@b.co made rider@fleet.test an admin");
    expect(entries[1]).toHaveTextContent("a@b.co added rider@fleet.test as a user");
  });

  it("says it is loading, then that it failed, and can try again", async () => {
    reads = "fail";
    render(<UsersPage />);
    expect(screen.getByText("Loading users…")).toBeVisible();
    expect(screen.getByText("Loading history…")).toBeVisible();
    expect(await screen.findAllByRole("alert")).toHaveLength(2);
    reads = "ok";
    await press("Try again");
    await press("Reload history");
    expect(await screen.findByRole("list", { name: "Accounts" })).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says the list may be out of date when it cannot be read again", async () => {
    await open();
    reads = "fail";
    await press("Enable gone@fleet.test");
    expect(await screen.findByText(/The list could not be refreshed\./)).toBeVisible();
    expect(screen.getByRole("list", { name: "Accounts" })).toBeVisible();
  });

  it("shows nothing to someone who is not an admin", () => {
    useAuth.setState({ admin: false });
    render(<UsersPage />);
    expect(screen.getByText("Only an admin can manage users.")).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
