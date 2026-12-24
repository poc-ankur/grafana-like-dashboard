/**
 * The guide's own state: whether a walkthrough is on, where it is, and what the
 * user can already do. Progress is kept in localStorage; blocked storage only
 * means it is forgotten.
 */

import { create } from "zustand";
import type { LessonId } from "../../../shared/help/guideIds";
import type { Skill } from "../domain/lessons";
import { after, before, NO_PROGRESS, readProgress, skipKnown, type Position, type Progress } from "../domain/progress";

export const PROGRESS_KEY = "byteprism.guide";
export const OFFERS_OFF_KEY = "byteprism.guideOffersOff";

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

export type Phase = "off" | "choose" | "step" | "finished";

interface CoachState {
  phase: Phase;
  at: Position | null;
  progress: Progress;
  /** How many steps were just passed over as already known. */
  skipped: number;
  offersOff: boolean;

  /** Opens with the question of what brings the user here. */
  open: () => void;
  begin: (queue: readonly LessonId[], lesson?: number, step?: number) => void;
  next: () => void;
  back: () => void;
  /** Closes, keeping the place when stopped part way. */
  end: () => void;
  learned: (skill: Skill) => void;
  forget: () => void;
  setOffersOff: () => void;
}

export const useCoach = create<CoachState>((set, get) => {
  const keep = (progress: Progress) => {
    write(PROGRESS_KEY, JSON.stringify(progress));
    set({ progress });
  };

  /** Goes to a position, passing over known steps; past the last one is the end. */
  const go = (to: Position | null) => {
    const { at, skipped } = skipKnown(to, get().progress.skills);
    set({ at, skipped, phase: at ? "step" : "finished" });
    keep({ ...get().progress, resume: at });
  };

  return {
    phase: "off",
    at: null,
    progress: readProgress(read(PROGRESS_KEY)),
    skipped: 0,
    offersOff: read(OFFERS_OFF_KEY) === "1",

    open: () => {
      if (get().phase === "off") set({ phase: "choose", at: null, skipped: 0 });
    },
    begin: (queue, lesson = 0, step = 0) => {
      if (queue.length) go({ queue: [...queue], lesson, step });
    },
    next: () => {
      const { at } = get();
      if (at) go(after(at));
    },
    back: () => {
      const { at } = get();
      // Going back shows the step even if it is known.
      if (at) set({ at: before(at), skipped: 0 });
    },
    end: () => set({ phase: "off", at: null, skipped: 0 }),
    learned: (skill) => {
      const { progress } = get();
      if (!progress.skills.includes(skill)) keep({ ...progress, skills: [...progress.skills, skill] });
    },
    forget: () => keep(NO_PROGRESS),
    setOffersOff: () => {
      write(OFFERS_OFF_KEY, "1");
      set({ offersOff: true });
    },
  };
});
