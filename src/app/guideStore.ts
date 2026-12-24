/**
 * What the app remembers about teaching itself: whether Help is open, whether
 * the first-visit cards have been seen, and which tips are spent.
 *
 * Only small scalars, kept in localStorage like the theme. Nothing leaves the
 * browser, and storage that is blocked or full only means a hint may be shown
 * again: it must never stop the app.
 */

import { create } from "zustand";
import { useCoach } from "../features/guide/data/coachStore";
import type { HelpSectionId } from "../features/help/domain/topics";
import { tipFor, TIPS, type Feature, type Moment, type Tip } from "../features/help/domain/tips";

export const WELCOME_KEY = "byteprism.welcomeSeen";
export const TIPS_OFF_KEY = "byteprism.tipsOff";
export const TIPS_DONE_KEY = "byteprism.tipsDone";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Remembered for this visit only.
  }
}

/** Only names this version knows: an old or edited entry is dropped. */
export function readDone(stored: string | null): Feature[] {
  const names = (stored ?? "").split(",");
  return TIPS.map((t) => t.feature).filter((f) => names.includes(f));
}

interface GuideState {
  helpOpen: boolean;
  /** Where Help should open, for a way in that asks for one part of it. */
  helpAt: HelpSectionId | null;
  openHelp: (at?: HelpSectionId) => void;
  closeHelp: () => void;

  /** The first-visit cards are on the page. */
  welcome: boolean;
  /** They are on the page now, so a reload does not bring them back. */
  welcomeShown: () => void;
  dismissWelcome: () => void;

  tip: Tip | null;
  tipsOff: boolean;
  setTipsOff: (off: boolean) => void;
  dismissTip: () => void;
  /** The user did something by hand that a tip may be about. */
  noticed: (moment: Moment) => void;
  /** The user used the feature, so they do not need telling. */
  used: (feature: Feature) => void;
}

export const useGuide = create<GuideState>((set, get) => {
  // This visit only, so not part of what is remembered or rendered.
  const counts: Partial<Record<Moment, number>> = {};
  let shownThisVisit = false;
  let done = readDone(read(TIPS_DONE_KEY));

  const retire = (feature: Feature) => {
    if (done.includes(feature)) return;
    done = [...done, feature];
    write(TIPS_DONE_KEY, done.join(","));
  };

  return {
    helpOpen: false,
    helpAt: null,
    openHelp: (at) => set({ helpOpen: true, helpAt: at ?? null }),
    closeHelp: () => set({ helpOpen: false, helpAt: null }),

    welcome: read(WELCOME_KEY) !== "1",
    welcomeShown: () => write(WELCOME_KEY, "1"),
    dismissWelcome: () => set({ welcome: false }),

    tip: null,
    tipsOff: read(TIPS_OFF_KEY) === "1",
    setTipsOff: (off) => {
      write(TIPS_OFF_KEY, off ? "1" : "0");
      set(off ? { tipsOff: true, tip: null } : { tipsOff: false });
    },
    dismissTip: () => set({ tip: null }),
    noticed: (moment) => {
      counts[moment] = (counts[moment] ?? 0) + 1;
      // The first-visit cards are already teaching: one thing at a time.
      if (get().welcome || useCoach.getState().phase !== "off") return;
      const touch = window.matchMedia("(hover: none)").matches;
      const tip = tipFor(moment, counts[moment], { off: get().tipsOff, done, shownThisVisit }, touch);
      if (!tip) return;
      shownThisVisit = true;
      retire(tip.feature);
      set({ tip });
    },
    used: (feature) => {
      retire(feature);
      if (get().tip?.feature === feature) set({ tip: null });
    },
  };
});
