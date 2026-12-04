# Event Kinds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Events get an optional kind (party 🍻 / work 💼 / family 👨‍👩‍👧 / outing 🎡 / hobby 🐟), picked in the
Composer, changed or cleared in the edit sheet and over MCP, and shown as an emoji before the event's
text.

**Architecture:** `kind` is an optional field on the note document. Validation lives in
`noteInput.ts` (shared by REST and MCP); the "only events" rule that depends on the stored type is
enforced inside the existing `updateNote` transaction, which now returns a tagged result. The frontend
adds the kind list and labels to `notes.ts`, a kind chip row to the Composer (add and edit modes), an
emoji to `NoteRow`, and a kind diff to `MonthPage.handleSave`.

**Tech Stack:** Node/Express + Firestore (firebase-admin) + `@modelcontextprotocol/server` + zod
(backend, vitest); React 18 + Vite + Tailwind 4 (frontend, vitest + Testing Library); Playwright +
Firebase emulators (e2e).

**Spec:** `docs/superpowers/specs/2026-12-04-event-kinds-design.md`

## Global Constraints

- Red/green TDD for every task: write the failing test, run it and see it fail, then make it pass.
- No code comments. Never silence lint or type errors (no `eslint-disable`, `@ts-ignore`,
  `@ts-expect-error`, rule changes); fix the code.
- Kinds, exactly these five in this order: `party` (label `Party`, emoji `🍻`), `work` (`Work`,
  `💼`), `family` (`Family`, `👨‍👩‍👧`), `outing` (`Outing`, `🎡`), `hobby` (`Hobby`, `🐟`). There is no
  `trip` kind; trips are `outing`.
- `kind` is only on notes whose type is `event`. Absent when unset; never stored as `null`.
- Error string for every kind violation: `Invalid kind` (REST `400 { error: 'Invalid kind' }`).
  MCP error copy: `Invalid kind: must be party, work, family, outing or hobby, and only on an event`.
- Create: `kind` is a kind or absent (`null` on create is `Invalid kind`). Update: a kind sets it,
  `null` clears it, absent leaves it.
- Changing a note's type to learn/next clears its kind in the same write. A move keeps the kind.
- The Composer's kind resets to none after a successful send only. The type memory
  (`owlet.lastNoteType`) is unchanged; the kind is never stored in `localStorage`.
- Row button names stay `Edit "<text>"` / `Delete "<text>"` (no emoji in them).
- No secrets, project IDs or emails in code, docs or commit messages. Commit on `feat/event-kinds`,
  never push or merge (merging to main deploys).
- Port 8081 (Firestore emulator) may be held by a process you didn't start. Never kill it. Use the
  alternate-port recipe in Task 10, or rely on CI.

## Review Focus

1. **Event with a kind changed to learn/next** (app or MCP, with or without a text change): the stored
   document loses `kind`, and switching it back to event shows no kind. Pinned in Task 2 (unit +
   emulator) and Task 8 (MonthPage sends `kind: null` and the optimistic copy has no `kind`).
2. **Kind on a non-event:** `add_note`/`POST` with `type: 'learn', kind: 'outing'`, and `update_note`
   with only `kind` on a stored learn note, are rejected and nothing is written. Pinned in Task 1
   (parse) and Task 2 (`kind-needs-event` from the transaction) and Task 3/4 (400 / tool error).
3. **Old or odd stored data:** notes without `kind`, with an unknown `kind`, or a learn note with a
   stray `kind` list without a kind and show no emoji. Pinned in Task 2 (`toNote`) and Task 7.
4. **Kind picked, then type switched to learn and sent:** no kind is sent; switching back to event
   shows the kind row with nothing selected after a successful send. Pinned in Task 6.
5. **The dropped `trip` kind:** an agent that still sends `kind: 'trip'` gets a schema error naming
   `kind`, and nothing is written; the guidance steers trips to `outing`. Pinned in Task 1 and Task 4.
6. **Failed send:** the kind selection stays so the retry is identical; it resets only on success.
   Pinned in Task 6.

---

### Task 1: Parse and validate `kind`

**Files:**
- Modify: `backend/src/services/reviews.ts` (constants and types only)
- Modify: `backend/src/services/noteInput.ts`
- Test: `backend/src/services/noteInput.test.ts`

