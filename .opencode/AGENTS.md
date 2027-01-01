# Nidhi — Nx Angular Monorepo

Developer/agent workflow rules live in the workspace-root [`AGENTS.md`](../AGENTS.md) — the single source of truth for planning, triage, and PR rules. This file keeps only Nx/Angular mechanics that change too often to duplicate there.

## Nx in this workspace

- Package manager: pnpm. Run tasks as `pnpm nx <target> <project>` (e.g. `pnpm nx test pangu`); prefer `pnpm nx affected` for subset runs.
- Nx Cloud: the workspace is connected via `nxCloudId` in `nx.json` (identifier, not a credential). Local runs authenticate per developer (`nx login` → personal access token stored locally); CI authenticates with the `NX_CLOUD_ACCESS_TOKEN` secret (see `.github/workflows/ci.yml`). Never commit tokens.
- Module boundaries: enforced by `@nx/enforce-module-boundaries`. Path aliases `@nidhi/shared-logger`, `@nidhi/shared-sentry` map to `libs/`.
- Scaffolding: use the `nx-generate` skill (and `link-workspace-packages` after creating workspace packages); navigate the project graph via the `nx-workspace` skill / Nx MCP tools. Check `node_modules/@nx/<plugin>/PLUGIN.md` for plugin specifics; never guess CLI flags.

## Dexie

- Schema versions live in `apps/<app>/src/app/db/dexie.version.ts` (applied by `AppDB`); shipped versions are immutable — append `version(n + 1)` with pure local `upgrade()` transforms. No network in migrations; backfills live in core services. Full conventions: `docs/architecture.md` §8.

## Angular conventions (summary — details in root AGENTS.md / DESIGN.md)

- Standalone components only (no `NgModule`), `ChangeDetectionStrategy.OnPush`, `inject()` DI, `@UntilDestroy` for RxJS lifecycles.
- Tailwind CSS + Flowbite utilities; component-scoped styles only for overrides. `DESIGN.md` (workspace root) is the UI source of truth.
- MSW is configured for dev + test in every app (`apps/*/public/mockServiceWorker.js`, handlers at `apps/*/src/app/mocks/handlers.ts`).
- Sentry via `@nidhi/shared-sentry`; production only; `beforeSend` strips query strings.
