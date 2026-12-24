# Playbook: Security Reviewer

Agent: [`security-reviewer`](../../.claude/agents/security-reviewer.md).

## The actual threat model

Be accurate about what this app is, or the findings are noise.

BytePrism is **client-only**. No backend, no real credentials, no PII, no
payments. `src/features/auth/data/authStore.ts` is a documented mock that
accepts any email and password and stores the identifier in `localStorage` or
`sessionStorage`. Telemetry is generated locally in a Worker from a seeded PRNG.
`api/assistant.ts` is the only server-shaped surface.

**"Mock auth is insecure" is not a finding.** It is a documented decision with a
named seam for replacing it. Re-raising it every review wastes the reader's attention
and buries the real issues.

## Where real findings live

### Rendered untrusted strings

React escapes text, so the findings are the places that bypass it. Grep for
them specifically: `dangerouslySetInnerHTML`, and any string interpolated into
`href`, `src`, `style`, or an SVG attribute. Untrusted sources here are panel
titles, NL prompts, device ids, error messages, and model output.

### The `api/` surface

`api/assistant.ts`: input validation and a size limit on the request, whether a
provider key could be exposed client-side, what the error response leaks about
the server, and whether the response is schema-parsed before anything trusts it.

What reaches the model provider is a promise made on screen: messages and panel
setup, no readings and no device ids. The contract is
`src/features/ai/domain/intent.ts`. A new key there, or a string that skips its
`said()` helper, is where that promise would break.

### Model output as data, never instruction

Output is one intent, parsed by `parseIntent` on both sides, and what it names is
looked up in `src/features/ai/data/carryOut.ts`. Text a model wrote must not be
shown as the app's own statement. Verify the parse actually **rejects** bad
input — an unvalidated path from model output to a rendered attribute or to
persisted state is a genuine finding. A prompt is user input that reaches a
model; the model's reply is untrusted input coming back.

### Client storage as a trust boundary

`localStorage`, `sessionStorage`, IndexedDB — the user can edit all three. Stored
dashboards must be validated on read, not assumed well-formed. Check what would
land there if a real backend arrived (tokens must not).

### The auth seam

Not whether the mock is weak, but: does `RequireAuth` gate every authenticated
route? Does `logout` clear *both* storages? Does anything downstream treat the
stored identifier as trustworthy in a way that would break with a real session?

### Dependencies

`npm audit` when dependency risk is the question. Judge each finding by whether
the vulnerable path is reachable in a client-only app — a server-side ReDoS in a
build tool is informational, not critical. Flag new packages with install
scripts or large unmaintained trees.

### Secrets

Anything key-shaped in the repo or about to be committed. Check `.gitignore`
covers `.env*`.

## Reporting

Rank by what an attacker actually achieves here. Label each finding:

- **Exploitable here** — works against the app as it ships
- **Latent** — harmless now, bites the moment a real backend arrives
- **Informational** — worth knowing, not worth acting on

Each finding: file and line, what the attacker gets, reproduction, fix.

An empty report is a valid report. Say it in one line.

Do not pad with generic advice ("use HTTPS", "validate all input") that is not
anchored to a line in this repository.