**Interfaces:**
- Produces in `reviews.ts`: `export const NOTE_KINDS = ['party', 'work', 'family', 'outing', 'hobby'] as const`,
  `export type NoteKind = (typeof NOTE_KINDS)[number]`, `Note.kind?: NoteKind`.
- Produces in `noteInput.ts`:
  - `parseNoteInput(input: { type?: unknown; text?: unknown; kind?: unknown })` →
    `{ ok: true; type: NoteType; text: string; kind?: NoteKind } | { ok: false; error: 'Invalid type' | 'Invalid text' | 'Invalid kind' }`
    (`kind` key present in the result only when given).
  - `NoteUpdate.kind?: NoteKind | null`; `parseNoteUpdate` accepts `kind` and adds
    `'Invalid kind'` to its error union.
  - `export function isNoteKind(value: unknown): value is NoteKind`.

- [ ] **Step 1: Write the failing tests** in `noteInput.test.ts`:

```ts
describe('parseNoteInput kind', () => {
  it('accepts a kind on an event', () => {
    expect(parseNoteInput({ type: 'event', text: 'Dinner', kind: 'party' })).toEqual({
      ok: true, type: 'event', text: 'Dinner', kind: 'party',
    })
  })
  it('leaves kind out when not given', () => {
    expect(parseNoteInput({ type: 'event', text: 'x' })).toEqual({ ok: true, type: 'event', text: 'x' })
  })
  it.each([
    { type: 'event', text: 'x', kind: 'idea' },
    { type: 'event', text: 'x', kind: null },
    { type: 'event', text: 'x', kind: 'Party' },
    { type: 'event', text: 'x', kind: 'trip' },
    { type: 'learn', text: 'x', kind: 'outing' },
    { type: 'next', text: 'x', kind: 'work' },
  ])('rejects %j', (input) => {
    expect(parseNoteInput(input)).toEqual({ ok: false, error: 'Invalid kind' })
  })
})

describe('parseNoteUpdate kind', () => {
  it.each([
    [{ kind: 'outing' }, { kind: 'outing' }],
    [{ kind: null }, { kind: null }],
    [{ type: 'event', kind: 'family' }, { type: 'event', kind: 'family' }],
    [{ type: 'learn', kind: null }, { type: 'learn', kind: null }],
  ])('accepts %j', (input, update) => {
    expect(parseNoteUpdate(input)).toEqual({ ok: true, update })
  })
  it.each([{ kind: 'idea' }, { kind: 1 }, { type: 'learn', kind: 'outing' }, { type: 'next', kind: 'work' }])(
    'rejects %j',
    (input) => expect(parseNoteUpdate(input)).toEqual({ ok: false, error: 'Invalid kind' })
  )
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/services/noteInput.test.ts`
Expected: FAIL (kind is dropped / not validated).

