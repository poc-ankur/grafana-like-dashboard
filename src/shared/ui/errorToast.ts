/** The one failure to report at the foot of the page, for work that failed in
 *  the background and has no place of its own. A newer one takes its place. */

import { create } from "zustand";

export interface ErrorToastContent {
  message: string;
  action?: { label: string; run: () => void };
}

export const useErrorToast = create<{ shown: ErrorToastContent | null }>(() => ({ shown: null }));

export const showErrorToast = (shown: ErrorToastContent): void => useErrorToast.setState({ shown });
export const dismissErrorToast = (): void => useErrorToast.setState({ shown: null });
