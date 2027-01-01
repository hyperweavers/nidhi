# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies. Follow the templates in `.github/ISSUE_TEMPLATE/` (feature / bug / idea) so new issues are agent-ready: problem, scope, and machine-checkable acceptance criteria.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Sub-issues / blocking**: use GitHub native dependencies where available (`gh issue create --blocked-by <n>,<n>`, `gh issue edit <child> --add-blocked-by <blocker>`, gh 2.94+); otherwise put `Blocked by: #<n>` / `Part of #<parent>` at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Comment**: `gh issue comment <number> --body "..."` (triage comments start with the AI disclaimer required by the `triage` skill).
- **Labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`. Category labels only (`bug` / `enhancement` + `app/*`); workflow state lives on the project board (see `docs/ai-dlc/USAGE.md`).
- **Close**: post the explanation with `gh issue comment`, then `gh issue close`.

Infer the repo from `git remote -v` (gh does this automatically in a clone). File only into this repo; before the first `gh issue create` of a session verify with `gh repo view --json nameWithOwner`.

**This repo is public.** Issue bodies and comments must never contain secrets, tokens, or personal data.

## Project board

The org project board is the backlog/priority surface. Its Status field mirrors the
lifecycle in `docs/ai-dlc/USAGE.md`; keep board and issue labels consistent —
if they ever disagree, the PR list and issue timeline are truth.

## OpenSpec bridge

- An approved issue becomes an OpenSpec change (`openspec-propose`); the change folder references the issue number, and the issue is the durable brief/ticket record (`to-spec` publishes the spec to the issue; `to-tickets` breaks it into blocked-by issues).
- `queued` on the board means the proposal PR has been merged by a human and a subagent may start apply. It never means an agent may merge.
- Wayfinder maps are single issues labelled `wayfinder:map` with child tickets labelled `wayfinder:research` / `wayfinder:prototype` / `wayfinder:grilling` / `wayfinder:task` (see wayfinding operations in the `/wayfinder` skill).
