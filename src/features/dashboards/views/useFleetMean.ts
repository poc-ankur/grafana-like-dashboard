/**
 * Fleet-wide mean of one numeric field over the scope window, from a normal
 * timeseries query — stale devices are already excluded by the worker, so
 * this can never average in a device that has stopped reporting. Shared by
 * the chrome of every view that shows a "fleet average" stat (Orbit's side
 * stats, Ledger's health score) so they cannot disagree about how it is read.
 */

import { useMemo } from "react";
import { useQuery } from "../../../shared/query/useQuery";
import { HIGH_PRIORITY } from "../../../shared/query/queryClient";
import { useUi } from "../../../app/uiStore";
import type { QueryRequest } from "../../../shared/query/types";

export function useFleetMean(
  stream: string,
  field: string,
  request: Pick<QueryRequest, "fleetId" | "deviceId" | "region" | "from" | "to">,
): number | null {
  const req = useMemo<QueryRequest>(
    () => ({ mode: "timeseries", stream, fields: [field], aggregation: "avg", seriesLimit: 1, maxPoints: 60, ...request }),
    [stream, field, request],
  );
  // A forced fault changes what comes back without changing the request.
  const forcedFault = useUi((s) => s.forcedFault);
  const { result } = useQuery(req, [req, forcedFault], HIGH_PRIORITY);
  if (result.status !== "ok") return null;
  const last = result.series[0]?.points.at(-1);
  return last ? last[1] : null;
}
