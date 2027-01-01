## Summary

<!-- What changed and why, in 2-4 sentences. Link the issue(s): Closes #… / Refs #… -->

## Change type

- [ ] Feature
- [ ] Bug fix
- [ ] Refactor (no behavior change)
- [ ] Docs / chore
- [ ] OpenSpec proposal (docs only — implementation follows after merge)

## OpenSpec

<!-- openspec/changes/<slug>/ — proposal-only PRs check the first box only. -->

- [ ] Proposal only (no code changes)
- [ ] Implements the approved proposal in `openspec/changes/<slug>/`
- [ ] Archive pending (merge this PR first, archive after)

## Evidence (required — claims without output are not done)

<!-- Paste the actual command output, trimmed. Local CPU is cheap; paste only the tail. -->

- Build: `pnpm nx build <app>` — …
- Tests: `pnpm nx test <app>` — …
- Lint/format/typecheck (when applicable): …
- Visual smoke (UI changes): screenshot path in `tmp/` + 0 console errors — …

## Risk & rollback

<!-- Blast radius: apps/data touched, migrations, Dexie schema version changes. How is this undone? -->

## Reviewer checklist

- [ ] Acceptance criteria from the linked issue are all checked or explicitly deferred
- [ ] No secrets, tokens, or personal data in the diff, screenshots, or logs
- [ ] Conventions followed (AGENTS.md / docs/architecture.md / DESIGN.md)
- [ ] CI `Format, Lint, Build & Test` green

## Agent notes

<!-- If an agent produced this: model/provider used, parks/assumptions made, BLOCKED questions resolved. Humans delete this section. -->