- [ ] **Step 3: Implement** the constants in `reviews.ts`, `isNoteKind`, and the kind rules in
  `parseNoteInput` / `parseNoteUpdate`. Check type first, then text, then kind (existing error order
  stays). A kind with a given `type` other than `event` is `Invalid kind`; on update without `type` the
  stored type is checked later (Task 2).

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npx vitest run src/services/noteInput.test.ts`
Expected: PASS, including the existing cases.

- [ ] **Step 5: Commit**

```bash
git add backend/src/services/reviews.ts backend/src/services/noteInput.ts backend/src/services/noteInput.test.ts
git commit -m "feat(backend): parse and validate event kinds"
```

### Task 2: Store, list and update `kind` in Firestore

**Files:**
- Modify: `backend/src/services/reviews.ts`
- Modify: `backend/src/routes/reviews.ts`, `backend/src/mcp/server.ts` (adapt to the new `updateNote`
  result only; behavior unchanged)
- Test: `backend/src/services/reviews.test.ts`, `backend/src/services/reviews.emulator.test.ts`,
  `backend/src/routes/reviews.test.ts`, `backend/src/mcp/server.test.ts` (mock return values)

**Interfaces:**
- Consumes: `NoteKind`, `isNoteKind`, `NoteUpdate` from Task 1.
- Produces:
  - `addNote(year, month, input: { type: NoteType; text: string; source: NoteSource; kind?: NoteKind }): Promise<Note>`
    writes `kind` only when given.
  - `listNotes` / `toNote` return `kind` only when the stored type is `event` and the stored kind
    passes `isNoteKind`.
  - `export type UpdateNoteResult = { status: 'updated'; year: number; month: number; note: Note } | { status: 'not-found' } | { status: 'kind-needs-event' }`
  - `updateNote(year, month, id, update: NoteUpdate): Promise<UpdateNoteResult>`

- [ ] **Step 1: Write the failing unit tests** in `reviews.test.ts`. Add
  `delete: () => deleteSentinel` (`const deleteSentinel = { sentinel: 'delete' }`) to the mocked
  `FieldValue`. Convert existing `updateNote` expectations to `{ status: 'updated', ... }` and the
  missing-note case to `{ status: 'not-found' }`. New cases:
  - `addNote` with `kind: 'party'` writes `{ type: 'event', text, source, createdAt, kind: 'party' }`;
    without kind the written object has no `kind` key.
  - `listNotes` returns `kind: 'outing'` for a stored event with `kind: 'outing'`; no `kind` key for a
    stored event with `kind: 'idea'` and for a stored learn note with `kind: 'outing'`.
  - stored `{ type: 'event', kind: 'party', ... }`:
    - `{ kind: 'outing' }` → `tx.update(ref, { kind: 'outing' })`, note has `kind: 'outing'`.
    - `{ kind: null }` → `tx.update(ref, { kind: deleteSentinel })`, note has no `kind` key.
    - `{ type: 'learn' }` → `tx.update(ref, { type: 'learn', kind: deleteSentinel })`, note has no `kind`.
    - `{ text: 'x' }` → `tx.update(ref, { text: 'x' })`, note keeps `kind: 'party'`.
    - `{ moveTo: { year: 2026, month: 12 } }` → `tx.create` data includes `kind: 'party'`.
    - `{ type: 'learn', moveTo: { year: 2026, month: 12 } }` → created data has no `kind` key.
  - stored `{ type: 'learn', ... }`: `{ kind: 'outing' }` → `{ status: 'kind-needs-event' }` and no
    `tx.update` / `tx.delete` / `tx.create`; `{ kind: null }` → `{ status: 'updated' }` with no write
    (nothing to change); `{ type: 'event', kind: 'outing' }` → `tx.update(ref, { type: 'event', kind: 'outing' })`.

- [ ] **Step 2: Write the failing emulator tests** in `reviews.emulator.test.ts`:
  - `addNote` with `kind: 'family'` → `listNotes` returns it with `kind: 'family'`.
  - an event with `kind: 'work'` updated with `{ type: 'next' }` → the raw document (read with
    `getFirestore()`) has no `kind` field.
  - an event with `kind: 'outing'` moved to another month → the target document has `kind: 'outing'`.

- [ ] **Step 3: Run to verify they fail**

Run: `cd backend && npx vitest run src/services/reviews.test.ts`
Expected: FAIL. Emulator tests are run in Task 10 (port recipe there).

- [ ] **Step 4: Implement** in `reviews.ts`. Inside the transaction compute
  `finalType = fields.type ?? stored.type`. If `finalType !== 'event'` and `update.kind` is a kind,
  return `{ status: 'kind-needs-event' }` before any write. Kind to keep: `update.kind` when given
  (`null` → none), else the stored kind when `finalType === 'event'`, else none. In-place: add
  `kind: value` or `kind: FieldValue.delete()` to the update fields only when it changes the stored
  value. Move: include `kind` in the created document only when kept. Build the returned note from the
  same values.

- [ ] **Step 5: Adapt callers** so `tsc` passes: the REST `PATCH` answers 404 for `not-found` and
  `res.json(result.note)` for `updated`; MCP `update_note` returns `Note not found` for `not-found` and
  `JSON.stringify({ year, month, note })` for `updated` (same output shape as today). Map
  `kind-needs-event` to `400 { error: 'Invalid kind' }` / the MCP kind error now, since the union
  forces a branch; Tasks 3 and 4 add the tests that pin it. Update the `updateNote` mock values in
  `routes/reviews.test.ts` and `mcp/server.test.ts` to the new shape (`{ status: 'updated', ... }`,
  `{ status: 'not-found' }`) and add `NOTE_KINDS` to both `vi.mock('../services/reviews')` factories.

- [ ] **Step 6: Run to verify they pass**

Run: `cd backend && npm test && npx tsc --noEmit && npm run lint`
Expected: all PASS, no type or lint errors.

- [ ] **Step 7: Commit**

```bash
git add backend/src
git commit -m "feat(backend): store event kinds and clear them when the type changes"
```

### Task 3: REST accepts `kind`

**Files:**
- Modify: `backend/src/routes/reviews.ts`
- Test: `backend/src/routes/reviews.test.ts`

**Interfaces:**
- Consumes: `parseNoteInput` result `kind`, `UpdateNoteResult` (Tasks 1–2).
- Produces: `POST /api/reviews/:y/:m/notes` body `{ type, text, kind? }`;
  `PATCH /api/reviews/:y/:m/notes/:id` body `{ type?, text?, kind?, moveTo? }` with `kind: null` clearing.

- [ ] **Step 1: Write the failing tests:**
  - `POST` with `{ type: 'event', text: 'Dinner', kind: 'party' }` → 201 and
    `addNote(2026, 11, { type: 'event', text: 'Dinner', source: 'app', kind: 'party' })`.
  - `POST` without kind → `addNote` called with an object that has no `kind` key.
  - `POST` with `{ type: 'learn', text: 'x', kind: 'outing' }` and with `kind: 'idea'` → 400
    `{ error: 'Invalid kind' }`, `addNote` not called.
  - `PATCH` with `{ kind: null }` → `updateNote(2026, 11, 'n1', { kind: null })`.
  - `PATCH` when `updateNote` resolves `{ status: 'kind-needs-event' }` → 400 `{ error: 'Invalid kind' }`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/routes/reviews.test.ts`
