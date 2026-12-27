/** Changing your own password. */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "../data/authStore";
import { ChangePasswordPage } from "./ChangePasswordPage";

let sent: unknown[];
let answer: { status: number; body: object };

beforeEach(() => {
  sent = [];
  answer = { status: 200, body: { ok: true } };
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
  useAuth.setState({ user: "a@b.test", guest: false });
});

afterEach(() => vi.unstubAllGlobals());

async function submit(current: string, next: string, repeat = next) {
  if (current) await userEvent.type(screen.getByLabelText("Current password"), current);
  if (next) await userEvent.type(screen.getByLabelText("New password"), next);
  if (repeat) await userEvent.type(screen.getByLabelText("Repeat new password"), repeat);
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
}

describe("ChangePasswordPage", () => {
  it("sends the current and new password and says it is done", async () => {
    render(<ChangePasswordPage />);
    await submit("admin", "a brand new one");
    expect(await screen.findByRole("status")).toHaveTextContent("Your password was changed.");
    expect(sent).toEqual([{ current: "admin", next: "a brand new one" }]);
    expect(screen.getByLabelText("New password")).toHaveValue("");
  });

  it("sends nothing while the new passwords are short or differ", async () => {
    render(<ChangePasswordPage />);
    await submit("admin", "short", "other");
    expect(screen.getByText("Use at least 8 characters.")).toBeVisible();
    expect(screen.getByText("The two new passwords do not match.")).toBeVisible();
    expect(screen.getByLabelText("New password")).toHaveFocus();
    expect(sent).toEqual([]);
  });

  it("shows why the server refused", async () => {
    answer = { status: 400, body: { error: "Your current password is wrong.", code: "wrong_credentials" } };
    render(<ChangePasswordPage />);
    await submit("nope", "a brand new one");
    expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is wrong.");
  });

  it("has nothing to change for a demo", () => {
    useAuth.setState({ guest: true });
    render(<ChangePasswordPage />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
