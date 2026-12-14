# owlet: `dev` and `personal` Event Kinds — Design

## Why

Events carry an optional kind (`party | work | family | outing | hobby`, see
`2026-12-04-event-kinds-design.md`). Development work (開発) has no kind, and `hobby` (🐟) is too
narrow and reads as fishing. The owner wants:

- `dev` (開発) for development, including development at the day job;
- `personal` (個人・趣味) replacing `hobby`, covering personal events in general, with a generic icon.

## Goals

| kind       | label (accessible name) | emoji | MCP guidance line                                                                                          |
| ---------- | ----------------------- | ----- | ---------------------------------------------------------------------------------------------------------- |
| `personal` | Personal                | 🎨    | `personal: personal events and hobbies (個人・趣味)`                                                       |
| `dev`      | Dev                     | 💻    | `dev: development (開発): coding, building or shipping software, at work or personally`                    |
| `work`     | Work                    | 💼    | `work: other job events such as meetings and business trips` (was "work events, including business trips") |

- Selectable kinds become `party, work, family, outing, personal, dev`. `personal` takes `hobby`'s
  position; `dev` is appended.
- `hobby` is no longer selectable: no chip, not in the MCP enums, rejected on REST and MCP writes.
- Stored `hobby` values keep working (see "Stored hobby values").

## Non-goals

Filters, counts, sorting, grouping or colours per kind (none exist); a shared kind module between
frontend and backend; editing the 2026-12-04 docs; any automatic mapping of existing notes to `dev`.

## Anti-goals

A stored hobby note losing its kind; an old client crashing on a new kind or a new client crashing on
`hobby`; a silent bulk data change.

## How it works today (origin/main @ 92b44ff)

The kind list is duplicated: `backend/src/services/reviews.ts:8` and `frontend/src/notes.ts:4`.
Validation (`noteInput.ts:21-23`), the stored-kind filter (`reviews.ts:32-33`), the MCP zod enums
(`mcp/server.ts:94,126-133`), the Composer chips (`Composer.tsx:163-178`) and row emoji
(`NoteRow.tsx:21,88-92`) derive from those lists. MCP error and guidance text (`server.ts:21-32`),
tests, the e2e fixture (`e2e/fixtures/mcp.ts:45`) and `e2e/tests/kinds.spec.ts` are hand-written
copies. `firestore.rules` denies all client access. UI labels are English accessible names; chips
show emoji only.

Important: `storedKind` drops a stored kind that is not in `NOTE_KINDS`, and `updateNote`
(`reviews.ts:100-106`) then writes `FieldValue.delete()` for it on **any** edit, text-only included. Once
`hobby` leaves `NOTE_KINDS`, every edit of a stored hobby note would wipe its kind unless stored `hobby`
is still understood.

## Existing data

Production, read-only count on 2026-12-13 (per-month count aggregation, nothing read but counts):
**7 notes with `kind: 'hobby'`, all events**, across 2 months (27 notes in total).

## Approaches for stored `hobby`

- **(b) Read-time mapping (chosen).** The backend reads a stored `hobby` on an event as `personal`
  (`KIND_RENAMES = { hobby: 'personal' }` used by `storedKind`). No data change is performed. Lists, the
  app and MCP only ever see `personal`. When the owner or an agent edits such a note (any field, or a
  move), the normal write path stores `personal`; untouched notes keep `hobby` in Firestore.
  No window where a kind can be lost, nothing to run, no rollback needed.
- **(a) One-off migration `hobby → personal`.** A script: dry-run by default printing only the count,
  `--apply` updates in one batch (≤500 writes), idempotent (re-run finds 0), saves the touched doc paths
  to a local untracked file for `--rollback`. Run once by the orchestrator after the owner's explicit OK,
  never on deploy. On its own it leaves a window between deploy and the run where an edit wipes the kind
  (see above), so it needs (b) in place anyway; it would be a later cleanup, not a replacement.

## Deploy window (frontend: Firebase Hosting, backend: Cloud Run; separate workflows, either may land first)

| Combination                | Read                                                                                             | Write                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| new backend + old frontend | stored hobby comes back as `personal`; old frontend has no `personal` → shows text without emoji | old 🐟 chip sends `hobby` → 400 `Invalid kind`; the Composer keeps text and kind for retry. Edits without a kind change keep the kind (written as `personal`) |
| old backend + new frontend | stored hobby comes back as `hobby`; new frontend has no `hobby` → text without emoji             | Personal/Dev chips → 400 `Invalid kind`; the edit reverts. Text-only edits send no `kind`, so old backend keeps `hobby`                                       |

Neither combination crashes or loses a kind, so one PR is fine and no deploy ordering is required.

## MCP clients still sending `hobby`

Reject (chosen) with an error that names the replacement:
`Invalid kind: must be party, work, family, outing, personal or dev, and only on an event ('hobby' is now 'personal')`.
The enum the client reads no longer contains `hobby`, so a well-behaved client won't send it; an explicit
error teaches a stale client instead of silently writing something it didn't ask for. Accept-and-map
was rejected: it keeps `hobby` as a hidden valid input forever.

## `update_note` on a stored hobby note

- Text, type-to-event or move: the kind is read as `personal` and written as `personal`.
- `kind: null`: cleared. Type to learn/next: cleared (unchanged behaviour).
- `kind: 'dev'` etc.: set as asked.
- `kind: 'hobby'`: rejected as above.

## Production data changes (none performed by this work)

- Option (b): no change is run. The app/MCP write `personal` on a stored hobby note only when that
  note is edited (up to 7 notes over time).
- Option (a), if later approved: one script run updating 7 notes `hobby → personal`.

## Open questions

1. Approve (b), or run the (a) migration as well (after deploy, with explicit OK)?
2. Under (b), is rewriting `hobby → personal` when a note is edited OK, or must stored `hobby` stay
   untouched until a migration?