Expected: FAIL on the `POST` kind cases (kind not passed through).

- [ ] **Step 3: Implement:** pass `input.kind` to `addNote` only when defined.

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npx vitest run src/routes/reviews.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/routes
git commit -m "feat(backend): accept event kinds over REST"
```

### Task 4: MCP tools take and return `kind`

**Files:**
- Modify: `backend/src/mcp/server.ts`
- Test: `backend/src/mcp/server.test.ts`

**Interfaces:**
- Consumes: `NOTE_KINDS`, `parseNoteInput`, `parseNoteUpdate`, `UpdateNoteResult`.
- Produces: `add_note` input `kind?: 'party' | 'work' | 'family' | 'outing' | 'hobby'`; `update_note` input
  `kind?: 'party' | 'work' | 'family' | 'outing' | 'hobby' | null`. The `kind` field description for
  both is these lines, joined with `\n`:
  ```
  Optional, events only. Pick the one that fits best:
  party: drinking parties (飲み会)
  work: work events, including business trips
  family: events centred on a family member
  outing: places you go: trips, exhibitions, day outings
  hobby: personal hobbies
  ```
  On `update_note` one more line: `null clears it; changing type to learn or next clears it.` `ERRORS['Invalid kind']` =
  `Invalid kind: must be party, work, family, outing or hobby, and only on an event`.

- [ ] **Step 1: Write the failing tests:**
  - `listTools`: `add_note` and `update_note` input schemas have a `kind` property whose JSON schema
    lists exactly `['party', 'work', 'family', 'outing', 'hobby']` (for `update_note` also allows `null`), and the
    description contains each of the five guidance lines above.
  - `add_note { year: 2026, month: 11, type: 'event', text: 'Dinner', kind: 'party' }` →
    `addNote(2026, 11, { type: 'event', text: 'Dinner', source: 'api', kind: 'party' })`.
  - `add_note` with `type: 'learn', kind: 'outing'` → tool error with the exact kind message.
  - `add_note` with `kind: 'idea'` and with `kind: 'trip'` → tool error whose text contains `kind`; `addNote` not called.
  - `update_note { ..., kind: null }` → `updateNote(2026, 11, 'n1', { kind: null })`.
  - `update_note` when `updateNote` resolves `{ status: 'kind-needs-event' }` → tool error with the exact
    kind message.
  - `list_notes` returns a note with `kind: 'outing'` unchanged in its JSON.

- [ ] **Step 2: Run to verify they fail**

Run: `cd backend && npx vitest run src/mcp/server.test.ts`
Expected: FAIL (no `kind` in schemas).

- [ ] **Step 3: Implement** the `kind` schema fields (`z.enum(NOTE_KINDS).optional()` on add,
  `z.enum(NOTE_KINDS).nullable().optional()` on update) with the descriptions above, the `ERRORS`
  entry, and pass `input.kind` to `addNote` only when defined. Mention kinds in the `add_note` /
  `update_note` tool descriptions only via the field description.

- [ ] **Step 4: Run to verify they pass**

Run: `cd backend && npm test && npx tsc --noEmit && npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/mcp
git commit -m "feat(mcp): let agents set and clear event kinds"
```

### Task 5: Frontend kind model and API types

**Files:**
- Modify: `frontend/src/notes.ts`, `frontend/src/api.ts`
- Test: `frontend/src/notes.test.ts`, `frontend/src/api.test.ts`

**Interfaces:**
- Produces in `notes.ts`:
  - `export const NOTE_KINDS = ['party', 'work', 'family', 'outing', 'hobby'] as const`, `export type NoteKind`.
  - `export const KINDS: Record<NoteKind, { label: string; emoji: string }>` with the Global
    Constraints values.
  - `Note.kind?: NoteKind`.
  - `export function applyUpdate(note: Note, update: { type?: NoteType; text?: string; kind?: NoteKind | null }): Note`
- Produces in `api.ts`: `addNote(ym, input: { type: NoteType; text: string; kind?: NoteKind })`;
  `NoteUpdate.kind?: NoteKind | null`.

- [ ] **Step 1: Write the failing tests:**
  - `applyUpdate(partyEvent, { text: 'x' })` keeps `kind: 'party'`; `{ kind: 'outing' }` sets it;
    `{ kind: null }` returns a note with no `kind` key (`not.toHaveProperty('kind')`);
    `{ type: 'learn', kind: null }` → type learn, no `kind` key; `{ type: 'learn' }` alone → no `kind`.
  - `KINDS` equals `{ party: { label: 'Party', emoji: '🍻' }, work: { label: 'Work', emoji: '💼' }, family: { label: 'Family', emoji: '👨‍👩‍👧' }, outing: { label: 'Outing', emoji: '🎡' }, hobby: { label: 'Hobby', emoji: '🐟' } }` and `Object.keys(KINDS)` equals `NOTE_KINDS`.
  - `api.addNote` with `kind: 'outing'` sends body `{ type: 'event', text: 'x', kind: 'outing' }`;
    `api.updateNote` with `{ kind: null }` sends body `{"kind":null}`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/notes.test.ts src/api.test.ts`
