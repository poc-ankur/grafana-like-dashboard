/** What an admin can do with other people's accounts (ADR 0012). */

import type { ApiError } from "../../../shared/api/apiError";
import { errorLine } from "../../../shared/api/errorCopy";
import { request } from "../../../shared/api/request";

export type Role = "admin" | "user";
export type Status = "active" | "disabled" | "password_not_set";

export interface Account {
  id: string;
  email: string;
  admin: boolean;
  status: Status;
  createdAt: string;
}

/** A demo workspace: listed, never managed. */
export interface Guest {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
}

export interface Listing {
  accounts: Account[];
  guests: Guest[];
  /** May be more than are listed. */
  guestTotal: number;
  /** When this was read: "active" is only true as of then. */
  readAt: number;
}

export interface AdminEvent {
  id: string;
  at: string;
  adminEmail: string;
  action: "add" | "role" | "disable" | "enable" | "delete" | "reset";
  userEmail: string;
  role: Role | null;
}

/** The refusals the server words for the admin. The rest is ours. */
const SERVER_WORDS = new Set(["invalid", "email_taken", "not_found"]);

const problemLine = (error: ApiError): string => (error.serverText && error.code && SERVER_WORDS.has(error.code) ? error.serverText : errorLine(error));

type Reply<T> = T | { problem: string };

async function post<T>(action: string, body: object): Promise<Reply<T>> {
  const reply = await request<T>(`/api/auth?action=${action}`, { method: "POST", body });
  return reply.ok ? reply.data : { problem: problemLine(reply.error) };
}

export async function fetchAccounts(): Promise<Reply<Listing>> {
  const reply = await request<{ users: Account[]; guests: Guest[]; guestTotal: number }>("/api/auth?action=users");
  if (!reply.ok) return { problem: errorLine(reply.error) };
  const { users, guests, guestTotal } = reply.data;
  return { accounts: users, guests, guestTotal, readAt: Date.now() };
}

export async function fetchHistory(): Promise<Reply<{ events: AdminEvent[] }>> {
  const reply = await request<{ events: AdminEvent[] }>("/api/auth?action=history");
  return reply.ok ? { events: reply.data.events } : { problem: errorLine(reply.error) };
}

/** A temporary password is returned once and kept nowhere. */
export const addAccount = (email: string, role: Role) => post<{ password: string }>("add-user", { email, role });
export const resetAccountPassword = (userId: string) => post<{ password: string }>("reset-password", { userId });
export const setAccountRole = (userId: string, role: Role) => post<{ ok: true }>("set-role", { userId, role });
export const setAccountDisabled = (userId: string, disabled: boolean) => post<{ ok: true }>("set-disabled", { userId, disabled });
export const deleteAccount = (userId: string) => post<{ ok: true }>("delete-user", { userId });
