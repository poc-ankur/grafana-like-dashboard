/** Demo workspaces, shown so the admin can see who is trying the app. There is
 *  nothing to manage: each removes itself. */

import type { Listing } from "../data/accounts";

export function GuestList({ listing, wanted }: { listing: Listing; wanted: string }) {
  const { guests, guestTotal, readAt } = listing;
  const shown = guests.filter((g) => `demo guest ${g.name}`.includes(wanted));
  const active = guests.filter((g) => g.active).length;

  return (
    <section aria-labelledby="guests-heading" className="mt-6">
      <h2 id="guests-heading" className="text-[16px] font-semibold text-ink">
        Demo guests
      </h2>
      {guests.length === 0 ? (
        <p className="mt-2 text-[14px] text-muted">No demo guests.</p>
      ) : (
        <>
          <p className="mt-1 text-[13px] text-muted">
            {/* Active ones are listed first, so the limit does not hide any. */}
            {active} active, {guestTotal - active} inactive, as of {new Date(readAt).toLocaleTimeString()}.
            {guestTotal > guests.length && ` Showing ${guests.length} of ${guestTotal}.`}
          </p>
          {shown.length === 0 ? (
            <p className="mt-2 text-[14px] text-muted">No demo guest matches the search.</p>
          ) : (
            <ul aria-labelledby="guests-heading" className="mt-2 divide-y divide-line rounded-[var(--radius-panel)] border border-line bg-surface">
              {shown.map((guest) => (
                <li key={guest.id} className="px-4 py-2.5">
                  <span className="block text-[14px] text-ink">Demo guest {guest.name}</span>
                  <span className="block text-[12px] text-muted">
                    {guest.active ? "Active" : "Inactive"} · started {new Date(guest.createdAt).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