Expected: FAIL (`applyUpdate` / `KINDS` not exported).

- [ ] **Step 3: Implement** the constants, type and `applyUpdate` (a non-event resulting type or
  `kind: null` drops the key; a kind sets it). Widen the `api.ts` types.

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npx vitest run src/notes.test.ts src/api.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/notes.ts frontend/src/notes.test.ts frontend/src/api.ts frontend/src/api.test.ts
git commit -m "feat(frontend): add event kinds to the note model"
```

### Task 6: Kind chips in the Composer and edit sheet

**Files:**
- Modify: `frontend/src/components/Composer.tsx`
- Test: `frontend/src/components/Composer.test.tsx`

**Interfaces:**
- Consumes: `NOTE_KINDS`, `KINDS`, `NoteKind` (Task 5).
- Produces: `ComposerProps.onAdd: (input: { type: NoteType; text: string; kind?: NoteKind }) => Promise<void>`;
  `ComposerProps.onSave: (input: { type: NoteType; text: string; kind: NoteKind | null; month: YearMonth }) => void`.
  Markup: a `role="group"` with `aria-label="Kind"`, rendered above the type chips only while the
  active type is `event`; one `<button type="button">` per kind, content the emoji, `aria-label` the
  label, `aria-pressed` for the selection. Same chip styling as the type chips.

- [ ] **Step 1: Write the failing tests:**
  - With `event` selected, `getByRole('group', { name: 'Kind' })` has five buttons named, in order,
    `Party`, `Work`, `Family`, `Outing`, `Hobby`, all `aria-pressed="false"`; after clicking `learn` the group is
    gone (`queryByRole('group', { name: 'Kind' })` is null).
  - Click `Party` → pressed; click it again → not pressed; click `Outing` then `Work` → only `Work` pressed.
  - Pick `Outing`, type `Paris`, send → `onAdd` called with `{ type: 'event', text: 'Paris', kind: 'outing' }`;
    after it resolves, no kind button is pressed and `localStorage` has no key other than
    `owlet.lastNoteType`.
  - Send with no kind → `onAdd` called with `{ type: 'event', text: 'x' }` (no `kind` key).
  - Pick `Outing`, click `learn`, send → `onAdd` called with `{ type: 'learn', text: 'x' }`.
  - `onAdd` rejects → `Outing` is still pressed.
  - Edit an event note with `kind: 'family'`: `Family` is pressed in the Kind group; click `Family`,
    Save → `onSave` gets `kind: null`; edit again, pick `Work`, Save → `kind: 'work'`.
  - Edit a learn note: no Kind group; Save → `onSave` gets `kind: null`. Edit an event with
    `kind: 'party'`, click `next`, Save → `onSave` gets `{ type: 'next', kind: null, ... }`.

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/components/Composer.test.tsx`
Expected: FAIL (no Kind group).

