/** A hand-specified TrackData, for map tests. */
import type { TrackData } from "../shared/query/types";

export interface FakeTrackDevice {
  id: string;
  lat?: number;
  lon?: number;
  value: number | null;
  size?: number;
  health?: string;
  reporting?: boolean;
  reportingAt?: boolean[];
  sendsValue?: boolean;
}

export function makeTrack({ times = [1_700_000_000_000], devices }: { times?: number[]; devices: FakeTrackDevice[] }): TrackData {
  const n = times.length;
  const track: TrackData = {
    times,
    devices: devices.map((d) => ({ id: d.id, region: "Delhi NCR", health: d.health ?? "live", lastAt: times.at(-1)!, sendsValue: d.sendsValue ?? true })),
    lat: new Float32Array(n * devices.length),
    lon: new Float32Array(n * devices.length),
    value: new Float32Array(n * devices.length),
    size: devices.some((d) => d.size !== undefined) ? new Float32Array(n * devices.length) : null,
    reporting: new Uint8Array(n * devices.length),
  };
  devices.forEach((d, i) => {
    for (let s = 0; s < n; s++) {
      const at = i * n + s;
      const on = d.reportingAt?.[s] ?? d.reporting ?? true;
      // Spread apart so markers never overlap, and moving a little each step.
      track.lat[at] = (d.lat ?? 20 + i * 3) + s * 0.1;
      track.lon[at] = (d.lon ?? 76 + i * 3) + s * 0.1;
      track.reporting[at] = on ? 1 : 0;
      track.value[at] = on && d.value !== null ? d.value : NaN;
      if (track.size) track.size[at] = on ? (d.size ?? 0) : NaN;
    }
  });
  return track;
}
