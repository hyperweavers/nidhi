# AI-DLC usage guide

How a solo developer (1–2 irregular hours/day, free models only) runs this workspace:
you think and approve; agents capture, grill, spec, implement in background, and open
PRs. You are the only one who merges. Full lifecycle + audit facts: `README.md` in this
folder. Binding rules: root `AGENTS.md` (§ AI-DLC, § Agent skills).

## The loop at a glance

```
dump ideas ─► inbox issues ─► triage/grill ─► OpenSpec proposal ─► your approval (merge proposal PR)
                                                              │
        your review + merge ◄── PR with evidence ◄── background apply (worktree, PR-only)
```

Stage names below match `README.md` Stages 0–5.

## 1. You dump, the agent files (Stage 1 — inbox)

- Type ideas verbatim in chat — fragments, any order, no structuring. Structuring is the agent's job.
- Agent files each as a GitHub issue (`idea` + `app/*` labels), de-duplicates, and closes raw dumps as duplicates pointing at the working issue once one exists.
- Repo is **public**: never paste secrets, tokens, or personal financial data into dumps.

## 2. Triage and grill (Stage 2 — attended, your scarce hour)

- Start from the board: [Project 6 "Nidhi"](https://github.com/orgs/hyperweavers/projects/6) (public). Issues #92–#125 are ungrilled starting points — grill before spec, never treat them as final.
- **Fuzzy idea?** Use `openspec-explore` (widen: find the problem). **Scoped issue?** Use `grill-with-docs` (narrow: exhaust the decision tree, glossary/ADRs inline). Never run both in one session — that's duplicate interviewing.
- Labels move `idea → needs-grill → spec-ready`; board Status mirrors them (`Backlog → Ready`). See `docs/agents/triage-labels.md`.
- WIP discipline: **1 active change, ≤2 in proposal.** If the board shows more, stop starting and finish something.

## 3. Spec (Stage 3 — OpenSpec, your approval gate)

- Agent drafts `openspec/changes/<slug>/proposal.md` + `tasks.md` (lite by default; specs/design/ADR only for cross-app, shared-lib, or new-capability work).
- Agent commits on `ai-dlc` (or the change branch), pushes, opens a **proposal PR**. Nothing merges without you.
- **You read the proposal and merge the PR** — this 10-minute gate is the cheapest place to kill a wrong spec. Implementation may only start after this merge.

## 4. Background execution (Stage 4 — agent works, you supervise)

- One worktree/branch per change; sequential tasks; TDD (Jest); T1 always, T2 before PR (root `AGENTS.md` verification tiers).
- Agent stops and parks (handoff: Done / Next / Blockers + BLOCKED questions) on ambiguity, repeated failures, or free-tier rate limits — **never guesses past a blocker**. Resume from the handoff doc alone.
- Free models only, preference order: OpenCode free → Copilot free → Gemini free → NVIDIA free → OpenRouter free → Cline free. Unauthed providers are never routed to; default `opencode/big-pickle`.
- Agent opens the implementation PR with evidence (commands, results, screenshots) and sets board Status → `In Review`. **Agents never merge, never push `main`** — branch protection enforces it.

## 5. You review and merge (Stage 5 — async)

1. Read the digest/PR: evidence, blocked questions, limits hit.
2. Approve / request changes / merge (**your click only**).
3. After merge: agent archives the OpenSpec change; #96-style "proving" issues close only when their pattern was actually exercised.

## Quick reference

| You type / do | What happens |
|---|---|
| Dump ideas in chat | Agent files inbox issues, dedupes, ranks |
| "grill #92" / `/grill-with-docs` | Decision-tree interview → glossary/ADRs as you decide |
| "explore X" / `/openspec-explore` | Fuzzy framing session, no writes |
| Approve a grill outcome | Agent drafts OpenSpec proposal + tasks |
| Merge proposal PR | Background apply unlocked (worktree, sequential, parked-on-blocker) |
| Review implementation PR | You merge; agent archives change |

## Failure modes worth knowing

- **Review latency is the bottleneck**, not implementation speed. If PRs pile up unreviewed, the fix is fewer starts (WIP limits), not faster agents.
- **Free-tier limits reset at unknown hours** — expect parks; they're handled, not emergencies.
- **Old laptop host:** one worktree per task, handoff written before risky steps, concurrency 1. Git branches/PRs are the only Mac↔Windows sync — never a shared working tree.
- **Stale board?** Recovery truth is labels + PRs (`gh issue list --label queued`, open PR list), not board pixels. Agents must keep both in sync; flag divergence instead of silently picking one.
