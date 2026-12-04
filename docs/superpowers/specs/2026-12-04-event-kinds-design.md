# owlet: Event Kinds — Design

## Why

A month's Events list mixes very different things: a drinking party, a work event, a family day,
an outing, a hobby. When looking back over a month, the owner wants to spot those at a glance without reading
every line. A small, fixed set of kinds shown as an emoji in front of the event does that. The owner
approved the design below on 2026-12-04; this document records it, plus the calls the orchestrator made,
each marked **(orchestrator call)**.

## Goals

- An event can have an optional kind from a fixed list:

  | kind     | label  | emoji    | meaning                                            |
  | -------- | ------ | -------- | -------------------------------------------------- |
  | `party`  | Party  | 🍻       | drinking parties (飲み会)                          |
  | `work`   | Work   | 💼       | work events, including business trips              |
  | `family` | Family | 👨‍👩‍👧 | events centred on a family member                  |
  | `outing` | Outing | 🎡       | places you go: trips, exhibitions, day outings     |
  | `hobby`  | Hobby  | 🐟       | personal hobbies                                   |

  The list was revised on 2026-12-04 after the owner looked at their data: there is no `trip` kind;
  trips count as `outing` (business trips as `work`).

- The kind is picked in the Composer when adding, changed or cleared in the edit sheet, and shown as an
  emoji before the event's text in the list.
- Agents (MCP) can set, change and clear the kind on create and edit, the same way they set the type,
  and see it when listing.

## Non-goals

Counts or stats per kind, a cross-month list or filter by kind, custom or user-defined kinds, kinds on
learn or next notes, a migration of existing notes.

## Anti-goals

Changing how learn and next look or behave; a kind silently surviving on a note that is no longer an
event; breaking the existing type memory, swipe-to-delete, Undo, refresh or edit flows.

## How it works today

Notes live at `reviews/{YYYY-MM}/notes/{id}` as `{ type, text, source, createdAt }`, `type` one of
`event | learn | next`. REST (`POST`/`PATCH` under Firebase sign-in) and MCP (`add_note`,
`update_note`, `list_notes` under the API token) both validate through `backend/src/services/noteInput.ts`;
`updateNote` runs in a Firestore transaction and handles moves between months. The Composer
(`frontend/src/components/Composer.tsx`) shows one row of type chips and remembers the last type in
`localStorage`; tapping a row turns the Composer into the edit sheet (type chips, month, text, Save /
Cancel). `NoteRow` renders the text as a full-width `Edit "<text>"` button.

## Approaches considered

- **A. A second chip row for kinds, shown only while `event` is selected (chosen).** Learn and next look
  exactly as today; the kind is one optional tap after picking `event`, and the same row appears in the
  edit sheet.
- **B. Kinds inside the type chip row** (`event`, `🍻`, `💼`, … `learn`, `next`). One row, but it mixes
  two concepts, crowds the row on a phone and makes "event without a kind" unclear.
- **C. Set the kind only after adding, from the edit sheet.** No Composer change, but every kind costs an
  extra tap-and-save, which defeats the "quick to log" goal.

## Design (as approved)

- **Data.** Notes get an optional `kind` field, one of `party | work | family | outing | hobby`. Absent when unset;
  never stored as `null`. Only events carry it.
- **Composer.** When the `event` type chip is selected, a row of kind chips appears above the type chips:
  each chip shows the emoji, has the label as its accessible name, and uses `aria-pressed`. Tap selects,
  tapping the selected chip clears it. Learn/next show no kind row.
- **Rows.** An event row with a kind shows the emoji before the text, e.g. `🍻 Team dinner`, for
  multi-line notes too (emoji on the first line). The emoji carries the label as its accessible name.
  The row's `Edit "<text>"` / `Delete "<text>"` button names stay text-only.
- **Edit sheet.** Shows the same kind row while the edit type is `event`, preloaded with the note's kind;
  it can change or clear it.
- **MCP.** `add_note` takes an optional `kind`; `update_note` takes `kind` (a kind, or `null` to clear);
  the schemas list the five kinds and say they apply to events only, and the `kind` field description
  gives the one-line meaning of each kind from the table above, so agents pick consistently. `list_notes`, `add_note` and
  `update_note` return `kind` when set.

## Orchestrator calls

1. **The kind resets to none after each successful send** (orchestrator call). Kinds are per-event,
   unlike the type, which is often the same for a run of notes. The type memory in `localStorage` stays
   as is; the kind is never stored there. A failed send keeps the selection so the retry is identical.
2. **Only events have a kind** (orchestrator call). The backend enforces it: `kind` is accepted only when
   the note's resulting type is `event`; an invalid kind value, or a kind on a learn/next note, is
   rejected with `400 { error: 'Invalid kind' }` (MCP: a tool error). Changing a note's type to learn or
   next clears its kind, in the same transaction.
3. **No migration** (orchestrator call). Existing notes have no kind; the field is optional and simply
   absent. A stored value that is not a known kind, or a kind on a non-event, is not returned.
4. **Clearing is explicit `null` on update** (orchestrator call, implied by "change or clear"). On create
   `kind` is either a kind or absent; on update `kind: null` removes the field, an absent `kind` leaves it
   alone. A move to another month keeps the kind.
5. **A kind picked and then abandoned is not sent** (orchestrator call). If the user picks a kind, then
   switches the type chip to learn/next and sends, no kind is sent.

## Testing (red/green TDD)

- Backend unit: `parseNoteInput` / `parseNoteUpdate` kind rules; `updateNote` keeps, sets, clears, and
  clears-on-type-change, and rejects a kind on a stored non-event; REST `POST`/`PATCH` 400s; MCP schemas,
  add/update/list with kind and the tool errors.
- Backend emulator: kind stored and listed; type change to learn removes the field; a move keeps it.
- Frontend unit: kind chips in the Composer (show/hide, toggle, reset after send, not sent for
  learn/next), edit sheet, `NoteRow` emoji, `MonthPage` save diff and optimistic update.
- E2E: pick a kind in the app and see it after reload; change and clear it in the edit sheet; an agent
  sets a kind over MCP and the app shows it.
