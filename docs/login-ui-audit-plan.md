# Login page: UI audit and fix plan

Status: **Implemented** (2026-12-20). Answers to the questions in section 4: stubs removed, stale-data sample, demo-account button kept, "Sign in".
Date: 2026-12-20. Scope: `/login` (`src/features/auth/pages/LoginPage.tsx`) in
both themes, at 1440×900, 768×1024 (tablet) and 375×812 (phone), including the
error state. It applies the same criteria as
[ui-audit-proposal.md](ui-audit-proposal.md) and
[ADR 0004](adr/0004-neutral-surfaces-accent-only-identity.md), so the login
page matches the internal pages that were just fixed.

---

## 0. Summary

The login page is the one screen that still looks like the app did *before*
the audit. It is a floating card on an accent-tinted gradient, with a solid
mint brand panel, fake sign-in options and small touch targets. It now reads
as a different product from the calm, neutral app behind it.

The five problems that matter:

1. **The brand panel fails contrast.** White text on the teal fill measures
   **2.2:1** in light and **1.8:1** in dark at the top of the gradient, and
   the 80%-white body copy measures **1.9:1 / 1.6:1** (AA needs 4.5:1). In dark
   theme it's a glaring mint slab, which is the "too green" problem again.
2. **It shows sign-in options that don't exist.** "Continue with Google",
   "Forgot password?" and "Sign up" all lead to "isn't available in this demo".
   The product's second claim is that it never misrepresents itself; the first
   screen does exactly that. The one true fact, that any email and password
   works, is the faintest text on the page (3.95:1, 12px, last line).
3. **Form accessibility gaps.** The error is a single generic line not tied
   to either field (no `aria-invalid` or `aria-describedby`). Focus is not moved
   to the bad field. Input borders use the decorative `line` token (**1.2:1**
   light, **1.4:1** dark against the canvas fill; a control boundary needs
   3:1). There is no `<main>` landmark, and the hidden brand panel's `<h2>`
   comes before the `<h1>`.
4. **Touch targets are too small for the tablet persona.** The checkbox is
   16×16, "Forgot password?" is 108×20, "Sign up" is 46×20, the submit button is
   41px tall and the inputs are 43px (the floor is 44).
5. **Off-system styling.** Raw `#0a2a26`, an `rgba()` shadow, a 20px radius
   outside the 4/8/12 scale, an accent-tinted radial background, and "Bytebeam"
   copy where the product is BytePrism.

---

## 1. Findings

Severity follows the earlier audit. **P0** breaks accessibility or the
honesty claim. **P1** visibly degrades quality. **P2** is polish.

| # | Sev | Finding | Evidence |
| --- | --- | --- | --- |
| L1 | **P0** | Brand panel text fails WCAG AA in both themes | White on `accent`: 2.22 (light) / 1.77 (dark). `white/80` body: 1.88 / 1.57. `white/60` footer: 2.79 / 2.53. |
| L2 | **P0** | Fake auth affordances on a client-only demo: Google SSO, password reset, sign-up | Each one sets "…isn't available in this demo." Three dead ends on the first screen. |
| L3 | **P0** | The error message is not associated with a field, and focus is not moved | No `aria-invalid` / `aria-describedby`. `document.activeElement` is `<body>` after a failed submit. One message covers two fields. |
| L4 | P1 | Input borders are invisible as control boundaries | `border-line` on a `bg-canvas` fill: 1.20:1 light, 1.42:1 dark. The app now uses `line-strong` (≥3:1) for controls. |
| L5 | P1 | Touch targets under 44px | Checkbox 16×16, Forgot 108×20, Sign up 46×20, submit 41px, inputs 43px. |
| L6 | P1 | The demo notice is the least visible text on the page | `muted/80` at 12px is 3.95:1 and sits on the last line. Placeholder `muted/70` is 3.07:1 in light. |
| L7 | P1 | Dark theme: a bright mint brand slab and a green-tinted backdrop | The radial gradient mixes 30% accent into the canvas, and the panel is a full accent fill. Breaks ADR 0004 (accent ≤ 10% of the screen, neutrals stay neutral). |
| L8 | P1 | The brand is split: "Sign in to **Bytebeam**…" twice, against BytePrism everywhere else | Tab title and nav already say BytePrism. The Bytebeam wordmark (vendor logo) stays. |
| L9 | P1 | No landmark, and the heading order is wrong | No `<main>`. The `<h2>` "Welcome back" precedes the `<h1>` "Log in" in the DOM. |
| L10 | P1 | Tablet (768px): one 730px card with a 360px form floating in it, the logo at 24px, and the content in the top half | The brand panel is hidden below `lg`, so the card is mostly empty space. Card-in-padding also wastes width on phones. |
| L11 | P2 | Mixed verbs: heading "Log in", subtitle "Sign in…", button "Log in", benefit "Secure sign-in" | Pick one. |
| L12 | P2 | Off-token values | `#0a2a26`, `rgba(15,23,24,0.45)`, `rounded-[20px]`, a `transition-opacity` hover that dims the fill. |
| L13 | P2 | No theme toggle before sign-in | The page follows the stored or system theme, with no way to change it until you're inside. |
| L14 | P2 | Browser autofill is not styled | Chrome paints autofilled inputs with its own light background, which breaks dark theme. |
| L15 | P2 | Dead assets | `src/assets/login-fleet.webp`, `hero.png`, `react.svg` and `vite.svg` are not imported anywhere. |

