/**
 * Shown by a view whose own composition (hero, headline, graph — see
 * docs/ui-revamp-plan.md P6–P8) has not been built yet. The panel grid below
 * it is real today, not a placeholder: same panels, same editing, same
 * datasource as every other view (ADR 0002) — only this view's distinct
 * layout and chrome are still to come. Saying so plainly beats a silent
 * blank page or, worse, letting Board's chrome quietly stand in for it.
 */

export function ComingSoonNotice({ view }: { view: string }) {
  return (
    <p className="mb-4 rounded-[var(--radius-panel)] border border-line bg-sunken px-4 py-3 text-[13px] text-muted">
      <strong className="font-medium text-ink">{view}'s own layout isn't built yet.</strong> These are the same panels,
      on the same data, as every other view — switch to Board to edit them freely in the meantime.
    </p>
  );
}
