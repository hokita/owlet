# owlet: `dev` Event Kind and a Generic Hobby Icon — Design

## Why

Events already carry an optional kind (`party | work | family | outing | hobby`, see
`2026-12-04-event-kinds-design.md`). Development work (開発) has no kind of its own, so it ends up
unmarked or squeezed into `work`/`hobby`. The owner wants a `dev` kind, and wants `hobby` (趣味)
shown with a generic hobby icon instead of the current fish, which reads as fishing only.

## Goals

- New kind `dev` (開発) accepted everywhere a kind is accepted: REST `POST`/`PATCH`, MCP `add_note` /
  `update_note`, stored, listed and shown.
- `hobby` (趣味) stays supported everywhere it is today, with a new emoji.
- The MCP `kind` description tells the model when to use `dev` and names the Japanese term for
  `dev` (開発) and `hobby` (趣味), the way `party` already names 飲み会.

| kind    | label (accessible name) | emoji       | MCP guidance line                                                                  |
| ------- | ----------------------- | ----------- | ---------------------------------------------------------------------------------- |
| `hobby` | Hobby                   | 🎨 (was 🐟) | `hobby: personal hobbies (趣味)`                                                   |
| `dev`   | Dev                     | 💻          | `dev: development (開発): coding, building or shipping software, work or personal` |

`dev` is appended after `hobby`, so the existing order and positions of the five chips don't move.

## Non-goals

- No migration, backfill or automatic mapping of existing notes to `dev`. Stored notes keep their kind
  (a stored `hobby` stays `hobby` and just renders with the new emoji). Only notes the caller creates or
  edits with `kind: 'dev'` get it.
- No filters, counts, sorting, grouping or colours per kind: none exist today and none are added.
- No shared kind module between frontend and backend (the two `NOTE_KINDS` lists stay duplicated, as
  today).

## Anti-goals

Changing the label language of the existing chips; moving the existing chips; any note silently changing
kind.

## How it works today (origin/main @ 92b44ff)

The kind list is duplicated: `backend/src/services/reviews.ts:8` and `frontend/src/notes.ts:4`. Backend
validation (`noteInput.ts:21-23`, `reviews.ts:32-33`) and the MCP zod enums (`mcp/server.ts:94,126-133`)
derive from the backend list; the Composer chip row (`Composer.tsx:163-178`) and row emoji
(`NoteRow.tsx:21,88-92`) derive from `KINDS` in `frontend/src/notes.ts:7-13`. Hand-written copies:
MCP error text and guidance (`server.ts:21-32`), test mocks and expectations, the e2e MCP fixture type
(`e2e/fixtures/mcp.ts:45`). `firestore.rules` denies all client access, so it has no kind rule.
UI labels are English (the Japanese terms appear only in MCP guidance).

`hobby` is present in every one of these places. It is missing only the Japanese term 趣味 in the MCP
guidance and from the README, which documents no kinds at all (and no `update_note`).

## Approaches considered

- **A. Append `dev` to both existing lists and update the hand-written copies (chosen).** Smallest change,
  follows the 2026-12-04 pattern; every derived place (validation, enums, chips, rows) picks it up.
- **B. Move the kind list into one shared module used by frontend and backend.** Removes the duplication
  but is a build/layout refactor unrelated to the request.

## Design

- Add `'dev'` to `NOTE_KINDS` in backend and frontend; `KINDS.dev = { label: 'Dev', emoji: '💻' }`;
  `KINDS.hobby.emoji = '🎨'`.
- MCP: guidance lines above; error text becomes
  `Invalid kind: must be party, work, family, outing, hobby or dev, and only on an event`.
- README MCP table: `add_note` gains `kind`, and an `update_note` row is added listing the six kinds
  (orchestrator call: the README has no place that lists kinds otherwise).
- Tests updated red/green at each layer; e2e covers picking Dev in the app and setting `dev` over MCP.

## Open questions

1. Label: plan uses English `Dev` to match the other chips (`Hobby`, `Work` …). The request said 開発;
   switching to Japanese only for `dev` (or for all six) is a one-line change per kind but changes
   existing accessible names and e2e selectors.
2. Hobby emoji: plan uses 🎨 (palette). Alternatives: 🧩 (puzzle), ⭐ (star).
3. `dev` vs `work`: plan's guidance says dev covers development whether for work or personal; work
   stays for other work events. Confirm, or limit `dev` to personal/side projects.
