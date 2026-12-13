# `dev` and `personal` Event Kinds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the event kind `hobby` with `personal` (🎨), add `dev` (💻), and keep the 7 stored `hobby` notes working through read-time mapping, with no data change performed.

**Architecture:** The two duplicated `NOTE_KINDS` lists (backend, frontend) become `party, work, family, outing, personal, dev`; validation, MCP enums, chips and row emoji derive from them. The backend's `storedKind` reads a stored `hobby` as `personal` through a `KIND_RENAMES` map. MCP text and tests are updated by hand.

**Tech Stack:** TypeScript; Express + zod 4 + MCP server SDK 2.4 (backend, vitest, Firestore emulator); React 18 + Tailwind 4 (frontend, vitest + Testing Library); Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-13-dev-event-kind-design.md`

## Global Constraints

- Selectable kinds, in order: `party, work, family, outing, personal, dev`. `hobby` is not selectable anywhere.
- `KINDS.personal = { label: 'Personal', emoji: '🎨' }`, `KINDS.dev = { label: 'Dev', emoji: '💻' }`. No 🐟 anywhere.
- Backend `KIND_RENAMES = { hobby: 'personal' }`, used only when reading stored data.
- MCP guidance lines, verbatim:
  - `work: other job events such as meetings and business trips`
  - `personal: personal events and hobbies (個人・趣味)`
  - `dev: development (開発): coding, building or shipping software, at work or personally`
- MCP kind error, verbatim: `Invalid kind: must be party, work, family, outing, personal or dev, and only on an event ('hobby' is now 'personal')`
- No migration script, no backfill, no code mapping anything to `dev`. No production data is changed by this work.
- No code comments; no lint/type suppressions; no unrelated refactors. One PR (deploy order doesn't matter; see spec).

## Review Focus

1. Text-only edit of a stored `hobby` event must not delete its kind; it is stored as `personal` (Task 1 unit + emulator tests).
2. `hobby` sent on a write (REST or MCP) is rejected, and the MCP error names `personal` (Tasks 1–2).
3. A client that sees a kind it doesn't know (old backend's `hobby` in the new frontend) shows the text without emoji and doesn't send a kind on a text-only edit (Task 3).
4. `hobby` stored on a learn/next is still dropped on read (existing behaviour; Task 1).
5. Six chips fit one row at 390px (Task 3 visual check against the to-be image).

## Kind occurrence map (origin/main @ 92b44ff)

| Place                                  | file:line                                                                                                                                                         | Change                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Backend kind list/type                 | `backend/src/services/reviews.ts:8-9`                                                                                                                             | hobby → personal, + dev       |
| Stored-kind read                       | `backend/src/services/reviews.ts:32-33`                                                                                                                           | map hobby → personal          |
| Update/move write path                 | `backend/src/services/reviews.ts:92-120`                                                                                                                          | none (writes the mapped kind) |
| Validation (REST + MCP)                | `backend/src/services/noteInput.ts:21-23,50,88`                                                                                                                   | derived                       |
| REST routes                            | `backend/src/routes/reviews.ts:48,78-79`                                                                                                                          | derived                       |
| MCP error + guidance                   | `backend/src/mcp/server.ts:21-32`                                                                                                                                 | text                          |
| MCP `add_note` / `update_note` enums   | `backend/src/mcp/server.ts:94,126-133`                                                                                                                            | derived + custom enum error   |
| Frontend kind list, labels, emoji      | `frontend/src/notes.ts:4-13`                                                                                                                                      | hobby → personal 🎨, + dev 💻 |
| Composer chips / row emoji / API types | `Composer.tsx:163-178`, `NoteRow.tsx:21,88-92`, `api.ts:29-39`                                                                                                    | derived                       |
| Backend tests                          | `app.test.ts:8`, `routes/reviews.test.ts:8`, `mcp/server.test.ts:9,141-264`, `noteInput.test.ts:157-211`, `reviews.test.ts:242+`, `reviews.emulator.test.ts:149+` | update                        |
| Frontend tests                         | `notes.test.ts:73-83`, `Composer.test.tsx:436-452`, `NoteRow.test.tsx:170-196`, `MonthPage.test.tsx:1089+`                                                        | update                        |
| e2e                                    | `e2e/fixtures/mcp.ts:45`, `e2e/tests/kinds.spec.ts:24-34`                                                                                                         | Hobby → Personal, + Dev       |
| README MCP table                       | `README.md:116-121`                                                                                                                                               | done in this docs commit      |
| Firestore rules; filters/sort/colours  | `firestore.rules` (deny-all); none exist                                                                                                                          | n/a                           |

## UI: as-is vs to-be (390px, real components, mock data)

![Month screen](images/month-as-is-vs-to-be.png)

![Edit sheet](images/edit-hobby-as-is-vs-to-be.png)

The to-be "Guitar lesson" row is a stored `hobby` note read as `personal`; the 💻 row is a note created with `kind: 'dev'`. Labels are accessible names (chips show emoji only).

---

### Task 1: Backend kinds and stored-hobby mapping

**Files:**

- Modify: `backend/src/services/reviews.ts:8,32-33`
- Modify (mocks of `NOTE_KINDS`): `backend/src/app.test.ts:8`, `backend/src/routes/reviews.test.ts:8`, `backend/src/mcp/server.test.ts:9`
- Test: `backend/src/services/noteInput.test.ts`, `backend/src/services/reviews.test.ts`, `backend/src/routes/reviews.test.ts`, `backend/src/services/reviews.emulator.test.ts`

**Interfaces:**

- Produces: `NOTE_KINDS = ['party', 'work', 'family', 'outing', 'personal', 'dev'] as const`; `NoteKind` from it; `storedKind(data)` returns `'personal'` for a stored event `kind: 'hobby'`.

- [ ] **Step 1: Write the failing tests**

`noteInput.test.ts`: `it.each(['personal', 'dev'])('accepts %s on an event')` → `{ ok: true, type: 'event', text: 'x', kind }`. Add to the rejection table: `{ type: 'event', text: 'x', kind: 'hobby' }`, `{ type: 'event', text: 'x', kind: 'Dev' }`, `{ type: 'learn', text: 'x', kind: 'dev' }`. `parseNoteUpdate`: accept `{ kind: 'personal' }`, `{ kind: 'dev' }`; reject `{ kind: 'hobby' }`.

`reviews.test.ts` `kinds`:

- `it('listNotes reads a stored hobby event as personal')` — docs `{ type: 'event', kind: 'hobby' }`, `{ type: 'event', kind: 'dev' }`, `{ type: 'learn', kind: 'hobby' }` → kinds `'personal'`, `'dev'`, and no `kind` key.
- `describe('on a stored hobby event')` with `stubStored({ type: 'event', text: 'Guitar', source: 'app', createdAt: now, kind: 'hobby' })`:
  - `it('writes personal on a text edit')` → `tx.update(ref, { text: 'Bass', kind: 'personal' })`, result note `kind: 'personal'`.
  - `it('writes personal on a move')` → moved doc has `kind: 'personal'`.
  - `it('clears it with null')` → `tx.update(ref, { kind: deleteSentinel })`.
  - `it('sets dev')` → `tx.update(ref, { kind: 'dev' })`.

`routes/reviews.test.ts`: `it('passes a dev kind through')` (POST `kind: 'dev'` → `addNote` with `kind: 'dev'`); add `{ type: 'event', text: 'x', kind: 'hobby' }` to the 400 `Invalid kind` table.

`reviews.emulator.test.ts` `kinds`: `it('keeps a stored hobby as personal through a text edit')` — write a raw doc `{ type: 'event', text: 'Guitar', source: 'app', createdAt, kind: 'hobby' }` with the Admin SDK, `listNotes` → `kind: 'personal'`, `updateNote(..., { text: 'Bass' })` → stored `kind` is `'personal'`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/services src/routes`
Expected: FAIL (personal/dev rejected; stored hobby read without kind; text edit writes `deleteSentinel`).

