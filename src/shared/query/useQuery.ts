/**
 * useQuery — the only way a panel gets data.
 *
 * Returns the QueryResult union, so a panel component must handle every state
 * to type-check. Each run aborts the one before it, which is what stops a slow
 * response from a previous filter painting over a newer one.
 *
 * A fetch that already has good data on screen (the live tick, or flipping
 * a filter while a panel is already populated) does not reset to "loading" —
 * that was tearing every panel down to its skeleton on every tick, which
 * reads as the dashboard restarting rather than updating. Old data stays up,
 * `refreshing` goes true, and the swap to new data happens in place. Only a
 * fetch with nothing to show yet (first mount, or recovering from an error)
 * uses the loading state.
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AbortError, query, type QueryOptions } from "./queryClient";
import { recordQuery } from "../perf";
import { useRefreshHealth } from "./refreshHealth";
import type { QueryError, QueryRequest, QueryResult } from "./types";

export interface QueryOutcome {
  result: QueryResult;
  /** A fetch is in flight, but result still holds the last good data — not a
   *  reason to show a skeleton, just a reason to show a quiet "updating" cue. */
  refreshing: boolean;
}

/** What is being asked, apart from when: two requests with the same question
 *  differ only in where their window has moved to. */
function questionOf({ from, to, asOf: _asOf, maxPoints: _points, ...asked }: QueryRequest): string {
  return JSON.stringify([asked, to - from]);
}

export function useQuery(request: QueryRequest | null, deps: unknown[], options?: QueryOptions): QueryOutcome {
  const [result, setResult] = useState<QueryResult>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const resultRef = useRef(result);
  /** The question and window end of the data now held. */
  const shownRef = useRef<{ question: string; to: number } | null>(null);
  const id = useId();
  useEffect(() => () => useRefreshHealth.getState().report(id, null), [id]);
  // Kept current from an effect, not by writing the ref while rendering (which
  // React's rules forbid). It is declared before the fetching effect below, and
  // effects run in order, so that one always sees the latest result.
  useEffect(() => {
    resultRef.current = result;
  });

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!request) return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    let cancelled = false;
    const hasData = resultRef.current.status === "ok" || resultRef.current.status === "empty";
    if (hasData) {
      setRefreshing(true);
    } else {
      setResult({ status: "loading" });
    }

    // Old data may stay up only when it answers the same question. Under a
    // changed filter it would be someone else's answer, so the error is shown.
    const fail = (error: QueryError) => {
      const shown = shownRef.current;
      const held = resultRef.current;
      if (held.status === "ok" && shown?.question === questionOf(request)) {
        useRefreshHealth.getState().report(id, shown.to);
        setResult({ ...held, refreshFailed: { dataFrom: shown.to, retry } });
      } else {
        shownRef.current = null;
        useRefreshHealth.getState().report(id, null);
        setResult({ status: "error", error, retry });
      }
    };

    query(request, controller.signal, options)
      .then((response) => {
        if (cancelled || controller.signal.aborted) return;
        if (response.status !== "error") recordQuery(response.tookMs);
        setRefreshing(false);
        if (response.status !== "error") {
          shownRef.current = { question: questionOf(request), to: request.to };
          useRefreshHealth.getState().report(id, null);
        }
        if (response.status === "ok") {
          setResult({
            status: "ok",
            series: response.series,
            rows: response.rows,
            track: response.track,
            freshness: response.freshness,
            tookMs: response.tookMs,
          });
        } else if (response.status === "empty") {
          setResult({ status: "empty", reason: response.reason });
        } else {
          fail(response.error);
        }
      })
      .catch((error: unknown) => {
        if (cancelled || error instanceof AbortError) return;
        setRefreshing(false);
        fail({ code: "server-fault", message: error instanceof Error ? error.message : "Something went wrong" });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt, retry]);

  return { result, refreshing };
}
