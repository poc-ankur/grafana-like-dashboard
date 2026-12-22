# ADR 0003: Font Awesome Free (self-hosted icon font) for UI icons

- **Status:** accepted
- **Date:** 2026-12-20
- **Deciders:** project team (requested explicitly by the product owner)

## Context

Icons were a mix of hand-drawn inline `<svg>` paths (edit, duplicate, delete,
close, clock, eye) and Unicode glyphs used as pictograms (`↗ ▲ ▼ ● ✦ ✺`). They
were visually inconsistent (different stroke widths and sizes), the glyphs
render differently per OS font, and the sidebar and header buttons had no icons
at all although every reference mock uses them. The product owner asked for one
icon family — Font Awesome — across the whole UI.

CLAUDE.md §3 requires an ADR for any new top-level dependency, and §1 states
the app is client-only with no network calls, which rules out the Font Awesome
CDN or Kit.

## Decision

Add `@fortawesome/fontawesome-free` as a dependency. Its CSS and webfonts are
imported from `src/index.css` and bundled by Vite, so icons load from our own
origin. Only the **solid** style is imported (`fontawesome.css` + `solid.css`),
so only the solid font files are emitted.

Icons are used through one component, `src/shared/ui/Icon.tsx`, which accepts a
name from a closed union (`IconName`) and renders
`<i class="fa-solid fa-…" aria-hidden="true">`. Components never write `fa-*`
class strings directly. The union is the inventory: adding an icon is one line
there, and an unused or misspelt name is a type error.

Icons are decorative: always `aria-hidden`, never the only carrier of meaning.
Every icon-only button keeps its `aria-label`.

Brand marks are not icons and stay as they are: the Bytebeam logo and the
four-colour Google "G" on the login page (the free brands font is monochrome,
which would misrepresent the provider's mark).

## Consequences

**Accepted costs**
- A new runtime dependency: ~27 KB gz of CSS and one 119 KB solid woff2 font file
  (font files are separate assets, not part of the JS bundle budget).
- Icon-font glyphs are not tree-shaken; we import the whole solid set.

**Gains**
- One consistent icon family, matching the reference mocks.
- No per-OS glyph differences from Unicode pictograms.
- A typed, single seam for icons.

**Blast radius**
- `package.json`, `src/index.css`, new `src/shared/ui/Icon.tsx`, and every file
  that previously held an icon svg or a pictogram glyph. No `PanelSpec`, query
  or persistence change.

## Alternatives rejected

| Alternative | Why it lost |
| --- | --- |
| Font Awesome CDN / Kit | A network call at load; the app is client-only and must work offline. |
| `@fortawesome/react-fontawesome` + SVG packages | Tree-shakable, but three packages and per-icon imports; the request was for the icon *font*, and one CSS import is simpler. |
| Keep hand-drawn SVGs | The inconsistency being fixed. |

## Update (2026-12-22): trimmed stylesheet

Font Awesome's own stylesheet defines about 2,000 icons (126 kB of CSS, 30 kB
gzipped) and the app draws about 50, all through the closed set in
`src/shared/ui/Icon.tsx`. `scripts/build-icons.mjs` (`npm run build:icons`) now
reads that set and writes `src/shared/ui/icons.generated.css` with only those
rules and the solid font-face, and `index.css` imports it in place of
`fontawesome.css` and `solid.css`. The icon font itself is unchanged and still
Font Awesome's, so this decision stands; only the CSS shrank (to about 3 kB).
`src/shared/ui/iconStyles.test.ts` fails if an icon is added to `Icon.tsx`
without regenerating. The font file is not subset (that needs font tooling this
project does not otherwise use); replacing it with inline SVGs was considered
and would need a new dependency and a superseding ADR.