What already works and should be kept: the show/hide password toggle with
`aria-pressed`, `autoComplete` hints, `noValidate` with the app's own
validation, "remember me" choosing between local and session storage, the
redirect back to the requested page, and the existing component and e2e
coverage.

---

## 2. Target design

**Layout.** Drop the floating card.
- **≥ 1024px:** a full-height two-column split. The brand column on the left
  is 45% wide and uses the neutral shell surface (`--color-shell-panel`). The
  form column on the right sits on `--color-canvas`.
- **< 1024px:** one column. The form is centred, with no card and no brand
  column. A compact header carries the logo and the theme toggle.

The form sits in a 400px measure in both cases.

**Brand column (≥ 1024px).**
- **Wordmark and copy:** the Bytebeam wordmark at 28px, then the
  product line "**BytePrism**: fleet telemetry that never misrepresents its own
  data".
- **Benefits:** the three benefit lines in `ink` and `muted`, with
  `accent-mark` check marks.
- **A truthful product preview:** a small static vignette using the real
  stale treatment, for example three device rows with one labelled
  "stale · 4m ago" in the stale colour. It's labelled "Sample". It shows the
  product's differentiator instead of a stock gradient.
- **Accent budget:** the accent appears only in the marks and the primary
  button.

The unused `login-fleet.webp` is an alternative to the vignette (see Q2).

**Form column.**
1. Theme toggle (top right, reusing `ThemeToggle`).
2. `<h1>` "Sign in to BytePrism", with "Use your fleet workspace account."
   underneath.
3. **Demo notice as a first-class element:** an info strip at the top of the
   form, in `accent-weak` with `ink` text: "Demo workspace: any email and
   password signs you in." It includes a **"Use demo account"** button that
   fills `operator@fleet.test` and a placeholder password, so trying the
   product takes one tap.
4. Email and password fields:
   - **Labels:** 13px/500 in `ink`.
   - **Size and border:** 44px tall, `line-strong` border, `surface` fill.
   - **Errors:** each field carries its own error, linked with
     `aria-describedby`, marked `aria-invalid`, and the first invalid field is
     focused on submit.
   - **Caps-lock hint:** a "Caps Lock is on" hint on the password field.
5. **"Keep me signed in"** in place of "Remember me", with a 44px-tall
   clickable row.
6. **Primary button:** "Sign in", 44px, using `accent` and `accent-ink`. Its
   hover changes the fill shade instead of dimming it.
7. **Removed:** Google, "Forgot password?" and "Sign up" (see Q1). If they
   must stay, show them as visibly disabled controls labelled "Not available
   in the demo", never as live-looking buttons.

**Tokens only.**
- **Surfaces:** shell tokens for the brand column, view-neutral tokens for
  the form.
- **Radius:** the `--radius-control` / `--radius-panel` scale.
- **Shadows and colour:** no raw hex, no `rgba` shadow, no accent-tinted
  backdrop.
