/** The order in which a chart's marks arrive (chart-* rules in motion.css). */

import type { CSSProperties } from "react";

/** A dozen marks is enough for a ripple; the rest arrive with the last, so a
 *  chart with many never keeps the reader waiting. */
const LAST = 12;

export const stagger = (index: number) => ({ "--mark": Math.min(index, LAST) }) as CSSProperties;
