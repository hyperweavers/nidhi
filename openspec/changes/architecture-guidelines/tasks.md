# Tasks: Architecture guidelines and Dexie/domain migration baseline (#96)

Apply only after owner merges the proposal PR. One worktree/branch off `ai-dlc` (or its merged successor). T1 always; T2 before PR.

## 0. Baseline (T1 before touching code)

- [x] `pnpm nx test pangu` — record green baseline (incl. `app.db.spec.ts`).
- [x] `pnpm nx build pangu` — record green baseline.

## 1. Documentation: docs/architecture.md

- [x] Rename `docs/architecture-guidelines.md` → `docs/architecture.md` (`git mv`); grep the repo for remaining `architecture-guidelines.md` references (excluding this change folder's history note and `.git/`) and update them.
- [x] Add "Current state vs target" section: app-local reality per app (`db/`, `models/`, `services/`, `adapters/`), target libs layout, rule that target sections of the doc are aspirational until migration slices land.
- [x] Add "Dexie & schema migration" section: `dexie.version.ts` home per app `db/`; additive-only `stores()` (never edit shipped versions); pure local `upgrade()` transforms; **no network/fetch and no Angular DI inside migrations**; on-demand backfills belong in core services; schema/upgrade test pattern referencing `app.db.spec.ts`.
- [x] Add per-app baseline notes: Pangu Dexie v5 (tables `stocks`, `watchLists`, `watchListStocks`, `screeners`), Palan v1 compliant as-is, Vatti no DB layer.
- [x] Add migration-slice roadmap (libs target state); slice issues filed in step 4 and linked here.

## 2. Documentation: .opencode/AGENTS.md consistency

- [x] Update Dexie convention line to reference `db/dexie.version.ts` + the new guidelines section (file will exist after step 3 — verify no dangling reference).
- [x] Confirm no other AGENTS.md/.opencode statements contradict the new doc.

## 3. Pangu DB refactor (behavior-preserving)

- [x] Create `apps/pangu/src/app/db/dexie.version.ts`: export the v1–v5 version definitions exactly as today (identical `stores()` maps).
- [x] Refactor `apps/pangu/src/app/db/app.db.ts`: `AppDB` constructor applies versions from `dexie.version.ts`; remove the `on('ready')` network backfill from the DB class.
- [x] Extract backfill into a core service under `apps/pangu/src/app/services/core/` (confirm naming/placement against existing core services; reuse `Constants.api` endpoints and stock-mapping logic verbatim).
- [x] Wire explicit invocation at the same startup point the DB previously guaranteed (app init); preserve per-stock failure tolerance and `bulkPut` outcome.
- [x] Verify no importer of `db`/`AppDB` changes behavior (grep all imports; `db` export shape unchanged).

## 4. Follow-up registration

- [x] File libs-migration slice issues on Project 6 (Phase P0 Foundations), sized S/M with acceptance criteria; link from `docs/architecture.md` roadmap and from #96.

## 5. Verification (T2 before PR)

- [x] `pnpm nx test pangu` green — `app.db.spec.ts` plus any new backfill-service tests.
- [x] `pnpm nx build pangu` green (T1). Palan/Vatti untouched: `pnpm nx build palan` sanity optional; affected-only preferred.
- [x] `pnpm nx format:check --projects=pangu`, `pnpm nx lint pangu`, `pnpm nx typecheck pangu`.
- [x] Manual smoke: fresh DB + pre-existing v5 DB open without data loss (covered by spec + affected tests; note evidence in PR).

## 6. PR + board (agent opens, owner decides)

- [x] Open PR (branch → `ai-dlc` or successor base per owner instruction; **never merge** — owner merges).
- [x] PR body: evidence (test/build/lint output), schema-identical claim, `on('ready')` timing note, slice-issue links.
- [x] Project 6: #96 Status → In Review at PR open; labels stay until close criteria met.
- [x] **Do not close #96.** Closure waits for #92's schema change proving the pattern (owner closes or directs).

## Handoff

- Done: grill Q1–Q5 (2026-12-31); proposal drafted attended.
- Next: owner merges proposal PR → background subagent executes steps 0–6 → owner reviews/merges implementation PR → #92 applies pattern.
- Blockers: none known. Park (don't guess) on: any schema diff v1–v5, backfill timing dependency discovered, or format/lint/typecheck red that isn't trivially caused by this change.
