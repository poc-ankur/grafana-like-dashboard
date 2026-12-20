/**
 * Switches for UI that is built and tested but deliberately not shown yet.
 * Flip one to `true` to bring the control back — nothing else needs to change,
 * because the handlers, state and commands behind each one are still wired up.
 *
 * Typed as `boolean` (not the literal `false`) so the guarded JSX is still
 * type-checked and is not flagged as unreachable.
 */

/** "Share" buttons: copy the current URL (scope, range and view live in it).
 *  Used by the dashboard header (DashboardPage) and the Orbit hero (OrbitChrome). */
export const SHOW_SHARE: boolean = false;

/** "Auto-fit panels": the Board toolbar button (PanelGrid) and the matching
 *  command-palette entry (CommandPalette). The packing logic itself
 *  (`autoFit` in gridEngine, `performAutoFit` in PanelGrid) stays live. */
export const SHOW_AUTO_FIT: boolean = false;
