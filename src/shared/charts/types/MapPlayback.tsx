/** Play, scrub and "back to live" under the map. */

import { Icon } from "../../ui/Icon";
import { clockHM } from "../../time";

interface Props {
  /** Times of the loaded history; empty until it has arrived. */
  times: number[];
  /** The step shown, or null while live. */
  step: number | null;
  playing: boolean;
  loading: boolean;
  onTogglePlay: () => void;
  /** 0..1 along the window. */
  onScrub: (fraction: number) => void;
  onLive: () => void;
}

/** Slider resolution before the history (and so its step count) has arrived. */
const PLACEHOLDER_STEPS = 120;

function stamp(t: number): string {
  const day = new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `${day} ${clockHM(t)}`;
}

export function MapPlayback({ times, step, playing, loading, onTogglePlay, onScrub, onLive }: Props) {
  const count = times.length > 0 ? times.length : PLACEHOLDER_STEPS;
  const value = step ?? count - 1;
  const shown = step !== null && times[step] !== undefined ? times[step] : null;
  const every = times.length > 1 ? Math.round((times[1]! - times[0]!) / 60_000) : null;
  const text = loading ? "Loading history…" : shown !== null ? stamp(shown) : "Live";

  return (
    <div className="flex items-center gap-2 text-[12px] text-muted">
      <button
        type="button"
        onClick={onTogglePlay}
        aria-label={playing ? "Pause playback" : "Play history"}
        className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong hover:text-ink"
      >
        <Icon name={playing ? "pause" : "play"} className="text-[10px]" />
      </button>
      <input
        type="range"
        min={0}
        max={count - 1}
        value={value}
        onChange={(e) => onScrub(Number(e.target.value) / (count - 1))}
        aria-label="Time shown"
        aria-valuetext={text}
        className="min-w-0 flex-1 accent-[var(--color-accent)]"
      />
      <span className="shrink-0 tabular-nums" title={every ? `One step is ${every} min` : undefined}>
        {text}
      </span>
      {step !== null && (
        <button type="button" onClick={onLive} className="shrink-0 rounded-full border border-line-strong px-2 py-0.5 hover:text-ink">
          Back to live
        </button>
      )}
    </div>
  );
}

