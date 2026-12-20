/**
 * Boot screen — what a signed-in user sees while the workspace comes up.
 *
 * It is a fleet-telemetry picture rather than a spinner: a heartbeat trace
 * (the signal every device sends) over a row of devices coming online, with a
 * couple left dim and still — the product's own idea that a device that has
 * not reported is shown as silent, never as live. It is decorative; the only
 * claim it makes in words is the one it can keep (the dashboard really is
 * being restored from storage), so it never narrates progress it cannot see.
 *
 * AppShell owns when it shows and goes (a minimum beat so a fast load does not
 * flash, then a fade); this component is only the picture and the hand-off.
 */

import { useEffect } from "react";
import { BytebeamLogo } from "../shared/brand/BytebeamLogo";

/** Matches `.boot-screen`'s fade-out in index.css. */
export const BOOT_FADE_MS = 320;

const DEVICES = 18;
/** Which dots stay dim: a few devices that have not reported yet. */
const SILENT = new Set([5, 12]);

interface BootScreenProps {
  /** The workspace is ready: fade out, then call `onGone`. */
  leaving: boolean;
  onGone: () => void;
  /** The one honest status line — what is actually being waited on. */
  status: string;
}

export function BootScreen({ leaving, onGone, status }: BootScreenProps) {
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onGone, BOOT_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onGone]);

  return (
    <div
      className={"boot-screen" + (leaving ? " boot-screen-leaving" : "")}
      role="status"
      aria-live="polite"
      aria-label="Loading BytePrism"
    >
      <div className="boot-card">
        <BytebeamLogo height={30} className="text-ink" />

        <svg className="boot-trace" viewBox="0 0 240 48" aria-hidden="true" focusable="false">
          {/* pathLength normalises the dash maths, so the pulse is the same
              share of the line however the path is edited. */}
          <path className="boot-trace-track" pathLength={100} d={TRACE} />
          <path className="boot-trace-pulse" pathLength={100} d={TRACE} />
        </svg>

        <ul className="boot-devices" aria-hidden="true">
          {Array.from({ length: DEVICES }, (_, i) => (
            <li
              key={i}
              className={"boot-device" + (SILENT.has(i) ? " boot-device-silent" : "")}
              style={{ ["--i" as string]: i }}
            />
          ))}
        </ul>

        <p className="boot-title">Bringing your fleet into view</p>
        <p className="boot-status">{status}</p>
      </div>
    </div>
  );
}

// A flat line, then the rise-and-fall of a reading, twice — the shape of a
// heartbeat, which is what a device's telemetry stream is.
const TRACE = "M0 26 H38 l6 -8 l7 16 l9 -30 l9 38 l7 -16 H112 l6 -6 l7 12 l9 -26 l9 32 l7 -10 H240";
