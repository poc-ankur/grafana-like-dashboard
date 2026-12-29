/** Who did what to whom, newest first. */

import type { AdminEvent } from "../data/accounts";

function sentence({ action, userEmail, role }: AdminEvent): string {
  if (action === "role") return role === "admin" ? `made ${userEmail} an admin` : `made ${userEmail} a user`;
  if (action === "add") return `added ${userEmail} as ${role === "admin" ? "an admin" : "a user"}`;
  if (action === "reset") return `reset the password of ${userEmail}`;
  return `${{ disable: "disabled", enable: "enabled", delete: "deleted" }[action]} ${userEmail}`;
}

interface AdminHistoryProps {
  /** Null until it has been read. */
  events: AdminEvent[] | null;
  problem: string | null;
  onRetry: () => void;
}

export function AdminHistory({ events, problem, onRetry }: AdminHistoryProps) {
  return (
    <section aria-labelledby="history-heading" className="mt-6">
      <h2 id="history-heading" className="text-[16px] font-semibold text-ink">
        History
      </h2>
      {problem && (
        <p role="alert" className="mt-2 text-[13px] text-crit-ink">
          {/* What is listed below may be out of date: say so. */}
          {events ? "The history could not be refreshed. " : ""}
          {problem}{" "}
          <button type="button" className="underline" onClick={onRetry}>
            Reload history
          </button>
        </p>
      )}
      {!events && !problem && (
        <p role="status" className="mt-2 text-[14px] text-muted">
          Loading history…
        </p>
      )}
      {events?.length === 0 && <p className="mt-2 text-[14px] text-muted">No admin actions yet.</p>}
      {events && events.length > 0 && (
        <ol aria-labelledby="history-heading" className="mt-2 divide-y divide-line rounded-[var(--radius-panel)] border border-line bg-surface">
          {events.map((event) => (
            <li key={event.id} className="px-4 py-2.5 text-[13px] break-words text-ink">
              {event.adminEmail} {sentence(event)}
              <time dateTime={event.at} className="block text-[12px] text-muted">
                {new Date(event.at).toLocaleString()}
              </time>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
