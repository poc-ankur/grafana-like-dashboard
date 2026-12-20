/// <reference types="node" />
/**
 * Guard for docs/adr/0003: pictogram characters (arrows, triangles, dots,
 * stars, ticks) used as icons render differently per OS font and sit outside
 * the icon system. Any in a component should be an <Icon> instead.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL("../../", import.meta.url));
const PICTOGRAMS = /[↗↘↙↖▲▼◀▶●○✦✺★✓✔✕✖]/;

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return tsxFiles(full);
    return full.endsWith(".tsx") && !full.endsWith(".test.tsx") ? [full] : [];
  });
}

describe("icons", () => {
  it("no component uses a pictogram character in place of an <Icon>", () => {
    const offenders = tsxFiles(SRC).filter((f) => PICTOGRAMS.test(readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
    expect(offenders.map((f) => f.slice(SRC.length))).toEqual([]);
  });
});