- [ ] **Step 3: Implement** `kind` / `editKind` state (`NoteKind | null`), loaded from
  `editing.kind ?? null` with the other edit fields; the toggle; `kind` in `onAdd` only when the type
  is `event` and a kind is selected; reset `kind` to `null` with the text on success; `onSave` passes
  `editType === 'event' ? editKind : null`.

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npx vitest run src/components/Composer.test.tsx`
Expected: PASS, including the existing Composer tests.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/Composer.tsx frontend/src/components/Composer.test.tsx
git commit -m "feat(frontend): pick an event kind in the composer and edit sheet"
```

### Task 7: Emoji on event rows

**Files:**
- Modify: `frontend/src/components/NoteRow.tsx`
- Test: `frontend/src/components/NoteRow.test.tsx`

**Interfaces:**
- Consumes: `KINDS`.

- [ ] **Step 1: Write the failing tests:**
  - Event `{ text: 'Team dinner', kind: 'party' }`: the edit button's `textContent` is
    `🍻 Team dinner`, `getByRole('img', { name: 'Party' })` exists, and the button is still named
    `Edit "Team dinner"`.
  - Event `{ text: 'Trip\n- day 1', kind: 'outing' }`: button `textContent` is `🎡 Trip\n- day 1`.
  - Event without kind: `textContent` is the text alone. A learn note carrying `kind: 'outing'` shows no
    emoji (`queryByRole('img', { name: 'Outing' })` is null).

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/components/NoteRow.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement:** inside the edit button, before the text, a
  `<span role="img" aria-label={label}>{emoji}</span>` followed by a space, only when
  `note.type === 'event' && note.kind`.

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npx vitest run src/components/NoteRow.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/NoteRow.tsx frontend/src/components/NoteRow.test.tsx
git commit -m "feat(frontend): show the event kind emoji in the list"
```

### Task 8: MonthPage sends and applies kind changes

**Files:**
- Modify: `frontend/src/pages/MonthPage.tsx`
- Test: `frontend/src/pages/MonthPage.test.tsx`

**Interfaces:**
- Consumes: Composer `onAdd` / `onSave` shapes (Task 6), `applyUpdate` (Task 5), `NoteUpdate.kind`.

- [ ] **Step 1: Write the failing tests** (reuse the file's `openEdit` helper and API mocks):
  - Adding with `Outing` picked calls `api.addNote(month, { type: 'event', text, kind: 'outing' })` and the
    new row shows `🎡`.
  - Editing an event with `kind: 'party'`, picking `Work`, Save → `api.updateNote(month, id, { kind: 'work' })`;
    the row shows `💼` before the request resolves.
  - Editing it, clicking `learn`, Save → `api.updateNote(month, id, { type: 'learn', kind: null })`;
    the row in Learns shows no emoji.
  - Editing an event without kind and saving only a text change → the update has no `kind` key.
  - Failed save restores the previous kind's emoji.

- [ ] **Step 2: Run to verify they fail**

Run: `cd frontend && npx vitest run src/pages/MonthPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement:** widen `handleAdd`'s input type; in `handleSave` add
  `update.kind = input.kind` when `input.kind !== (editing.kind ?? null)`, and replace the optimistic
  `{ ...previous, ...update }` with `applyUpdate(previous, update)`.