- [ ] **Step 3: In `backend/src/services/reviews.ts` set `NOTE_KINDS` to the six kinds; add `const KIND_RENAMES: Readonly<Record<string, NoteKind>> = { hobby: 'personal' }`; `storedKind` returns the stored kind if `isNoteKind`, else `KIND_RENAMES[kind]` when `kind` is an own key, only for `type === 'event'`. Update the three test mocks of `NOTE_KINDS`.**

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npm test && npm run lint && npx tsc --noEmit && npm run test:emulator`
Expected: PASS (MCP text tests fail until Task 2 only if they assert the old guidance; update them there).

- [ ] **Step 5: Commit** — `git commit -m "Replace the hobby kind with personal, add dev, read stored hobby as personal"`

### Task 2: MCP enums, descriptions and the hobby error

**Files:**

- Modify: `backend/src/mcp/server.ts:21-32,94,126-128`
- Test: `backend/src/mcp/server.test.ts:140-264`

**Interfaces:**

- Consumes: `NOTE_KINDS` from Task 1.

- [ ] **Step 1: Write the failing tests**

In `kinds`: `KIND_GUIDANCE` lines become party, the new `work` line, family, outing, `personal`, `dev` (verbatim from Global Constraints); `KIND_ERROR` = the verbatim error. Schema tests: `allowedValues` `['party', 'work', 'family', 'outing', 'personal', 'dev']` (`update_note`: plus `null`), and neither contains `'hobby'`. New:

- `it('add_note saves a dev kind')` → `addNote` called with `kind: 'dev', source: 'api'`.
- `it.each(['add_note', 'update_note'])('%s rejects hobby and names personal')` → `isError`, `textOf(result)` contains `"'hobby' is now 'personal'"`, no service call.
- `update_note reports a kind on a stored non-event` sends `kind: 'dev'`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/mcp`
Expected: FAIL on guidance, error text and the hobby error.

