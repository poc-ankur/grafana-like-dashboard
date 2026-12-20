/**
 * Ledger — variant B's style: one large headline sentence and a dominant
 * chart with breach annotations (docs/ui-revamp-plan.md P7), above the same
 * editable panel grid every other view reads, in Ledger's own layout
 * (ADR 0002).
 */

import { PanelGrid } from "../pages/PanelGrid";
import { LedgerChrome } from "./LedgerChrome";

export function LedgerView() {
  return (
    <>
      <LedgerChrome />
      <PanelGrid view="ledger" />
    </>
  );
}
