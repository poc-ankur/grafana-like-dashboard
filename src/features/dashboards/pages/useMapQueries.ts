/**
 * The two extra questions a Map panel asks: the window's history, once, when
 * playback starts, and the selected device's route.
 *
 * Playback freezes its window. Following the live tick would refetch every
 * device's history every few seconds, and the slider would slide under the
 * reader's hand.
 */

import { useMemo, useState } from "react";
import { useQuery } from "../../../shared/query/useQuery";
import type { QueryOptions } from "../../../shared/query/queryClient";
import type { QueryRequest, TrackData } from "../../../shared/query/types";

export const PLAYBACK_STEPS = 120;
export const TRAIL_STEPS = 600;

export interface MapQueries {
  selectedId: string | null;
  onSelect: (deviceId: string | null) => void;
  playbackRequested: boolean;
  onStartPlayback: () => void;
  onStopPlayback: () => void;
  history: TrackData | null;
  trail: TrackData | null;
}

export function useMapQueries(request: QueryRequest, forcedFault: unknown, options?: QueryOptions): MapQueries {
  const isMap = request.mode === "track";
  // Everything about the question except the window, which moves every tick.
  const { from, to, maxPoints: _, ...asked } = request;
  const signature = JSON.stringify([asked, to - from]);

  const [frozen, setFrozen] = useState<{ signature: string; from: number; to: number } | null>(null);
  const window = frozen && frozen.signature === signature ? frozen : null;
  const [selected, setSelected] = useState<{ fleet: string | undefined; id: string } | null>(null);
  const selectedId = selected && selected.fleet === request.fleetId ? selected.id : null;
  const trailDevice = isMap ? (request.deviceId ?? selectedId) : null;

  const historyRequest = useMemo<QueryRequest | null>(
    () => (isMap && window ? { ...request, from: window.from, to: window.to, maxPoints: PLAYBACK_STEPS } : null),
    // Keyed on the frozen window and the question, never on the live `request`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMap, window],
  );
  const history = useQuery(historyRequest, [historyRequest, forcedFault], options).result;

  const trailFrom = window?.from ?? from;
  const trailTo = window?.to ?? to;
  const trailRequest = useMemo<QueryRequest | null>(
    () => (trailDevice ? { ...request, deviceId: trailDevice, from: trailFrom, to: trailTo, maxPoints: TRAIL_STEPS } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [trailDevice, signature, trailFrom, trailTo],
  );
  const trail = useQuery(trailRequest, [trailRequest, forcedFault], options).result;

  // useQuery keeps its last answer, so only take one that fits the question now.
  const historyTrack = window && history.status === "ok" && history.track?.times.at(-1) === window.to ? history.track : null;
  const trailTrack = trailDevice && trail.status === "ok" && trail.track?.devices[0]?.id === trailDevice ? trail.track : null;

  return {
    selectedId,
    onSelect: (id) => setSelected(id ? { fleet: request.fleetId, id } : null),
    playbackRequested: window !== null,
    onStartPlayback: () => setFrozen({ signature, from, to }),
    onStopPlayback: () => setFrozen(null),
    history: historyTrack,
    trail: trailTrack,
  };
}