- [ ] **Step 3: Update `ERRORS['Invalid kind']` and `KIND_GUIDANCE`; build both kind schemas with `z.enum(NOTE_KINDS, { error: ERRORS['Invalid kind'] })` so the SDK's validation error carries the text**

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npm test && npm run lint && npm run format:check`
Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "Describe personal and dev to MCP agents and reject hobby by name"`

### Task 3: Frontend Personal 🎨 and Dev 💻

**Files:**

- Modify: `frontend/src/notes.ts:4,12`
- Test: `frontend/src/notes.test.ts`, `frontend/src/components/Composer.test.tsx`, `frontend/src/components/NoteRow.test.tsx`, `frontend/src/pages/MonthPage.test.tsx`

**Interfaces:**

- Produces: `NOTE_KINDS` = six kinds; `KINDS.personal`, `KINDS.dev` as in Global Constraints; no `hobby` key.

- [ ] **Step 1: Write the failing tests**

- `notes.test.ts`: `labels the six kinds in order` with `personal: { label: 'Personal', emoji: '🎨' }`, `dev: { label: 'Dev', emoji: '💻' }`.
- `Composer.test.tsx`: `pressedKinds` and `shows the six kinds while event is selected` → labels `[..., 'Outing', 'Personal', 'Dev']`, emoji `['🍻', '💼', '👨‍👩‍👧', '🎡', '🎨', '💻']`; `it('sends the dev kind')` → `onAdd({ type: 'event', text: 'Ship', kind: 'dev' })`; `it('loads a kind it does not know with no chip pressed')` → editing `{ ...run, kind: 'hobby' as NoteKind }`: `pressedKinds()` is `[]`, Save calls `onSave` with `kind: 'hobby'` unchanged.
- `NoteRow.test.tsx`: `it.each([['personal', 'Personal', '🎨'], ['dev', 'Dev', '💻']])` emoji + img name; `it('shows only the text for a kind it does not know')` with `kind: 'hobby' as NoteKind` → text content `'Trip'`.
- `MonthPage.test.tsx` `kinds`: `it('changes the kind to dev')` → `updateNote(november, 'n1', { kind: 'dev' })`; `it('sends no kind when editing the text of a note with an unknown kind')` → note with `kind: 'hobby'`, edit text → `updateNote(november, 'n1', { text: 'Bass' })`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/notes.test.ts src/components src/pages`
Expected: FAIL (no Personal/Dev chips; 🐟 still shown).

- [ ] **Step 3: In `frontend/src/notes.ts` set `NOTE_KINDS` to the six kinds and replace the `hobby` entry with `personal` and `dev`**

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run format:check`
Expected: PASS.

- [ ] **Step 5: Visual check at 390px** — six chips on one row, matching the to-be images.

- [ ] **Step 6: Commit** — `git commit -m "Show Personal and Dev kinds in the app"`

### Task 4: End-to-end

**Files:**

- Modify: `e2e/fixtures/mcp.ts:45` (`'hobby'` → `'personal' | 'dev'`)
- Test: `e2e/tests/kinds.spec.ts`

- [ ] **Step 1: Update the tests** — app test: `Hobby` → `Personal` (lines 24-34), then pick `Dev`, save, reload, expect `img` `Dev`. MCP test: add with `kind: 'dev'` → row shows `img` `Dev`; `add_note` with `kind: 'hobby'` → `"isError":true`.

- [ ] **Step 2: Run** — `cd e2e && npm test -- kinds.spec.ts` → both PASS.

- [ ] **Step 3: Commit** — `git commit -m "Cover personal and dev kinds end to end"`

## Production data changes

None are performed by this plan. With read-time mapping, a stored `hobby` note is written as `personal` only when someone edits that note (7 notes at most). The optional one-off migration (spec option (a)) is not part of this plan and would run only after the owner's explicit OK.

## Excluded

Migration/backfill; mapping anything to `dev`; filters, counts, sorting, grouping or colours per kind; a shared kind module; edits to the 2026-12-04 docs.

## Open questions

1. Approve read-time mapping (b) alone, or also plan the one-off migration (a) to run after deploy with your OK?
2. Under (b), is writing `personal` over a stored `hobby` when that note is edited OK, or must stored `hobby` stay untouched until a migration?
