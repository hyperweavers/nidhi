# AI-DLC — AI-assisted development workflow

How this workspace uses AI agents (OpenCode, OpenSpec SDD, Superpowers, vendored
skills) under human review. Start with [`USAGE.md`](./USAGE.md) for the day-to-day
loop; this file is the reference behind it.

## Principles

- **Humans gate, agents execute.** Every spec and every merge needs a human click.
  Agents open PRs with evidence; they never merge and never push `main`.
- **Spec before code.** Scoped work goes through an OpenSpec proposal first
  (lite by default — see `openspec/config.yaml`).
- **One active change at a time** (WIP limits in root `AGENTS.md`).
- **Stop and park, never guess.** Ambiguity, repeated gate failures, or provider
  rate limits produce a handoff (Done / Next / Blockers) plus BLOCKED questions.
- **One source of truth per concern.** Root `AGENTS.md` holds workflow rules;
  `.opencode/AGENTS.md` holds Nx/Angular mechanics. This folder holds the lifecycle.

## Components

| Piece                                                    | Role                                                                                                                                                                                                                 |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenSpec (`openspec/`)                                   | Spec spine: proposal → (specs/design) → tasks → apply → archive                                                                                                                                                      |
| Superpowers plugin (pinned in `.opencode/opencode.json`) | Execution skills: worktrees, subagent-driven development, TDD, verification, finishing a branch. Its planning skills are scoped off where OpenSpec/grill already own planning (see root `AGENTS.md` precedence rule) |
| Vendored skills (`.opencode/skills/`)                    | Grill/triage/wayfinder/handoff etc. (Matt Pocock set) + repo skills (Nx, Angular, testing, security)                                                                                                                 |
| GitHub Project board                                     | Backlog/priority surface; Status mirrors the lifecycle (see `USAGE.md` diagram)                                                                                                                                      |
| GitHub Issues                                            | Durable specs and triage record (`gh` CLI)                                                                                                                                                                           |

pstack is not used (Cursor/Claude harness); gstack is deferred. Rationale: plan of
record is intentionally not committed — see issue history if needed.

## Machine-independent setup

- OpenCode 2.0.4+ with the project plugin in `.opencode/opencode.json` (Superpowers pinned to a release tag for reproducibility).
- `pnpm install` per checkout/worktree; set `NX_CACHE_DIRECTORY` when running Nx inside a git worktree.
- Nx Cloud: workspace connects via `nxCloudId` in `nx.json`; authenticate per developer (`nx login`), CI via secret. Never commit tokens.
- Any `opencode auth login` provider works; route agents only to providers you have authenticated and verified (`opencode models`).
- Skills: `.opencode/skills/` and `.agents/skills/` are tracked on purpose — committing a skill there shares it with every contributor's agent. Add internal skills under `.opencode/skills/<name>/SKILL.md`; keep upstream/generated skills pinned to known-good versions.
