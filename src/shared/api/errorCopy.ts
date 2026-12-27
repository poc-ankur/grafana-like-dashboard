/**
 * What the user reads when a request fails.
 *
 * The heading may joke. The body says plainly what happened and what to do, so
 * the joke can be skipped without losing anything. Nothing here claims what the
 * app cannot know (that a team was told, that a fix is coming), and nothing jokes
 * about lost work.
 */

import type { ApiError, ApiErrorKind } from "./apiError";

export interface ErrorCopy {
  heading: string;
  body: string;
}

const COPY: Record<ApiErrorKind, ErrorCopy> = {
  "bad-request": { heading: "Wrong turn.", body: "The server could not make sense of this request. Reload the page and try again." },
  "too-large": { heading: "Over the load limit.", body: "This is too large for the server to accept." },
  "signed-out": { heading: "Your session has parked itself.", body: "You are signed out. Sign in again to carry on." },
  forbidden: { heading: "This gate stays shut.", body: "The server refused this request. Reload the page and try again." },
  "not-found": { heading: "Off the map.", body: "The server has nothing at this address. Reload the page and try again." },
  conflict: { heading: "Two drivers, one wheel.", body: "This was changed somewhere else. Reload to see the latest." },
  "too-many": { heading: "Easy on the accelerator.", body: "Too many requests. Wait a few minutes, then try again." },
  "server-fault": { heading: "We blew a fuse.", body: "Something broke on the server. Try again." },
  upstream: { heading: "Lost in transit.", body: "A service we depend on did not answer properly. Try again." },
  unavailable: { heading: "The server is on charge.", body: "It is unavailable right now. Try again in a moment." },
  offline: { heading: "No signal.", body: "The server could not be reached. Check your connection and try again." },
  timeout: { heading: "Stuck in traffic.", body: "The server took too long to answer. Try again." },
  "bad-reply": { heading: "That came through garbled.", body: "The server's answer could not be read. Try again." },
  cancelled: { heading: "Stopped.", body: "The request was cancelled." },
};

export function errorCopy(error: ApiError): ErrorCopy {
  const { heading, body } = COPY[error.kind];
  return { heading, body: error.ref ? `${body} Ref ${error.ref}` : body };
}

/** For a place with room for one line, such as a form. */
export const errorLine = (error: ApiError): string => {
  const { heading, body } = errorCopy(error);
  return `${heading} ${body}`;
};
