# Project Manager

The plan for building AG Insolvency lives in `plan.json` (milestones, items, risks, change log).
The app shows it at **/project** (top bar: Project) to the practice's administrators.

## How it runs
- Claude keeps `plan.json`: adds items, moves them between statuses, adds a change-log line after each
  piece of work, and raises an item's `rev` whenever it changes it. On start, and each time the page
  opens, the API copies in every item whose `rev` is newer than the copy in the database.
- Venkat uses the page: "Ask for a change" adds a NEW request; he can change an item's status or
  priority and write notes (instructions for Claude) on any item.
- At the start of each working session Claude reads the page's data (GET /api/project): new requests,
  notes and status changes, plans the NEW items into milestones, and reports what waits for Venkat.

## Statuses
NEW (Venkat's request, not yet planned) · BACKLOG (to do) · IN_PROGRESS · WAITING_VENKAT (a decision,
legal review or input from him) · DONE · DROPPED.

Priorities: P1 now, P2 next, P3 later. Owners: Claude, Venkat, or both.
