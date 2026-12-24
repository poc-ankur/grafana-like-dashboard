/**
 * Where a walkthrough is, and what the user can already do. Pure: the queue of
 * lessons, the step within one, skipping what is known and keeping one's place.
 */

import { z } from "zod";
import { LESSON_IDS } from "../../../shared/help/guideIds";
import { lessonById, type Skill, type Step } from "./lessons";

const positionSchema = z.object({ queue: z.array(z.enum(LESSON_IDS)).min(1), lesson: z.number().int().min(0), step: z.number().int().min(0) });
export type Position = z.infer<typeof positionSchema>;

const progressSchema = z.object({ skills: z.array(z.string()).catch([]), resume: positionSchema.nullable().catch(null) });
export type Progress = z.infer<typeof progressSchema>;

export const NO_PROGRESS: Progress = { skills: [], resume: null };

/** A stored value is never trusted to have the right shape. */
export function readProgress(stored: string | null): Progress {
  try {
    return progressSchema.parse(JSON.parse(stored ?? ""));
  } catch {
    return NO_PROGRESS;
  }
}

export function stepAt(at: Position): Step | undefined {
  return lessonById(at.queue[at.lesson] ?? "")?.steps[at.step];
}

/** The next step from here, or null at the end of the last lesson. */
export function after(at: Position): Position | null {
  const next = { ...at, step: at.step + 1 };
  if (stepAt(next)) return next;
  const lesson = { ...at, lesson: at.lesson + 1, step: 0 };
  return stepAt(lesson) ? lesson : null;
}

export function before(at: Position): Position {
  if (at.step > 0) return { ...at, step: at.step - 1 };
  if (at.lesson === 0) return at;
  const steps = lessonById(at.queue[at.lesson - 1] ?? "")?.steps.length ?? 1;
  return { ...at, lesson: at.lesson - 1, step: steps - 1 };
}

/** Steps over what the user has already shown they can do. */
export function skipKnown(at: Position | null, skills: readonly string[]): { at: Position | null; skipped: number } {
  let here = at;
  let skipped = 0;
  while (here) {
    const skill: Skill | undefined = stepAt(here)?.skill;
    if (!skill || !skills.includes(skill)) break;
    here = after(here);
    skipped++;
  }
  return { at: here, skipped };
}
