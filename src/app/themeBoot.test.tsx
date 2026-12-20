/**
 * Theme at boot — the app is light unless the user chose dark, and the
 * pre-paint script in index.html applies exactly the same rule before any
 * JavaScript bundle loads, so the first paint is already the right theme (no
 * white flash for a dark-theme user, no dark flash for anyone else).
 *
 * .tsx: needs jsdom's document to run the inline script against.
 */

/// <reference types="node" />
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveInitialTheme, THEME_KEY } from "./uiStore";

const html = // jsdom gives import.meta.url an http scheme, so resolve from the project root.
readFileSync(resolve(process.cwd(), "index.html"), "utf-8");
const prepaint = /<script id="theme-prepaint">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

function runPrepaint(): string | null {
  document.documentElement.removeAttribute("data-theme");
  // eslint-disable-next-line no-new-func
  new Function(prepaint)();
  return document.documentElement.getAttribute("data-theme");
}

afterEach(() => localStorage.clear());

describe("resolveInitialTheme", () => {
  it("is light by default and for anything that is not an explicit dark choice", () => {
    expect(resolveInitialTheme(null)).toBe("light");
    expect(resolveInitialTheme("light")).toBe("light");
    expect(resolveInitialTheme("sepia")).toBe("light");
  });

  it("honours a remembered dark choice", () => {
    expect(resolveInitialTheme("dark")).toBe("dark");
  });
});

describe("index.html pre-paint theme script", () => {
  it("exists, reads the same storage key, and does not hard-code a theme on <html>", () => {
    expect(prepaint).toContain(`"${THEME_KEY}"`);
    expect(html).not.toMatch(/<html[^>]*data-theme=/);
  });

  it.each([
    [null, "light"],
    ["light", "light"],
    ["dark", "dark"],
    ["nonsense", "light"],
  ])("with %s stored, paints %s — the same as the store", (stored, expected) => {
    if (stored !== null) localStorage.setItem(THEME_KEY, stored);
    expect(runPrepaint()).toBe(expected);
    expect(resolveInitialTheme(stored)).toBe(expected);
  });
});
