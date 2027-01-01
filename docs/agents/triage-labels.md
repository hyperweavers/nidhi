# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker (GitHub Issues).

| Label in mattpocock/skills | Label in our tracker | Meaning                                            |
| -------------------------- | -------------------- | -------------------------------------------------- |
| `needs-triage`             | `idea`               | Raw inbox idea; maintainer/agent needs to evaluate |
| `needs-info`               | `needs-grill`        | Waiting on a grill session with the developer      |
| `ready-for-human`          | `spec-ready`         | Grill done; brief/proposal needs human approval    |
| `ready-for-agent`          | `queued`             | Approved; background agent may pick it up (apply)  |
| `wontfix`                  | `killed`             | Will not be actioned                               |

Extra local labels, not part of the canonical five:

- `deferred` — parked by maintainer override; reversible, unlike `killed`.
- `app/pangu`, `app/vatti`, `app/palan`, `app/expense-tracker`, `app/shared` — which app/context an issue belongs to (category-like).
- Categories `bug` / `enhancement` use the default GitHub labels.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table. Edit the "Label in our tracker" column to match whatever vocabulary you actually use.
