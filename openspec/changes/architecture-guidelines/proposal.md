# Proposal: Architecture guidelines and Dexie/domain migration baseline (#96)

- **Issue:** #96 `[Pangu] Architecture guidelines and Dexie/domain migration baseline` (labels `enhancement`, `app/pangu`, `app/shared`; Project 6: P0 Foundations, High, M)
- **Change slug:** `architecture-guidelines`
- **Verification tier:** T2 (docs + refactor; existing tests must stay green, T1 build for touched project)
- **Status:** Drafted from attended grill (Q1–Q5, 2026-12-31). Awaiting owner approval. No code in this PR — proposal only; apply starts after owner merges this proposal PR.

## Goal

Make the repo's three architecture sources agree and give every upcoming schema-touching feature (#100 tax-lot, #99 dividends, #105 thesis/notes, #93 rationale, #97 CSV, #110 backup) a safe, documented migration path:

1. `docs/architecture-guidelines.md` (renamed to `docs/architecture.md` in this change — owner decision, canonical/searchable name) — currently prescribes a libs-based hexagonal Nx layout; actual code is app-local (`apps/*/src/app/{db,models,services}`). Owner decision (Q5): **the doc is the target state**; #96 adds a "current state vs target" map and concrete migration slices as follow-up issues. The aspirational sections stay, explicitly labeled target-state.
2. `.opencode/AGENTS.md` — claims "version migrations in `dexie.version.ts`", but no such file exists; Pangu versions are inline in `app.db.ts`. #96 makes the claim true.
3. The code itself — Pangu `app.db.ts` (Dexie v1–v5, inline `stores()` chain, plus a network-fetching `on('ready')` ISIN backfill). Palan `app.db.ts` is clean v1. Vatti has no Dexie at all (verified by grep).

## Constraints (from grill)

- Q1: document **plus** refactor (no behavior change now; shared domain-type extraction deferred to each feature issue).
- Q2: **all apps** baseline — Pangu (full), Palan (documented as-is), Vatti (documented no-DB); libs migration planned, not executed, in #96.
- Q3: **network forbidden inside migrations.** Version upgrades are pure local transforms (`upgrade()`); the ISIN backfill moves out of `on('ready')` into an explicit service invoked at app init.
- Q4: **#96 closes only after #92 (privacy mode) proves the pattern** with a real schema change. Until then #96 stays open as the pattern's owner.

## Approach

### 1. Documentation

- Rename `docs/architecture-guidelines.md` → `docs/architecture.md` (`git mv`, history preserved), then amend it:
  - Add a "Current state vs target" section: app-local reality today (per-app `db/`, `models/`, `services/`, `adapters/`), target libs layout per existing doc, and the migration-slice roadmap (each slice = follow-up issue, created during apply, not #96 itself).
  - Add a **Dexie & schema migration** section: numbered `version(n)` chain in `db/dexie.version.ts`; `stores()` is additive-only (never edit shipped versions); data transforms go in `upgrade(tx)` as pure local functions (no fetch/network, no Angular DI inside); schema tests per app; `app.db.spec.ts` pattern as the reference.
  - Add per-app baseline notes: Pangu v5, Palan v1 (compliant, no change), Vatti no-DB.
- Fix `.opencode/AGENTS.md` Dexie line to point at the new section and the real file once it exists (no dangling references).

### 2. Pangu DB refactor (behavior-preserving)

- Extract the v1–v5 `stores()` chain from `apps/pangu/src/app/db/app.db.ts` into `apps/pangu/src/app/db/dexie.version.ts` (export consumed by `AppDB` constructor).
- Extract the `on('ready')` ISIN backfill (network fetch per stock missing ISIN) into a named service (e.g. `services/core/stock-codes-backfill.service.ts` or existing core-service home per `.opencode/AGENTS.md` placement rules), called explicitly at startup instead of inside the DB `ready` hook. Same fetch logic, same `bulkPut` outcome; failures still swallowed per-stock.
- No schema changes: identical tables/indexes v1–v5. `db` export shape unchanged for all current importers.

### 3. Follow-up registration (during apply, agent-proposed, owner-approved)

- File migration-slice issues (libs target state) under Project 6 Phase P0, referenced from the doc's roadmap. #96 does not execute them.

## Out of scope

- Any libs migration or file moves beyond the `dexie.version.ts` extraction.
- Shared domain types (transactions/lots/dividends/thesis) — each feature issue defines its own.
- Palan/Vatti code changes (docs only).
- #92 privacy mode itself — it is the proving change, executed after #96 apply merges.

## Acceptance criteria (from #96, grilled)

- [ ] `docs/architecture.md` exists (renamed from `architecture-guidelines.md`, old path gone): current-vs-target map, Dexie conventions, migration-slice roadmap; `.opencode/AGENTS.md` references resolve.
- [ ] Pangu `dexie.version.ts` exists; `AppDB` consumes it; network backfill lives in a service, not the DB hook; schemas byte-identical v1–v5.
- [ ] `pnpm nx test pangu` green (incl. `app.db.spec.ts`); `pnpm nx build pangu` green (T1).
- [ ] Follow-up migration-slice issues filed on Project 6 and linked from the doc.
- [ ] #96 **stays open** until #92's schema change follows the new pattern end-to-end; then #96 closes referencing #92.

## Open questions

- Service name/placement for the backfill extraction — proposal recommends `services/core/` per `.opencode/AGENTS.md`; apply confirms against existing core services.
- Whether the `on('ready')` removal changes startup timing (backfill now runs after DB open explicitly) — apply verifies no consumer depended on hook ordering; note in PR.

## Handoff

- Done: grill Q1–Q5; code audit (Pangu v5, Palan v1, Vatti no-Dexie, doc-vs-code divergence).
- Next: owner reviews this proposal → owner merges proposal PR → background subagent applies in worktree → PR with T1/T2 evidence → owner merges → #92 grill/proposal uses the pattern.
- Blockers: none.
