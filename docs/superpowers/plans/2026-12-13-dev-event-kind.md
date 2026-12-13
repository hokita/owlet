# `dev` Event Kind and Generic Hobby Icon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the event kind `dev` (開発, 💻) everywhere a kind is accepted or shown, and change the `hobby` (趣味) emoji from 🐟 to 🎨, without touching stored data.

**Architecture:** Append `'dev'` to the two existing `NOTE_KINDS` lists (backend, frontend); validation, MCP zod enums, Composer chips and row emoji all derive from them. Update the hand-written copies (MCP guidance/error text, tests, e2e fixture, README).

**Tech Stack:** TypeScript, Express + zod + MCP server SDK (backend, vitest), React 18 + Tailwind 4 (frontend, vitest + Testing Library), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-12-13-dev-event-kind-design.md`

## Global Constraints

- Kind order: `party, work, family, outing, hobby, dev` (append only; existing positions unchanged).
- `KINDS.dev = { label: 'Dev', emoji: '💻' }`; `KINDS.hobby = { label: 'Hobby', emoji: '🎨' }`.
- MCP guidance lines, verbatim: `hobby: personal hobbies (趣味)` and `dev: development (開発): coding, building or shipping software, work or personal`.
- MCP error, verbatim: `Invalid kind: must be party, work, family, outing, hobby or dev, and only on an event`.
- No migration, backfill, or code that maps existing notes to `dev`. Stored kinds are read as-is.
- No code comments; no lint/type suppressions; no unrelated refactors.

## Review Focus

1. A stored `hobby` note keeps `kind: 'hobby'` and now renders 🎨 — nothing turns into `dev` (Task 1 listNotes test, Task 3 NoteRow test).
2. `kind: 'Dev'` (wrong case) or `dev` on a learn/next is rejected with `Invalid kind` (Task 1).
3. Six kind chips fit one row at 390px without wrapping (Task 3 manual check against `images/month-as-is-vs-to-be.png`).
4. `update_note` with `kind: 'dev'` on a stored learn returns the kind error, not a silent drop (existing `kind-needs-event` path; Task 2 test uses `dev`).
5. An unknown stored kind is still dropped on list (existing test `listNotes returns only valid kinds on events` stays green).

## Kind occurrence map (origin/main @ 92b44ff)

| Place                                      | file:line                                                                                               | hobby                                    | dev  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---- |
| Backend kind list/type                     | `backend/src/services/reviews.ts:8-9`                                                                   | yes                                      | add  |
| Stored-kind read filter                    | `backend/src/services/reviews.ts:32-33` (derived)                                                       | yes                                      | auto |
| REST/MCP validation                        | `backend/src/services/noteInput.ts:21-23,50,88` (derived)                                               | yes                                      | auto |
| REST routes                                | `backend/src/routes/reviews.ts:48,78-79` (derived)                                                      | yes                                      | auto |
| MCP error text                             | `backend/src/mcp/server.ts:21-22`                                                                       | yes                                      | add  |
| MCP kind guidance                          | `backend/src/mcp/server.ts:25-32`                                                                       | yes, no 趣味                             | add  |
| MCP `add_note` / `update_note` enum        | `backend/src/mcp/server.ts:94,126-133` (derived)                                                        | yes                                      | auto |
| Frontend kind list/type                    | `frontend/src/notes.ts:4-5`                                                                             | yes                                      | add  |
| Labels + emoji                             | `frontend/src/notes.ts:7-13`                                                                            | yes (🐟)                                 | add  |
| Composer chip row                          | `frontend/src/components/Composer.tsx:163-178` (derived)                                                | yes                                      | auto |
| Row emoji                                  | `frontend/src/components/NoteRow.tsx:21,88-92` (derived)                                                | yes                                      | auto |
| API client types                           | `frontend/src/api.ts:29-31,39` (derived)                                                                | yes                                      | auto |
| Tests: backend mocks                       | `backend/src/app.test.ts:8`, `backend/src/routes/reviews.test.ts:8`, `backend/src/mcp/server.test.ts:9` | yes                                      | add  |
| Tests: MCP guidance/error                  | `backend/src/mcp/server.test.ts:141-149,172-181`                                                        | yes                                      | add  |
| Tests: frontend                            | `frontend/src/notes.test.ts:73-83`, `Composer.test.tsx:437,441-452`, `NoteRow.test.tsx:170-196`         | yes                                      | add  |
| e2e fixture type                           | `e2e/fixtures/mcp.ts:45`                                                                                | yes                                      | add  |
| e2e kinds                                  | `e2e/tests/kinds.spec.ts`                                                                               | yes                                      | add  |
| README MCP table                           | `README.md:116-120`                                                                                     | **missing** (no kinds, no `update_note`) | add  |
| Firestore rules                            | `firestore.rules` (deny-all, no kind rule)                                                              | n/a                                      | n/a  |
| Filters / sort / group / colours / summary | none exist (`MonthPage.tsx:27` groups by type only)                                                     | n/a                                      | n/a  |

## UI: as-is vs to-be (390px, real components with mock data)

![Month screen](images/month-as-is-vs-to-be.png)

![Edit sheet](images/edit-hobby-as-is-vs-to-be.png)

The `dev` row in the to-be image is a note created with `kind: 'dev'`; existing notes are not reclassified.

---

### Task 1: Backend accepts and stores `dev`

**Files:**

- Modify: `backend/src/services/reviews.ts:8`
- Modify (mocks): `backend/src/app.test.ts:8`, `backend/src/routes/reviews.test.ts:8`, `backend/src/mcp/server.test.ts:9`
- Test: `backend/src/services/noteInput.test.ts`, `backend/src/services/reviews.test.ts`, `backend/src/routes/reviews.test.ts`

**Interfaces:**

- Produces: `NOTE_KINDS = ['party', 'work', 'family', 'outing', 'hobby', 'dev'] as const`; `NoteKind` includes `'dev'`.

- [ ] **Step 1: Write the failing tests**

In `noteInput.test.ts` `parseNoteInput kind`: `it.each(['hobby', 'dev'])('accepts %s on an event')` expecting `{ ok: true, type: 'event', text: 'x', kind }`. Add `{ type: 'event', text: 'x', kind: 'Dev' }` and `{ type: 'learn', text: 'x', kind: 'dev' }` to the rejection table. In `parseNoteUpdate kind`: add `[{ kind: 'dev' }, { kind: 'dev' }]` to the accepted table.

In `reviews.test.ts` `kinds`: `it('listNotes keeps stored hobby and dev kinds as they are')` with docs `{ type: 'event', kind: 'hobby' }` and `{ type: 'event', kind: 'dev' }`, expecting `kind` `'hobby'` and `'dev'` respectively.

In `routes/reviews.test.ts`: `it('passes a dev kind through')` — POST `{ type: 'event', text: 'Ship', kind: 'dev' }` → `addNote` called with `{ type: 'event', text: 'Ship', source: 'app', kind: 'dev' }`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/services src/routes`
Expected: FAIL on the `dev` cases (`Invalid kind` / kind dropped); hobby cases pass.

