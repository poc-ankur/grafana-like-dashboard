/**
 * Which queries on screen are currently failing to refresh. Panels mark
 * themselves, and the page says it once for the figures that have no panel
 * around them (a view's header dial and tiles).
 */

import { create } from "zustand";

interface RefreshHealth {
  /** Query id to the time of the data it is still showing. */
  failing: Record<string, number>;
  report: (id: string, dataFrom: number | null) => void;
}

export const useRefreshHealth = create<RefreshHealth>((set) => ({
  failing: {},
  report: (id, dataFrom) =>
    set((s) => {
      if ((s.failing[id] ?? null) === dataFrom) return s;
      const failing = { ...s.failing };
      if (dataFrom === null) delete failing[id];
      else failing[id] = dataFrom;
      return { failing };
    }),
}));

/** The oldest data still on screen because a refresh failed, or null. */
export const oldestStuck = (s: RefreshHealth): number | null => {
  const times = Object.values(s.failing);
  return times.length > 0 ? Math.min(...times) : null;
};