- **Google mark:** the four-colour Google "G" is a brand mark and is exempt
  (ADR 0003), but it is removed under Q1 anyway.

---

## 3. Implementation plan

All work is in `src/features/auth/pages/LoginPage.tsx` plus small additions to
`src/index.css` and the tests. There is no new dependency and no `PanelSpec`
change. Each step ships with its tests (CLAUDE.md §2.1).

| Step | Change | Fixes | Tests (layer) |
| --- | --- | --- | --- |
| **1. Structure and landmarks** | Wrap the page in `<main>`. Make the brand column `<aside aria-label="About BytePrism">` with no heading above the `<h1>`. Build the split or single-column layout with container-safe breakpoints. Drop the floating card and the radial gradient. | L7, L9, L10, L12 | Component: one `main` landmark; the first heading is the `h1`. E2E: no horizontal overflow at 768 and 375; the form is fully visible above the fold at 768×1024. |
| **2. Brand column on tokens** | Shell-panel surface, `ink`/`muted` text, `accent-mark` checks, the "Sample" stale vignette (static markup, no query). | L1, L7, L12 | Unit (`contrast.test.ts`): the brand column's text pairs (`shell-ink` / `shell-muted` on `shell-panel`) and `accent-mark` on `shell-panel` in both themes. |
| **3. Honest affordances** | Remove the Google, Forgot and Sign-up stubs (pending Q1). Add the demo info strip and the "Use demo account" fill button. | L2, L6 | Component: no "Continue with Google", "Forgot password?" or "Sign up" controls. The demo notice is visible near the top. "Use demo account" fills both fields and submitting it signs in. Replaces the existing "stubbed affordances" test. |
| **4. Form accessibility** | Per-field errors with `aria-invalid` and `aria-describedby`. Focus the first invalid field on submit. Inputs and button `min-h-[44px]`, `line-strong` borders, `surface` fill. 44px "Keep me signed in" row. Caps-lock hint. | L3, L4, L5 | Component: an empty submit marks both fields invalid and focuses email. A bad email marks only email and keeps its message linked. Fixing a field clears only its own error. Caps-lock hint on `getModifierState('CapsLock')`. E2E: the submit, inputs and checkbox row are ≥ 44px tall at tablet width. |
| **5. Copy and brand** | "Sign in to BytePrism", "Sign in" button, "Keep me signed in". The Bytebeam wordmark is kept as the vendor logo. | L8, L11 | Component and e2e: update `Log in` → `Sign in` queries (`LoginPage.test.tsx`, `e2e/fixtures.ts`, `e2e/auth.spec.ts`). |
| **6. Polish** | Theme toggle on the page. Token-based `:-webkit-autofill` override. Delete the dead assets (or use `login-fleet.webp`, Q2). | L13, L14, L15 | Component: the theme toggle is present on `/login` and flips the theme. Build: `npm run build` still passes after the asset removal. |

**Order and risk.** Steps 1–4 are the substance and can land as one change.
Step 5 renames the heading and button that the e2e sign-in fixture keys on,
so it lands with the fixture update in the same change. Step 6 is
independent. Expected size: about 250 changed lines in `LoginPage.tsx`, about
40 in `index.css`, and about 120 in tests.

**Definition of done.** `npm run verify` passes. Both themes are checked by
eye at 1440, 768 and 375. Keyboard path: email → password → show/hide → keep
signed in → Sign in, with no trap. The contrast test covers every new colour
pair.

---

## 4. Questions before implementation

1. **Remove the Google / Forgot password / Sign up stubs, or keep them as
   visibly disabled?** My recommendation is to remove them. A demo that shows
   SSO it doesn't have contradicts the product's own claim.
2. **Brand column visual: the "Sample" stale-data vignette, or the existing
   `login-fleet.webp` photo?** My recommendation is the vignette. It shows the
   differentiator, follows the theme, and adds no image weight.
3. **Is "Use demo account" (one-tap fill with `operator@fleet.test`) wanted?**
   It makes the demo faster to try. Leave it out if the page should look like
   a production sign-in.
4. **"Sign in" or "Log in"?** I recommend "Sign in", which is the more common
   web convention. It touches the e2e fixture either way.