- [ ] **Step 3: Append `'dev'` to `NOTE_KINDS` in `backend/src/services/reviews.ts`, and to the three test mocks of `NOTE_KINDS`**

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npm test && npm run lint && npx tsc --noEmit`
Expected: all pass (MCP guidance tests still pass; they change in Task 2).

- [ ] **Step 5: Run the emulator suite**

Run: `cd backend && npm run test:emulator`
Expected: PASS (add `it('stores and lists a dev kind')` to `reviews.emulator.test.ts` `kinds` in Step 1 if the emulator is available; it mirrors the existing `family` case).

- [ ] **Step 6: Commit** — `git commit -m "Accept the dev event kind in the backend"`

### Task 2: MCP `add_note` / `update_note` describe `dev` and `hobby`; README

**Files:**

- Modify: `backend/src/mcp/server.ts:21-32`
- Modify: `README.md:116-120`
- Test: `backend/src/mcp/server.test.ts:140-264`

**Interfaces:**

- Consumes: `NOTE_KINDS` from Task 1.

- [ ] **Step 1: Write the failing tests**

In `server.test.ts` `kinds`: `KIND_GUIDANCE` ends with `'hobby: personal hobbies (趣味)'` and `'dev: development (開発): coding, building or shipping software, work or personal'`; `KIND_ERROR` = the Global Constraints error text. Rename the two schema tests to "six kinds" and expect `allowedValues` `['party', 'work', 'family', 'outing', 'hobby', 'dev']` (and `..., 'dev', null]` for `update_note`). Add `it('add_note saves a dev kind')` (arguments `kind: 'dev'` → `addNote` called with `kind: 'dev'`, `source: 'api'`). Change `update_note reports a kind on a stored non-event` to send `kind: 'dev'`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/mcp`
Expected: FAIL on guidance text and error text.

