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

/** The endpoint's answer when no key is set, or a host without the endpoint. */
export const meansOff = (status: number): boolean => status === 503 || status === 404;

/** Finds out once, and sends nothing. A check that fails says nothing about
 *  whether there is a model, so it counts as one: messages are then tried, and
 *  the privacy note shows. The first message settles it. */
export function checkModel(): void {
  if (useModelStatus.getState().on !== null) return;
  checking ??= fetch(ASSISTANT_URL)
    .then((response) => !meansOff(response.status), () => true)
    .then((on) => {
      checking = null;
      // A message may have found out in the meantime.
      if (useModelStatus.getState().on === null) useModelStatus.setState({ on });
    });
}
