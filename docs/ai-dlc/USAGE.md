# AI-DLC usage guide

How to drive the AI-assisted workflow in this repo, whether you are the maintainer
or a contributor. Agents capture, grill, spec, and implement in worktrees; a human
reviews and merges. Reference behind this guide: `README.md` in this folder and root
`AGENTS.md` (binding rules).

## The loop

```mermaid
flowchart LR
  A["Dump ideas<br/>(chat or new issue)"] --> B["Inbox issue<br/>(enhancement + app/*)"]
  B --> C{"Fuzzy or scoped?"}
  C -->|"fuzzy"| D["openspec-explore<br/>(widen)"]
  C -->|"scoped issue"| E["grill-with-docs<br/>(narrow, glossary/ADRs)"]
  D --> E
  E --> F["OpenSpec proposal + tasks<br/>(openspec/changes/&lt;slug&gt;)"]
  F --> G{"Human approves<br/>proposal PR"}
  G -->|"merge"| H["Subagent applies<br/>in worktree (TDD, T1/T2)"]
  G -->|"changes"| F
  H --> I["Implementation PR<br/>with evidence"]
  I --> J{"Human review"}
  J -->|"merge"| K["Archive change<br/>(openspec-archive)"]
  J -->|"changes"| H
  H -.->|"ambiguous / rate-limited /<br/>repeated failure"| L["Park: handoff doc<br/>+ BLOCKED questions"]
  L -.-> J
```

## Board and labels stay in sync

Project board Status mirrors the lifecycle; labels carry category only
(`bug` / `enhancement` + `app/*`). State lives on the board, never in label
vocabulary — if the two ever disagree, the PR list and issue timeline are truth.

```mermaid
stateDiagram-v2
  [*] --> Backlog: new issue
  Backlog --> Ready: grilled, spec-ready
  Ready --> InProgress: proposal merged,<br/>apply starts
  InProgress --> InReview: implementation PR open
  InReview --> Done: human merged<br/>+ change archived
  InReview --> InProgress: changes requested
  Done --> [*]
```

## Step by step

1. **Dump.** Type ideas verbatim (chat or a new issue — templates in
   `.github/ISSUE_TEMPLATE/` make them agent-ready) — fragments are fine.
   Agents file issues, de-duplicate, and apply labels. The repo is public:
   never paste secrets, tokens, or personal financial data.
2. **Frame or grill.** Fuzzy idea → `openspec-explore` (widen, no writes).
   Scoped issue → `grill-with-docs` (narrow; builds `GLOSSARY.md` / `docs/adr/`
   as decisions land). Never run both in one session.
3. **Spec.** Agent drafts `openspec/changes/<slug>/proposal.md` + `tasks.md`,
   pushes, and opens a **proposal PR**. You merge it — that is the approval gate.
4. **Apply.** A subagent implements in an isolated worktree/branch, sequentially,
   TDD-first, T1 always and T2 before PR. On ambiguity or repeated failures it
   parks with a handoff instead of guessing.
5. **Review.** You read the evidence digest (PR template in
   `.github/pull_request_template.md` requires build/test output, risk notes,
   and agent disclosures), answer BLOCKED questions if any, merge (or request
   changes), and the change is archived. Agents never merge.

## Board contract

| Status      | Meaning                                          | Who acts          |
| ----------- | ------------------------------------------------ | ----------------- |
| Backlog     | Captured/refining; not ready for autonomous work | Human + agent     |
| Ready       | Approved, agent-ready; safe to pick up           | Agent may pick up |
| In Progress | Actively being implemented (WIP = 1)             | Agent or human    |
| In Review   | PR opened and awaiting human review              | Human reviews     |
| Done        | Merged/accepted                                  | —                 |

Fields: **Priority** (High/Normal/Low by value, risk, dependency), **Size**
(XS–XL; L/XL must be split before Ready), **Phase** (roadmap ordering).
The **App** field derives from `app/*` labels.

**Agent-ready = Ready requires:** problem and user value clear; scope and
non-goals explicit; testable acceptance criteria; privacy/security and
data-migration impact noted; test/verification plan included; Size XS/S/M
(or split); no unresolved open questions; no secrets/PII.

## Definition of Done

- [ ] Acceptance criteria met
- [ ] Relevant checks pass (format/lint/typecheck/tests/build as applicable)
- [ ] UI changes smoke-tested (mobile/desktop, dark mode) with screenshots
- [ ] No sensitive data leaks (UI, logs, telemetry, exports)
- [ ] Docs/spec/issue updated
- [ ] PR merged and issue closed

## Guardrails

- Human approval for spec, scope changes, merge, and destructive actions. **No auto-merge.**
- Small slices: one issue/PR at a time; split L/XL before starting.
- Schema changes require migration, tests, and rollback notes.
- Manual-review areas: tax calculations, encryption/sync/backup, auth, data
  deletion, financial report correctness.
- Do not mark done with failing checks.

## Scheduled runs (optional)

For an always-on machine, prefer scheduled short runs over continuous changes:
pick the top Ready item, sync, fresh worktree, implement only that issue, run
checks, open/update the PR, move the board item, stop. Use a dedicated
workspace/user and least-privilege tokens; keep secrets out of the repo and logs.

## WIP discipline

One active change, at most two proposals in flight. Review latency — not agent
speed — is the system bottleneck; when PRs pile up, start less, finish more.

## Providers and environments

Any OpenCode-authenticated provider may be used; agents route only to verified
providers and park on rate limits. Work happens in git worktrees on whatever
machine a contributor chooses; branches/PRs are the only sync mechanism — never
a shared working tree.
