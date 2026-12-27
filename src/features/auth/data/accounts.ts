/** What an admin can do with other people's accounts. */

import { errorLine } from "../../../shared/api/errorCopy";
import { request } from "../../../shared/api/request";

export interface Account {
  id: string;
  email: string;
  admin: boolean;
  createdAt: string;
}

export async function fetchAccounts(): Promise<{ accounts: Account[] } | { problem: string }> {
  const reply = await request<{ users: Account[] }>("/api/auth?action=users");
  return reply.ok ? { accounts: reply.data.users } : { problem: errorLine(reply.error) };
}

/** The temporary password is returned once and kept nowhere. */
export async function resetAccountPassword(userId: string): Promise<{ password: string } | { problem: string }> {
  const reply = await request<{ password: string }>("/api/auth?action=reset-password", { method: "POST", body: { userId } });
  return reply.ok ? { password: reply.data.password } : { problem: errorLine(reply.error) };
}
