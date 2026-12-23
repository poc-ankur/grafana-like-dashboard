/**
 * Narration.
 *
 * Statistics are computed; only the wording is generated. The local writer
 * below produces the sentence from the stats directly, and the model path (when
 * a key is configured) is handed the same stats and asked to phrase them more
 * naturally. Either way the numbers come from the same place, so the summary
 * and the chart cannot disagree.
 *
 * This is also the screen-reader description for the chart, so there is exactly
 * one implementation of "what does this panel show" rather than two that drift.
 */

import { ago, formatValue } from "../time";
import type { PanelStats } from "./stats";

export function narrateLocally(stats: PanelStats, title: string, unit?: string, decimals = 1): string {
  const parts: string[] = [];
  const primary = stats.series[0];

  if (primary) {
    const direction = primary.delta > 0 ? "rose" : primary.delta < 0 ? "fell" : "held steady";
    const magnitude = Math.abs(primary.delta);
    if (direction === "held steady") {
      parts.push(`${title} held steady around ${formatValue(primary.mean, unit, decimals)}.`);
    } else {
      parts.push(
        `${title} ${direction} ${formatValue(magnitude, unit, decimals)} across the window, ending at ${formatValue(primary.last, unit, decimals)}.`,
      );
    }
  } else if (stats.rowCount > 0) {
    parts.push(`${title} covers ${stats.rowCount} devices.`);
  }

  if (stats.series.length > 1) {
    const highest = [...stats.series].sort((a, b) => b.last - a.last)[0]!;
    const lowest = [...stats.series].sort((a, b) => a.last - b.last)[0]!;
    parts.push(
      `${highest.label} is highest at ${formatValue(highest.last, unit, decimals)}; ${lowest.label} is lowest at ${formatValue(lowest.last, unit, decimals)}.`,
    );
  }

  const crit = stats.breaches.filter((b) => b.level === "crit");
  const warn = stats.breaches.filter((b) => b.level === "warn");
  if (crit.length > 0) {
    parts.push(
      `${crit.length} series crossed the critical limit of ${formatValue(crit[0]!.threshold, unit, 0)}, starting ${ago(crit[0]!.firstAt)}.`,
    );
  } else if (warn.length > 0) {
    parts.push(
      `${warn.length} series crossed the warning limit of ${formatValue(warn[0]!.threshold, unit, 0)}, starting ${ago(warn[0]!.firstAt)}.`,
    );
  }

  if (stats.rowsOverThreshold > 0) {
    parts.push(`${stats.rowsOverThreshold} of ${stats.rowCount} devices are currently above a threshold.`);
  }

  if (stats.outliers.length > 0) {
    const worst = stats.outliers[0]!;
    parts.push(
      `The most unusual reading is ${formatValue(worst.value, unit, decimals)} at ${ago(worst.at)}, ${worst.zScore} standard deviations from the mean.`,
    );
  }

  if (stats.freshness.staleCount > 0) {
    parts.push(
      `${stats.freshness.staleCount} of ${stats.freshness.totalCount} devices stopped reporting and are excluded.`,
    );
  }

  return parts.join(" ");
}

/**
 * The payload the model receives. It is given numbers and asked for prose —
 * never given the raw series, so it cannot invent a figure that is not here.
 */
export interface NarrationRequest {
  title: string;
  unit?: string;
  stats: PanelStats;
  fallback: string;
}

export async function narrate(request: NarrationRequest, signal?: AbortSignal): Promise<{ text: string; source: "model" | "computed" }> {
  try {
    const response = await fetch("/api/narrate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    if (!response.ok) throw new Error(String(response.status));
    const data = (await response.json()) as { text?: string };
    if (typeof data.text === "string" && data.text.trim().length > 0) {
      return { text: data.text.trim(), source: "model" };
    }
    throw new Error("empty");
  } catch {
    // No proxy configured, offline, or quota reached. The computed sentence is
    // always available and always correct, so there is nothing to apologise for.
    return { text: request.fallback, source: "computed" };
  }
}