- [ ] **Step 3: Update `ERRORS['Invalid kind']` and `KIND_GUIDANCE` in `server.ts` to the verbatim strings**

`KIND_GUIDANCE` becomes the existing header and party/work/family/outing lines, then the new hobby and dev lines.

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npm test && npm run lint && npm run format:check`
Expected: PASS.

- [ ] **Step 5: README** — `add_note` arguments gain `kind` (optional, events only: `party` \| `work` \| `family` \| `outing` \| `hobby` \| `dev`); add an `update_note` row: `year`, `month`, `id`, optional `type`, `text`, `kind` (a kind or `null` to clear), `moveTo` — "Marked destructive". Run `npx prettier --check README.md`.

- [ ] **Step 6: Commit** — `git commit -m "Describe the dev and hobby kinds to MCP agents"`

### Task 3: Frontend shows `dev` 💻 and hobby 🎨

**Files:**

- Modify: `frontend/src/notes.ts:4,12`
- Test: `frontend/src/notes.test.ts:73-83`, `frontend/src/components/Composer.test.tsx:436-452`, `frontend/src/components/NoteRow.test.tsx:170-196`, `frontend/src/pages/MonthPage.test.tsx:1089+`

**Interfaces:**

- Produces: `NOTE_KINDS` with `'dev'`; `KINDS.dev = { label: 'Dev', emoji: '💻' }`; `KINDS.hobby.emoji = '🎨'`.

- [ ] **Step 1: Write the failing tests**

`notes.test.ts`: `labels the six kinds in order` — `hobby: { label: 'Hobby', emoji: '🎨' }`, `dev: { label: 'Dev', emoji: '💻' }`.
`Composer.test.tsx`: `pressedKinds` list and `shows the six kinds while event is selected` expect labels `[..., 'Hobby', 'Dev']` and emoji `['🍻', '💼', '👨‍👩‍👧', '🎡', '🎨', '💻']`; add `it('sends the dev kind')` — click `Dev`, type `Ship`, submit → `onAdd` called with `{ type: 'event', text: 'Ship', kind: 'dev' }`.
`NoteRow.test.tsx`: `it.each([['hobby', 'Hobby', '🎨'], ['dev', 'Dev', '💻']])('shows %s as its emoji')` — text content `` `${emoji} Trip` `` and `img` named by the label.
`MonthPage.test.tsx` `kinds`: `it('changes the kind to dev')` mirroring `changes the kind and shows it before the save returns` with `Dev` → `updateNote(november, 'n1', { kind: 'dev' })`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/notes.test.ts src/components src/pages`
Expected: FAIL (no `Dev` chip; hobby shows 🐟).

- [ ] **Step 3: In `frontend/src/notes.ts` append `'dev'` to `NOTE_KINDS`, set `hobby.emoji` to `'🎨'`, add `dev: { label: 'Dev', emoji: '💻' }`**

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run format:check`
Expected: PASS.

- [ ] **Step 5: Visual check at 390px** — the six chips sit on one row, matching `images/month-as-is-vs-to-be.png` (to-be).

- [ ] **Step 6: Commit** — `git commit -m "Show the dev kind and a generic hobby icon"`

### Task 4: End-to-end

**Files:**

- Modify: `e2e/fixtures/mcp.ts:45`
- Test: `e2e/tests/kinds.spec.ts`

- [ ] **Step 1: Write the failing tests** — fixture `kind` type adds `'dev'`. In the app test, after the Hobby step, pick `Dev` in the edit sheet, save, reload, expect `img` `Dev`. In the MCP test, add a note with `kind: 'dev'` and expect the row to show `img` `Dev`.

- [ ] **Step 2: Run to verify they fail on main code** (skip if Tasks 1–3 already merged locally; then run once green). Run: `cd e2e && npm test -- kinds.spec.ts`

- [ ] **Step 3: Run to verify they pass** — Expected: both kinds tests PASS.

- [ ] **Step 4: Commit** — `git commit -m "Cover the dev kind end to end"`

## Excluded

- Reclassifying existing notes (no migration, backfill, or mapping logic). Existing hobby notes only change emoji.
- Filters, counts, sorting, grouping or colours per kind (none exist today).
- Sharing one kind list between frontend and backend.
- Editing the historical 2026-12-04 spec/plan.

## Open questions

1. Label `Dev` (English, like the other chips) vs `開発`. Plan uses `Dev`.
2. Hobby emoji 🎨 vs 🧩 / ⭐. Plan uses 🎨.
3. Does `dev` cover development at the day job too (plan: yes), or only personal/side projects?
