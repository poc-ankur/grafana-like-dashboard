/**
 * Deterministic pseudo-randomness.
 *
 * Every generated value must be reproducible: the same query over the same
 * window returns the same numbers, on the main thread and in the Worker alike.
 * That is what makes the demo stable, the tests meaningful, and a reported bug
 * reproducible. No Math.random() anywhere in the data layer.
 */

/** FNV-1a over a string — cheap, stable, good enough to seed from an id. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Mix an integer into a well-distributed 32-bit value. */
export function hashInt(seed: number): number {
  let h = seed >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x21f0aaad);
  h ^= h >>> 15;
  h = Math.imul(h, 0x735a2d97);
  h ^= h >>> 15;
  return h >>> 0;
}

/** A stateless 0..1 sample keyed by an arbitrary coordinate — no sequence to advance. */
export function noiseAt(seed: number, coord: number): number {
  return hashInt(seed ^ Math.imul(coord | 0, 0x9e3779b1)) / 0x100000000;
}

/** Value noise: smooth between integer coordinates, so series wander rather than jitter. */
export function smoothNoise(seed: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = noiseAt(seed, i);
  const b = noiseAt(seed, i + 1);
  const t = f * f * (3 - 2 * f); // smoothstep
  return a + (b - a) * t;
}

/** Layered value noise. Two octaves is enough to read as telemetry rather than a sine. */
export function fbm(seed: number, x: number): number {
  return smoothNoise(seed, x) * 0.65 + smoothNoise(seed ^ 0x5bf03635, x * 2.7) * 0.35;
}

/** A classic seeded sequence, for the places that genuinely need a stream of draws. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}
