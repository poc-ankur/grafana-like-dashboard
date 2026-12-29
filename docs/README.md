# BytePrism docs

Process documentation for humans and AI agents. The code-level instructions live
in [`../CLAUDE.md`](../CLAUDE.md); this directory holds the role knowledge and
the formats each role produces.

## The system

- [development.md](development.md) — setup, architecture, decisions, deployment, tests
- [overview.html](overview.html) — the README as one page for presenting; open it from
  disk, and rebuild it with `npm run build:overview`
- [architecture.md](architecture.md) — architecture of the proof of concept, and a
  proposed production design
- [how-ai-works.md](how-ai-works.md) — the assistant in plain English

Their pictures are in [`images/`](images/); each diagram has its `.svg` source
beside it.

## Playbooks

One per role. The matching subagent in [`../.claude/agents/`](../.claude/agents/)
is the operating instruction; the playbook is the standard it works to. Read the
playbook when you want the detail, the checklists, and the repo-specific rules.

| Playbook | Role | Core question |
| --- | --- | --- |
| [product-manager.md](playbooks/product-manager.md) | Product Manager | Should we build it, and what exactly ships? |
| [architect.md](playbooks/architect.md) | Architect | Where does it live, and what does it constrain? |
| [tech-lead.md](playbooks/tech-lead.md) | Tech Lead | In what order, and is it ready? |
| [ux-designer.md](playbooks/ux-designer.md) | UI/UX Designer | What does it look like and say? |
| [qa.md](playbooks/qa.md) | QA Engineer | What could go wrong, and what do we test? |
| [test-engineer.md](playbooks/test-engineer.md) | Test Engineer | How is that test written here? |
| [security.md](playbooks/security.md) | Security Reviewer | What can an attacker actually do? |

## Templates

What each role fills in.

| Template | Filled by | For |
| --- | --- | --- |
| [prd.md](templates/prd.md) | Product Manager | Scope, acceptance criteria, states |
| [adr.md](templates/adr.md) | Architect | A decision that constrains future work |
| [design-spec.md](templates/design-spec.md) | UI/UX Designer | A surface, state by state, with its a11y contract |
| [test-plan.md](templates/test-plan.md) | QA Engineer | Risk, cases, layers, what is not tested |
| [bug-report.md](templates/bug-report.md) | Anyone | A reproduction and its regression test |
| [definition-of-done.md](templates/definition-of-done.md) | Everyone | The merge gate |

## Records

- [`adr/`](adr/) — architecture decision records, numbered sequentially
- [`prd/`](prd/) — product requirement docs, one per feature

## Workflows

Slash commands in [`../.claude/commands/`](../.claude/commands/) chain the roles:

| Command | Chain |
| --- | --- |
| `/feature` | PM → architect → UX → implement → tests → tech-lead review |
| `/bugfix` | reproduce → failing test → fix → verify → check siblings |
| `/review` | tech-lead + QA + security against the definition of done |
| `/adr` | architect writes a numbered ADR |
| `/test-gap` | QA finds untested behaviour → test-engineer fills it |

## The one rule that is enforced mechanically

Tests ship with the change. `.claude/hooks/require-tests.mjs` refuses to end a
Claude Code turn when files under `src/` or `api/` changed and no test file
changed with them. See [`../CLAUDE.md`](../CLAUDE.md) §2.1.
