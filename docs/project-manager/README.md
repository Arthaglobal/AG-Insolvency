# Project Manager reviews

The Project Manager (`.claude/agents/project-manager.md`) compares the vision, the decision log and the plan with the code, and writes:

- `pending-issues.md`: the living register of pending items (owner, developer, risks).
- `reports/YYYY-MM-DD.md`: each review.

A copy of both goes to `OneDrive/Documents/AG Insolvency/Project Manager/`.

To run a review, open Claude Code in this folder and ask for "pending issues" or "project status".
The day-to-day plan stays in `docs/project/plan.json` (the /project page in the app).
