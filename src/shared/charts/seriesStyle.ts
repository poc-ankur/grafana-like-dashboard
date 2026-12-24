/**
 * How the Nth series is drawn. The canvas chart and its legend both read this,
 * so they cannot disagree. Colour alone is not enough: the four colours within
 * one view are close relatives (ADR 0007), so series 2 to 4 also differ by dash.
 */

export const SERIES_TOKENS = ["--color-series-1", "--color-series-2", "--color-series-3", "--color-series-4"];

/** Dash lengths in px; an empty list is a solid line. */
export const SERIES_DASH: number[][] = [[], [9, 4], [14, 3, 3, 3], [5, 3]];

/** Short and sparse, and always drawn in the stale grey. */
export const STALE_DASH = [2, 4];
