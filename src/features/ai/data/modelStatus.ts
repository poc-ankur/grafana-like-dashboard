/**
 * Whether a model is set up. It decides the privacy note and whether messages
 * are sent at all.
 *
 * A file of its own because the ask bar needs only this, and is on the first
 * page: reading it from the assistant's store would load the whole conversation
 * engine before anyone has asked anything.
 */

import { create } from "zustand";

export const ASSISTANT_URL = "/api/assistant";

/** null until known. */
export const useModelStatus = create<{ on: boolean | null }>(() => ({ on: null }));

let checking: Promise<void> | null = null;

/** Finds out once, and sends nothing. */
export function checkModel(): void {
  if (useModelStatus.getState().on !== null) return;
  checking ??= fetch(ASSISTANT_URL)
    .then((response) => response.ok, () => false)
    .then((on) => {
      checking = null;
      // A message may have found out in the meantime.
      if (useModelStatus.getState().on === null) useModelStatus.setState({ on });
    });
}
