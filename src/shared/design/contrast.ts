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
