# Issue tracker: GitHub

Issues and specs for this repo live as GitHub issues in `hyperweavers/nidhi`. Use the `gh` CLI for all operations.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..."`. Use a heredoc for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments`.
- **List issues**: `gh issue list --state open --json number,title,body,labels,comments --jq '[.[] | {number, title, body, labels: [.labels[].name], comments: [.comments[].body]}]'` with appropriate `--label` and `--state` filters.
- **Sub-issues / blocking**: use GitHub native dependencies where available (`gh issue create --blocked-by <n>,<n>`, `gh issue edit <child> --add-blocked-by <blocker>`, gh 2.94+); otherwise put `Blocked by: #<n>` / `Part of #<parent>` at the top of the child body. A ticket is unblocked when every blocker is closed.
- **Comment**: `gh issue comment <number> --body "..."` (triage comments start with the AI disclaimer required by the `triage` skill).
- **Labels**: `gh issue edit <number> --add-label "..."` / `--remove-label "..."`. Vocabulary: `docs/agents/triage-labels.md`.
- **Close**: post the explanation with `gh issue comment`, then `gh issue close`.

Infer the repo from `git remote -v` (gh does this automatically in a clone). File only into `hyperweavers/nidhi`; before the first `gh issue create` of a session verify with `gh repo view --json nameWithOwner`.

**This repo is public.** Raw idea dumps must contain no secrets, tokens, or personal data. Keep inbox bodies minimal; details that are private stay out of issues entirely.

## Pull requests as a triage surface

**PRs as a request surface: no.** External PRs are not triaged as feature requests; `/triage` reads this flag.

## OpenSpec bridge

- A `spec-ready` issue becomes an OpenSpec change (`openspec-propose`); the change folder references the issue number, and the issue is the durable brief/ticket record (`to-spec` publishes the spec to the issue; `to-tickets` breaks it into blocked-by issues).
- `queued` means the proposal PR has been merged by the developer and a background agent may start apply. It never means an agent may merge.
- Wayfinder maps are single issues labelled `wayfinder:map` with child tickets labelled `wayfinder:research` / `wayfinder:prototype` / `wayfinder:grilling` / `wayfinder:task` (see wayfinding operations in the `/wayfinder` skill; used for the expense tracker).

## When a skill says "publish to the issue tracker"

Create a GitHub issue. **When a skill says "fetch the relevant ticket"**, read it as in **Read an issue** above.
