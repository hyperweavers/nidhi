# Nidhi AI-DLC — supervised background development

One solo developer, 1–2 irregular hours/day, free models only. Agents capture, organize,
spec, and implement in background (Mac and/or mirrored Windows laptop); the developer
supervises asynchronously and is the only one who merges.

**Start here:** [`USAGE.md`](./USAGE.md) — how to drive the loop day to day. This README
is the runbook behind it: audit facts, stage gates, and owner-only setup steps.

Plan of record: `~/.opencode/plan/nidhi-ai-dlc-plan.md` (outside repo). This file is the
in-repo runbook: audit facts, stage gates, and owner-only setup steps.

## Stages

0. **Audit** — versions, providers/models + limits, tracker, machine readiness. Done on
   this Mac 2026-12-22 (below); must be repeated on the Windows laptop before it runs batches.
1. **Inbox** — ideas land as GitHub Issues (`idea` label). Developer dumps verbatim;
   agents file, de-duplicate, and apply labels (repo is public: keep dumps free of secrets
   and personal data). Backlog/priority surface of record: **GitHub Project 6 "Nidhi"**
   (public) — working specs live in issues #92–#125 (ungrilled starting points, grill
   before spec), board Status mirrors lifecycle, raw dumps (#126–148) closed as
   duplicates pointing at them. AI-DLC itself tracked as #149.
2. **Triage + grill** — labels move `needs-grill → spec-ready → queued` (or `deferred` /
   `killed`). Ranked by impact × effort × free-tier feasibility. WIP: 1 active, ≤2 proposal.
   Expense tracker goes through wayfinder decision tickets; no scaffold until cleared.
3. **Spec** — OpenSpec under `openspec/changes/<slug>/`. Lite (proposal + tasks) by
   default; specs/design/ADR only for cross-app, shared-lib, or new-capability work.
   Proposal PR is merged by the developer before apply starts.
4. **Background execution** — one worktree/branch per change, sequential tasks, TDD,
   T1 always, T2 before PR. Stop-and-park (handoff + BLOCKED questions) on ambiguity,
   repeated failures, or rate limits. PR only — agents never merge, never push `main`.
5. **Supervision** — per-run digest (PRs + evidence, blocked questions, limits hit);
   developer answers, merges, then the change is archived. Retro updates this file.

Install sequence (stage-gated, report between stages): 1) OpenSpec init + lite config
(done), 2) Superpowers for OpenCode + trigger-conflict spike (done: pinned `#v7.1.0`
as a project plugin in `.opencode/opencode.json`; precedence rule in root `AGENTS.md`
suppresses `brainstorming`/`writing-plans` under OpenSpec/triage work — spiked
2026-12-22, `openspec-apply-change` was selected and brainstorming did not fire),
3) Pocock cherry-pick skills (done: 12 skills in `.opencode/skills/`; setup decisions
in `docs/agents/` — GitHub tracker, mapped triage labels, single-context glossary). pstack is not installed (Cursor/Claude only);
gstack deferred pending OpenCode-host verification. Details and rejected alternatives:
plan of record §3–4.

## Stage 0 audit (Mac, 2026-12-22)

| Check | Result |
| --- | --- |
| OpenCode / OpenSpec | v2.0.8 / 2.4.1 (template needs 2.0+) |
| Node / pnpm | v26.9.0 / 12.5.1 · worktrees need `pnpm install` (`node_modules` absent in fresh worktree) |
| Auth in OpenCode | Only a Gemini API key stored; 30 models listed (`google/gemini-*`, `opencode/big-pickle`) |
| Gemini tier | **Unverified** — confirm free tier/quota in Google AI Studio (owner step) |
| GitHub | `hyper-weavers/nidhi`, public, Issues enabled, default `main`; branch protection enabled in Stage 1 (require PR + `Format, Lint, Build & Test`, strict, admins enforced, 0 approvals) |
| Nx Cloud | CI uses `NX_CLOUD_ACCESS_TOKEN_READ_ONLY` secret; **locally not connected** (no token in `nx.json`). Connect pending owner token (below) |
| Power | Mac `sleep 0 (sleep prevented by OpenCode)` — overnight runs viable while session alive |
| Model ids | Config used invalid `big-pickle/model`; Stage 1 fixed all 11 refs to `opencode/big-pickle` |

## Model routing (free only, preference order)

1. OpenCode free (default today: `opencode/big-pickle`)
2. GitHub Copilot free · 3. Gemini free · 4. NVIDIA free · 5. OpenRouter free · 6. Cline free

Not yet authed on this Mac: Copilot, NVIDIA, OpenRouter, Cline. Owner-only setup per
provider: run `opencode auth login` (interactive wizard; never paste keys into chat/repo),
then verify with `opencode models | grep -i <provider>` and confirm the free tier on the
provider dashboard. Route an agent to a provider only after both checks pass; record any
change here and in `.opencode/opencode.json` together.

## Owner-only pending steps

- [ ] Verify Gemini API key is on a free tier (Google AI Studio quota page).
- [ ] `opencode auth login` for each wanted provider above; verify models list.
- [ ] Connect local Nx Cloud: get the org token from the Nx Cloud console, then run the
      connect flow (`pnpm nx connect --help` first — never guess flags) on each machine.
- [ ] Windows mirror: repeat this audit (versions, `opencode auth list`, `opencode models`,
      `pnpm install`, `NX_CACHE_DIRECTORY` in worktrees) before it runs any night batch.
      Git branches/PRs are the only sync between hosts — never a shared working tree.
