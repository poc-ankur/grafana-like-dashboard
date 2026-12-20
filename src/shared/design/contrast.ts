/**
 * WCAG contrast ratio maths, used by contrast.test.ts to check every colour
 * pair the Dashboards chrome actually draws, in both themes. Pure and
 * side-effect free on purpose: the token values themselves come from parsing
 * tokens.css directly, so there is exactly one source of truth and this
 * never drifts from what the app really renders.
 */

function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.length === 3 ? clean[0]!.repeat(2) : clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.length === 3 ? clean[1]!.repeat(2) : clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.length === 3 ? clean[2]!.repeat(2) : clean.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

/** WCAG 2.x contrast ratio between two colours, order-independent, 1..21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Parses `--token: #hex;` declarations out of a CSS block's raw text. */
export function parseTokenBlock(css: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,8})\s*;/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    out[m[1]!] = m[2]!;
  }
  return out;
}

/** Perceptual chroma (OKLCH C) of a hex colour. 0 is pure grey; a typical
 *  "neutral" dark UI grey (GitHub, Linear, Vercel) sits at 0.004–0.016. Used to
 *  keep dark neutrals from tinting a whole screen one hue. */
export function oklchChroma(hex: string): number {
  const clean = hex.replace("#", "");
  const ch = [0, 2, 4].map((i) => {
    const v = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = ch as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return Math.hypot(a, bb);
}
