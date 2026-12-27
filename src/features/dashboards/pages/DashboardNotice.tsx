/**
 * Tells the user what happened to their saved work.
 *
 * A product whose claim is that it never misrepresents its data cannot quietly
 * swap a damaged dashboard for a fresh one, or quietly ignore an edit it
 * refused. So the store says what it did (DashboardNotice) and this banner says
 * it in words, with the way to get the original back. It is an alert because
 * it is about the user's own work and they will want to read it now.
 */

import { useState } from "react";
import { errorCopy } from "../../../shared/api/errorCopy";
import { askToSignIn, useSessionStatus } from "../../../shared/api/sessionStatus";
import { useSaveStatus, workProblem, type SaveProblem } from "../../../shared/storage/workspace";
import { showErrorToast } from "../../../shared/ui/errorToast";
import { useDashboard, type DashboardNotice as Notice } from "../data/dashboardsStore";
import { readBackup } from "../data/persistence";
import { Icon } from "../../../shared/ui/Icon";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function messageFor(notice: Notice): string {
  switch (notice.kind) {
    case "salvaged": {
      const lead = `Part of your saved dashboard could not be read. We kept ${plural(notice.kept, "panel", "panels")} and set aside ${notice.dropped} that ${notice.dropped === 1 ? "was" : "were"} damaged.`;
      return notice.backedUp
        ? `${lead} Your original is saved as a backup.`
        : `${lead} We could not save a backup, so your stored copy was left as it was.`;
    }
    case "reset":
      return notice.backedUp
        ? "Your saved dashboard could not be read, so we started a fresh one. Your original is saved as a backup."
        : "Your saved dashboard could not be read, so we started a fresh one. We could not save a backup, so your stored copy was left as it was.";
    case "dashboards-lost": {
      const lead = `${plural(notice.count, "saved dashboard", "saved dashboards")} could not be read and ${notice.count === 1 ? "is" : "are"} not shown. Your other dashboards loaded.`;
      return notice.backedUp
        ? `${lead} Your original is saved as a backup.`
        : `${lead} We could not save a backup, so your stored copy was left as it was.`;
    }
    case "edit-rejected":
      return "That change was not applied because it would have made the panel invalid. Nothing was changed or saved.";
  }
}

function saveMessage({ type, error }: SaveProblem): string {
  if (type === "conflict") return "Your saved work was changed somewhere else, so this change was not saved. Reload to see the latest.";
  if (type === "unread") return "Your saved work could not be read, so this change was not saved over it. Reload to try again.";
  if (error?.kind === "too-large") return "Your latest change was not saved: this is now too large to store. Remove something, and it will be saved again.";
  const reason = error ? `${errorCopy(error).heading} ` : "";
  const ref = error?.ref ? ` Ref ${error.ref}` : "";
  return `${reason}Your latest change could not be saved. It is still on screen, and your next change will try again.${ref}`;
}

const noticeButton = "min-h-[32px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] font-medium";

/** A save that did not happen is said, not left to be discovered on the next visit. */
function SaveNotice() {
  const problem = useSaveStatus(workProblem);
  const signedOut = useSessionStatus((s) => s.expired && !s.asking);
  if (!problem && !signedOut) return null;
  return (
    <div className="px-5 pt-4">
      <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-line-strong bg-warn/15 px-3.5 py-2.5 text-[13px] text-ink">
        <Icon name="error" className="text-[13px] text-warn-ink" />
        <p className="min-w-0 flex-1">
          {signedOut || !problem ? "You are signed out, so your changes are not being saved." : saveMessage(problem)}
        </p>
        {signedOut ? (
          <button type="button" onClick={askToSignIn} className={noticeButton}>
            Sign in
          </button>
        ) : (
          (problem?.type === "conflict" || problem?.type === "unread") && (
            <button type="button" onClick={() => window.location.reload()} className={noticeButton}>
              Reload
            </button>
          )
        )}
      </div>
    </div>
  );
}

export function DashboardNotice() {
  return (
    <>
      <SaveNotice />
      <SavedCopyNotice />
    </>
  );
}

function SavedCopyNotice() {
  const notice = useDashboard((s) => s.notice);
  const dismiss = useDashboard((s) => s.dismissNotice);
  const [noBackup, setNoBackup] = useState(false);

  if (!notice) return null;

  async function download() {
    let text: string | null;
    try {
      text = await readBackup();
    } catch {
      // Not the same as there being none.
      return showErrorToast({ message: "Your backup could not be fetched just now. It has not been touched.", action: { label: "Try again", run: () => void download() } });
    }
    if (!text) return setNoBackup(true);
    setNoBackup(false);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "byteprism-dashboard-backup.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  const hasBackup = notice.kind !== "edit-rejected" && notice.backedUp;

  return (
    <div className="px-5 pt-4">
      <div
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[var(--radius-control)] border border-line-strong bg-warn/15 px-3.5 py-2.5 text-[13px] text-ink"
      >
        <Icon name="error" className="text-[13px] text-warn-ink" />
        <p className="min-w-0 flex-1">
          {messageFor(notice)}
          {noBackup && " No backup was found to download."}
        </p>
        {hasBackup && (
          <button
            type="button"
            onClick={download}
            className="min-h-[32px] rounded-[var(--radius-control)] border border-line-strong bg-surface px-2.5 text-[13px] font-medium hover:bg-sunken"
          >
            Download backup
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="min-h-[32px] rounded-[var(--radius-control)] px-2.5 text-[13px] text-muted hover:text-ink"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
