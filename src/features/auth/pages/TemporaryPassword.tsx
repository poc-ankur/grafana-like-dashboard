/** A temporary password, shown this once for the admin to pass on. */

import { useState } from "react";
import { button } from "./styles";

export function TemporaryPassword({ email, password }: { email: string; password: string }) {
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-[var(--radius-control)] bg-accent-weak p-3">
      <p role="status" className="min-w-0 flex-1 text-[14px] text-ink">
        Temporary password for {email}: <code className="font-mono font-semibold break-all select-all">{password}</code>. It is shown only once.
        {copy === "copied" && " Copied."}
        {copy === "failed" && " Could not copy. Select it and copy it yourself."}
      </p>
      <button type="button" className={button} onClick={() => void onCopy()}>
        Copy
      </button>
    </div>
  );
}
