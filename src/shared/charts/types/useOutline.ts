/** India's boundary, loaded only when a map is on screen (it is ~90 KB). */

import { useEffect, useState } from "react";
import { toWorld } from "../../geo/project";

/** World coordinates times this, so SVG paths keep short, precise numbers. */
export const OUTLINE_UNITS = 10_000;

export interface Outline {
  national: string;
  states: string;
  attribution: string;
}

function path(rings: number[][]): string {
  return rings
    .map((ring) => {
      let d = "";
      for (let i = 0; i < ring.length; i += 2) {
        const { x, y } = toWorld({ lon: ring[i]!, lat: ring[i + 1]! });
        d += `${i === 0 ? "M" : "L"}${(x * OUTLINE_UNITS).toFixed(2)} ${(y * OUTLINE_UNITS).toFixed(2)}`;
      }
      return d + "Z";
    })
    .join("");
}

let cache: Outline | null = null;

export function useOutline(): Outline | null {
  const [outline, setOutline] = useState<Outline | null>(cache);
  useEffect(() => {
    if (cache) return;
    let gone = false;
    void import("../../geo/indiaOutline.json").then(({ default: data }) => {
      cache = { national: path(data.national), states: path(data.states), attribution: data.attribution };
      if (!gone) setOutline(cache);
    });
    return () => {
      gone = true;
    };
  }, []);
  return outline;
}