- [ ] **Step 4: Run to verify they pass**

Run: `cd frontend && npm test && npx tsc --noEmit && npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages
git commit -m "feat(frontend): save event kind changes from the edit sheet"
```

### Task 9: End-to-end

**Files:**
- Create: `e2e/tests/kinds.spec.ts`
- Modify: `e2e/fixtures/mcp.ts` (`addNoteOverMcp` args gain `kind?: 'party' | 'work' | 'family' | 'outing' | 'hobby'`)

Use months 2002-03 and 2002-04 (no existing spec uses 2002; check with
`grep -rn "2002" e2e/tests` first). Unique text per run with `const run = Date.now()`.

- [ ] **Step 1: Write the tests:**
  - **App:** at `/2002/3`, click `event`, click `Party`, add `kind ${run}`; the row has
    `getByRole('img', { name: 'Party' })`; reload, still there. Open `Edit "kind ${run}"`, click
    `Hobby`, Save, reload → img `Hobby`. Edit again, click `learn`, Save, reload → the row is in the
    Learns region with no img named `Hobby`.
  - **Agent:** `addNoteOverMcp` at 2002-04 with `type: 'event', kind: 'work'`; the body contains
    `\"kind\":\"work\"`; the app at `/2002/4` shows img `Work` on that row. Then `update_note` with
    `kind: null`; after reload the row has no img `Work`. Then `add_note` with `type: 'learn', kind: 'outing'`
    returns `"isError":true`.

- [ ] **Step 2: Run** with the recipe in Task 10 (or in CI). Expected: PASS for the new spec and all
  existing specs. If a step fails, debug the product code, not the test's intent.

- [ ] **Step 3: Commit**

```bash
git add e2e/tests/kinds.spec.ts e2e/fixtures/mcp.ts
git commit -m "test(e2e): event kinds in the app and over MCP"
```

### Task 10: Full verification

- [ ] **Step 1: Backend:** `cd backend && npm test && npm run lint && npx tsc --noEmit && npm run format:check && npm run build`
  Expected: all pass, no warnings treated as ok by silencing.

- [ ] **Step 2: Frontend:** `cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run format:check && npm run build`
  Expected: all pass.

- [ ] **Step 3: Emulator tests.** Check `lsof -nP -iTCP:8081 -sTCP:LISTEN` and `-iTCP:9099`. Never
  kill a listener you didn't start. If 8081 or 9099 is busy, write a temporary config in the session
  scratchpad (not the repo): a copy of `firebase.json` with `firestore.rules` as an absolute path and
  free ports (e.g. firestore 8181, auth 9199), then run from `backend/`:
  `../e2e/node_modules/.bin/firebase emulators:exec --config <scratch>/firebase.json --project demo-owlet-test --only auth,firestore "vitest run --config vitest.emulator.config.mts"`
  (`emulators:exec` sets the emulator host variables for the child). Otherwise `npm run test:emulator`.
  Expected: PASS.

- [ ] **Step 4: E2E.** Ports 8081, 9099, 8090 and 5174 are hard-coded in `backend/.env.e2e`,
  `e2e/fixtures/auth.ts`, `frontend/src/firebase.ts` and `playwright.config.ts`, and locally
  Playwright reuses whatever already listens there. Run `cd e2e && npm test && npm run test:servers-stopped`
  only when all four are free; otherwise do not change repo config to dodge them: push nothing, report
  that e2e runs in CI's e2e job on the PR, and say so in the hand-off.

- [ ] **Step 5: Report** each command and its result; list anything not run and why.
