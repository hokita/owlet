# owlet slop fixes Implementation Plan

**Status:** Approved 2026-12-29: core PRs, decisions as recommended; optional not approved.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the findings of the 2026-12-29 slop audit as small, independent PRs. Nine core PRs change no user-visible behaviour. Seven optional PRs (O1–O7) change behaviour, and each needs its own approval.

**Architecture:** Each PR is one task, revertable on its own, and branches from `origin/main`. Core PRs P1–P9 keep every user-facing string and pixel; their proof is the existing suite staying green, with no expectation edited. Optional PRs O1–O7 change copy, layout or runtime behaviour. Each is marked **OPTIONAL** and is built only after the user approves it by number.

**Tech Stack:** React 18, Vite 6, TypeScript 5, Tailwind CSS 4, lucide-react, Vitest 5 + Testing Library, Playwright against the Firebase emulators. Backend: Express 4, firebase-admin 14, zod 4.6.7, @modelcontextprotocol/server 2.4.0. Node 26.15.1.

**Spec:** the slop audit report (`owlet-slop-audit.md`, 2026-12-29, audited `origin/main` `bf0c76a`). Finding IDs (U1–U16, C1–C19, D1–D6) refer to it. The as-is/to-be screens come from the plan page "owlet slop fixes plan".

## Global Constraints

- **Core PRs** change no user-visible string, layout or behaviour. Existing tests stay green with no expectation edited, except moving a test file when a module is split.
- **Optional PRs** are built only after the user approves each one by number.
- No code comments. No lint suppression, `@ts-*`, `as any` or `as unknown` (user CLAUDE.md, unslop-code).
- TDD: a failing test before each production change. Pure refactors add a characterization test first if the existing suite does not already pin the behaviour.
- Blue-600 is the only accent. One radius: `rounded-lg`, plus `rounded-full` for pills. Icons come from lucide-react only. Tap targets are at least 44 px (`min-h-11`).
- `motion-reduce:` on any new transition.
- Every PR runs, in order:
  - frontend and backend `npm run lint`, `npx tsc --noEmit`, `npx knip --no-progress`, `npm test`;
  - `(cd backend && npm run test:emulator)`;
  - `(cd e2e && npm test)`;
  - `(cd frontend && npm run build)`.
- Every UI PR attaches as-is and to-be screenshots at 1280×800 and 390×844, from the emulator with fake data.
- Never point local runs at production. Never merge. Never post on GitHub without the user's go.
- Emulator ports 9099/8081/8090/5174 may be held by other sessions. Wait for them to free up; never kill another session's process.

## Review Focus

1. **A save fails and the user moves to another month before acting on the error (O1).** The error toast belongs to the month store it came from: it does not follow the user to the next month, and coming back shows the reverted note. Test: O1 Step 1, "clears the save error when the month changes".
2. **Retry after the note was deleted elsewhere (O1).** A 404 keeps the existing "no longer exists" message and shows no Retry. Test: O1 Step 1, "offers no Retry when the note no longer exists".
3. **Delete from the editor while the note's save is in flight (O2).** The editor's Delete is disabled while `savingIds` has the note, as the row's Delete already is. Test: O2 Step 1, "disables Delete note while the note is saving".
4. **A stored note without `createdAt`, or with the legacy kind `hobby` (P3).** `hobby` still reads as `personal`. A missing `createdAt` fails with a message naming the doc id, where today it throws a `TypeError`; the request still returns 500. Tests: P3 Step 1.
5. **IME composition in the goal editor after it reuses `NoteTextField` (O5).** Escape and ⌘↩ during composition do nothing, as today in `GoalEditor.tsx:56`. Test: O5 Step 1, "ignores Escape while composing".

## Decisions (answered 2026-12-29 as recommended)

| Q   | Question                                                                       | Recommended                                      | Why                                                                                                                            | Trade-off                                            |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Q1  | Count stored `kind: 'hobby'` notes in production (read-only, run by the user)? | Yes, before O7                                   | With a count of 0 the shim is simply deleted (S); otherwise a one-off migration is needed (M)                                  | One read of production by the user                   |
| Q2  | Keep the `keyCode === 229` Safari IME guard?                                   | Keep one copy (after O5) as a reported exception | Without it, ⌘↩ can submit mid-composition on Safari                                                                            | A deprecated API stays, documented in the PR         |
| Q3  | Desktop goals column width                                                     | Keep `max-w-2xl`; no PR                          | Long goals stay readable                                                                                                       | The right ~40% stays empty on wide screens           |
| Q4  | Rate limit: document or make global?                                           | Document per-instance (P1)                       | One owner, at most 2 instances, low abuse risk; a global limiter is new Firestore writes on every tool call                    | The real ceiling is 60 an hour, not 30               |
| Q5  | Shared constants mechanism                                                     | Twin `domain.ts` + backend contract test (P4)    | The backend Docker build context is `backend/` only (`Dockerfile:5-6`), so a shared folder would mean changing the image build | Two copies stay; CI catches drift                    |
| Q6  | Where failed saves appear (O1)                                                 | Bottom toast with Retry, kept until acted on     | Visible at any scroll position; reuses the region Undo already uses                                                            | Undo and an error can't show at once; the error wins |
| Q7  | Phone delete (O2)                                                              | Delete in the editor                             | No new always-visible control on every row                                                                                     | Two taps instead of one                              |

---

## Core PRs (no behaviour change)

### Task P1: README facts and the implemented plan

Closes D1, D2, D3, D4, D5. Size S.

**Files:**

- Modify: `README.md:26-29, 55-57, 71, 127, 129, 131-139`
- Delete: `docs/superpowers/plans/2026-12-28-owlet-sections-redesign.md`

- [ ] **Step 1: Verify each fact against code before writing.** Record each as the line it replaces:
  - rate limiter: in memory, one per instance (`backend/src/middleware/rateLimit.ts:14`, `app.ts:17`); `--max-instances 2 --min-instances 0` (`.github/workflows/backend.yml:80-81`);
  - badge rule (`frontend/src/noteSources.ts:15-25`);
  - backend env keys (`backend/.env.example`), frontend env keys (`frontend/.env.example`, `frontend/.env.e2e`);
  - Java 25 (`ci.yml:83`).
- [ ] **Step 2: Rewrite README:71** to keep the first two sentences and replace the last with "Tool calls are rate-limited (see [Rate limit](#mcp-muse)); agent notes are marked in the app." Each fact is stated once.
- [ ] **Step 3: Rewrite README:127** as "MCP tool calls are limited to 30 an hour per backend instance. The backend runs up to 2 instances and the count resets when an instance starts, so the effective ceiling is up to 60 an hour." Keep the rest of the paragraph.
- [ ] **Step 4: Rewrite README:129.** Replace "(it shows in the app with the "agent" badge)" with "(in a month that also has your own notes it gets an "agent" badge; otherwise the line above the sections says it was added by your agent)".
- [ ] **Step 5: Add a prerequisites line above "Local development".** "Node 26.15.1 (volta pins it), Java 25 for the Firebase emulators, and the Firebase CLI (`e2e/node_modules/.bin/firebase` after `cd e2e && npm install`, or a global `firebase`)."
- [ ] **Step 6: Env tables.** Add `FIRESTORE_EMULATOR_HOST` and `FIREBASE_AUTH_EMULATOR_HOST` rows ("local only; the emulator addresses") to the backend table. Add a "Environment variables (frontend)" table:
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_API_URL`, `VITE_USE_AUTH_EMULATOR`;
  - `VITE_E2E`, `VITE_E2E_TEST_EMAIL`, `VITE_E2E_TEST_PASSWORD` ("e2e mode only").
- [ ] **Step 7: Delete the implemented plan file.**
- [ ] **Step 8: Verify** with `npx prettier --check README.md`. Expected: passes. Check that every README path and anchor resolves with `grep -n "](#" README.md`; each anchor must match a heading.
- [ ] **Step 9: Commit** `Docs: correct rate limit, badge and env facts; drop the implemented redesign plan`

### Task P2: Typed API errors

Closes C2 (frontend and backend casts) and C3. Size S. Messages stay byte-identical, so every test asserting `Could not save: API error: 500` stays green.

**Files:**

- Modify: `frontend/src/api.ts:9-27`, `frontend/src/notesStore.ts:259,299-310`, `frontend/src/goalsStore.ts:102-105,147-153,171-177`, `backend/src/middleware/auth.ts:39-41`
- Test: `frontend/src/api.test.ts`, `frontend/src/notesStore.test.ts`, `frontend/src/useYearGoals.test.tsx`, `backend/src/middleware/auth.test.ts`
- Test mocks: 31 `new Error('API error: N')` mocks become `new ApiError(N)` in `MonthPage.test.tsx` (14), `useYearGoals.test.tsx` (8), `notesStore.test.ts` (4), `GoalsPanel.test.tsx` (2), `notesAcrossMonths.test.tsx` (2), `useSectionAdds.test.ts` (1)

**Interfaces:**

- Produces:
  - `export class ApiError extends Error { readonly status: number }`, with message exactly `` `API error: ${status}` ``;
  - `export function errorMessage(e: unknown): string`, which returns `e.message` for an `Error`, else `String(e)`;
  - `api.deleteNote` / `api.deleteGoal` return `Promise<void>` through a no-content request helper, not `undefined as T`.

- [ ] **Step 1: Write the failing tests.**

```ts
it('throws an ApiError carrying the status', async () => {
  mockFetch.mockResolvedValue({ ok: false, status: 503 })
  const error = await api.getReview({ year: 2026, month: 11 }).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 503, message: 'API error: 503' })
})
```

In `notesStore.test.ts` and `useYearGoals.test.tsx`, switch the 404 mocks to `new ApiError(404)` and keep their existing "no longer exists" assertions. Add `it('treats a plain Error with the 404 text as a generic failure')`: it mocks `new Error('API error: 404')` and expects `error` to be `'Could not save: API error: 404'` and the note restored. This pins that control flow uses the type, not the text. In `auth.test.ts`: `it('logs the Firebase error code when verifyIdToken rejects')` expects `console.warn` called with `('verifyIdToken failed:', 'auth/id-token-expired')` for a `FirebaseAuthError`.

- [ ] **Step 2: Run** `(cd frontend && npx vitest run src/api.test.ts src/notesStore.test.ts src/useYearGoals.test.tsx)`. Expected: FAIL, `ApiError` is not exported.
- [ ] **Step 3: Implement.**
  - `ApiError` and `errorMessage` go in `api.ts`.
  - `request<T>` throws `new ApiError(res.status)`. Add `requestNoContent(path, options): Promise<void>` for the two DELETEs.
  - Stores: catch parameters become `unknown`. Branch with `e instanceof ApiError && e.status === 404` (409 in `goalsStore.add`) and build messages with `errorMessage(e)`.
  - `auth.ts`: `err instanceof FirebaseAuthError ? err.code : errorText(err)` (local helper, same shape as `errorMessage`). `FirebaseAuthError` is exported by `firebase-admin/auth`.
- [ ] **Step 4: Run** the full frontend and backend suites. Expected: PASS, with no other expectation edited.
- [ ] **Step 5: Verify** `rg -n "as Error|as \{ code|undefined as T|=== 'API error" frontend/src backend/src -g '!*test*'`. Expected: no output.
- [ ] **Step 6: Commit** `Typed API errors: branch on status, not on message text`

### Task P3: Parse stored Firestore documents

Closes C1. Size M.

**Files:**

- Create: `backend/src/services/storedDocs.ts`, `backend/src/services/storedDocs.test.ts`
- Modify: `backend/src/services/reviews.ts:11,34-48,113-114`, `backend/src/services/goals.ts:31-38`
- Test: `backend/src/services/reviews.emulator.test.ts`, `backend/src/services/goals.emulator.test.ts`

**Interfaces:**

- Produces:
  - `parseStoredNote(id: string, data: FirebaseFirestore.DocumentData): Note`
  - `parseStoredGoal(id: string, data: FirebaseFirestore.DocumentData): Goal`
  - Both throw `Error` with message `` `Malformed note ${id}: ${issues}` `` / `` `Malformed goal ${id}: ${issues}` ``.
  - `toGoal` is deleted; its importer uses `parseStoredGoal`.

- [ ] **Step 1: Write the failing tests** in `storedDocs.test.ts`. Use a real `Timestamp.fromDate(new Date('2026-11-14T00:00:00Z'))`:
  - `it('reads a stored event with its kind')` → `{ id: 'n1', type: 'event', text: 'Trip', kind: 'outing', source: 'app', createdAt: '2026-11-14T00:00:00.000Z' }`
  - `it('reads the legacy kind hobby as personal')` → `kind: 'personal'`
  - `it('drops a kind stored on a non-event')` → no `kind` key
  - `it('reads any source other than api as app')`
  - `it('names the doc when createdAt is missing')` → `toThrow(/^Malformed note n1:/)`
  - `it('names the doc when type is unknown')` → `toThrow(/^Malformed note n1:/)`
  - The same set for goals, minus kind and type.
  - In `reviews.emulator.test.ts`: `it('rejects listNotes with the doc id when a stored note has no createdAt')`. Write a raw doc to `reviews/2026-11/notes/bad` with the admin SDK, then expect `listNotes(2026, 11)` to reject with `/Malformed note bad/`.
- [ ] **Step 2: Run** `(cd backend && npx vitest run src/services/storedDocs.test.ts)`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** with zod schemas: `type: z.enum(NOTE_TYPES)`, `text: z.string()`, `source: z.unknown()`, `kind: z.unknown()`, `createdAt: z.instanceof(Timestamp)`. `KIND_RENAMES` and `storedKind` move into `storedDocs.ts`. In `updateNote`, replace `snap.data() as …` with `const stored = snap.data()` and return `{ status: 'not-found' }` when it is `undefined`; this check replaces `snap.exists`.
- [ ] **Step 4: Run** `npm test` and `npm run test:emulator` in `backend`. Expected: PASS.
- [ ] **Step 5: Verify** `rg -n " as (NoteType|Timestamp|string|FirebaseFirestore)" backend/src -g '!*test*'`. Expected: no output.
- [ ] **Step 6: Commit** `Parse stored notes and goals at the Firestore boundary`

### Task P4: One source for domain constants per side, checked by a contract test

Closes audit top fix 10. Size S.

**Files:**

- Create: `frontend/src/domain.ts`, `backend/src/domain.ts`, `backend/src/domain.contract.test.ts`
- Modify:
  - Frontend importers: `frontend/src/notes.ts:1,4`, `frontend/src/goals.ts:1,3`, `frontend/src/month.ts:6-7`, `frontend/src/components/NoteTextField.tsx:5`
  - Backend importers: `backend/src/services/reviews.ts:5,8`, `backend/src/services/noteInput.ts:4,8`, `backend/src/services/goalInput.ts:3`, `backend/src/services/goals.ts:4`, `backend/src/mcp/server.ts:25-27,31-32`

**Interfaces:**

- Produces (identical in both `domain.ts`; no imports, erasable syntax only):
  - `NOTE_TYPES = ['event', 'learn', 'next'] as const`
  - `NOTE_KINDS = ['party', 'work', 'family', 'outing', 'personal', 'dev'] as const`
  - `MAX_NOTE_TEXT = 500`, `MAX_GOAL_TEXT = 200`, `MAX_GOALS_PER_YEAR = 20`, `MIN_YEAR = 2000`, `MAX_YEAR = 2100`
- MCP error strings are built from these constants, and the resulting text is unchanged.

- [ ] **Step 1: Write the failing test** `backend/src/domain.contract.test.ts`:

```ts
import * as backend from './domain'
import * as frontend from '../../frontend/src/domain'

it('frontend and backend agree on every domain constant', () => {
  expect(Object.keys(frontend).sort()).toEqual(Object.keys(backend).sort())
  expect({ ...frontend }).toEqual({ ...backend })
})
```

- [ ] **Step 2: Run** `(cd backend && npx vitest run src/domain.contract.test.ts)`. Expected: FAIL, modules not found.
- [ ] **Step 3: Create both `domain.ts` files.** Point every importer at them and delete the old definitions. No re-exports.
- [ ] **Step 4: Run** the full suites, `knip` and `tsc` on both sides. Expected: PASS. knip must not flag `domain.ts`. Add `src/domain.contract.test.ts` to `backend/knip.json` `entry` only if knip reports it.
- [ ] **Step 5: Verify** `rg -n "\b(500|200|2000|2100)\b" frontend/src backend/src -g '!*test*' -g '!domain.ts'`. Expected: no domain-limit hits; HTTP status codes may remain.
- [ ] **Step 6: Commit** `One domain constants module per side, with a contract test`

### Task P5: CI covers e2e types, lint and formatting; emulator URL from env

Closes C18 and C14. Size S.

**Files:**

- Create: `e2e/tsconfig.json`, `e2e/eslint.config.mjs`
- Modify:
  - `e2e/package.json`: scripts `typecheck`, `lint`; devDependencies `typescript`, `typescript-eslint`, `@eslint/js`, `eslint` at the frontend's versions
  - `.github/workflows/ci.yml`: e2e job steps, plus `npm run format:check` in the frontend and backend jobs
  - `frontend/src/firebase.ts:14`, `frontend/.env.e2e`, `frontend/.env.example`

**Interfaces:**

- Produces: `VITE_AUTH_EMULATOR_URL`, read in `firebase.ts`. `.env.example` and `.env.e2e` set it to `http://localhost:9099`.

- [ ] **Step 1: Write the failing check.** Add `e2e/tsconfig.json` (`strict`, `module`/`moduleResolution` `nodenext`, `types: ["node"]`, `noEmit`) and run `(cd e2e && npx tsc --noEmit)`. Expected: PASS today; the audit ran it ad hoc with the same flags. Then add the CI steps. A deliberately wrong type in a scratch copy must fail the step; check this locally and do not commit it.
- [ ] **Step 2: Replace the `!` assertions** in `e2e/tests/multiline.spec.ts:31-55` and `e2e/tests/month.spec.ts:125-157` with a fixture `boxOf(locator): Promise<{ x: number; y: number; width: number; height: number }>` in `e2e/fixtures/rows.ts`. It throws `Error('No bounding box for <locator>')` when Playwright returns `null`.
- [ ] **Step 3: Frontend test first** in a new `frontend/src/firebase.test.ts`: `it('connects the Auth emulator at VITE_AUTH_EMULATOR_URL')` mocks `firebase/auth`, stubs the env to `http://localhost:19099`, and expects `connectAuthEmulator` to be called with that URL. Run → FAIL. Implement the read in `firebase.ts` → PASS.
- [ ] **Step 4: Run** all checks plus `(cd e2e && npm run typecheck && npm run lint)`. Expected: PASS.
- [ ] **Step 5: Commit** `CI: type-check and lint e2e, check formatting; Auth emulator URL from env`

### Task P6: Small dedup and dead code

Closes C6, C8, C9, C10, C13, C16, C17. Size M. Pixels must not change: compare before and after screenshots of month, goals and login at both widths.

**Files:**

- Create:
  - `frontend/src/components/AgentBadge.tsx`
  - `frontend/src/components/SwipeRow.tsx`: the `<li>` shell, `SwipeDeleteLayer`, swipe handlers and the translate
  - `frontend/src/components/LoadErrorAlert.tsx`: props `{ message: string; onRetry: () => void }`
  - `frontend/src/components/ErrorAlert.tsx`: props `{ message: string }`
  - `backend/src/routes/http.ts`: `internalError(res, message, err)`
  - `backend/src/middleware/bearerToken.ts`: `bearerToken(req: Request): string | undefined`
- Modify: `NoteRow.tsx`, `GoalRow.tsx`, `MonthPage.tsx:195-221`, `GoalsPanel.tsx:40-58,63,109`, `routes/reviews.ts:10-13`, `routes/goals.ts:19-22`, `middleware/auth.ts:18`, `middleware/apiToken.ts:26`, `frontend/src/index.css:3-13`, `frontend/src/pages/LoginPage.tsx:11-17`, `frontend/src/firebase.ts`
- Test: `bearerToken.test.ts`, `AgentBadge`/`SwipeRow` covered by existing `NoteRow.test.tsx` and `GoalsPanel.test.tsx`, `LoginPage.test.tsx`

**Interfaces:**

- Produces `signIn(): Promise<void>` in `frontend/src/firebase.ts`. It picks email/password when `VITE_E2E === 'true'`, else the Google popup. `LoginPage` calls only `signIn`.

- [ ] **Step 1: Write the failing tests.**
  - `bearerToken.test.ts`:
    - `'reads the token after "Bearer "'` → `'abc'`;
    - `'returns undefined without the header'`;
    - `'returns undefined for a Basic header'`.
  - `LoginPage.test.tsx`: `'calls signIn when the button is pressed'`. Mock `../firebase` `signIn`; the existing e2e-mode test moves to `firebase.test.ts` as `'signs in with the e2e user when VITE_E2E is true'`.
- [ ] **Step 2: Run them.** Expected: FAIL, modules or exports missing.
- [ ] **Step 3: Extract** each component and helper and replace both call sites.
  - `index.css`: keep only `@import 'tailwindcss';` plus a `@theme { --font-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }` with the stack unchanged. Tailwind preflight already sets `box-sizing` and the body margin.
  - Remove the empty fragment in `GoalsPanel.tsx`.
- [ ] **Step 4: Run** all checks. Then take screenshots before and after with the audit's Playwright script. Expected: suites PASS and an identical pixel diff (`npx playwright` `toHaveScreenshot` with `maxDiffPixels: 0` in a throwaway spec, not committed).
- [ ] **Step 5: Commit** `Extract shared row, badge, alert, error and token helpers; drop dead CSS`

### Task P7: Split the MCP server by resource

Part of C4 and C19. Size M.

**Files:**

- Create:
  - `backend/src/mcp/toolResult.ts`: `text`, `toolError`, `limited`
  - `backend/src/mcp/noteTools.ts`: `registerNoteTools(server: McpServer, limiter: RateLimiter): void`
  - `backend/src/mcp/goalTools.ts`: `registerGoalTools(server: McpServer, limiter: RateLimiter): void`
  - `backend/src/mcp/noteTools.test.ts`, `backend/src/mcp/goalTools.test.ts`: the matching `describe` blocks moved out of `server.test.ts`
- Modify: `backend/src/mcp/server.ts` keeps `createMcpRequestHandler` and a `createOwletMcpServer` of under 15 lines

- [ ] **Step 1: Characterization test first** in `server.test.ts`: `it('lists the same eight tools with unchanged schemas and annotations')`. Snapshot `tools/list` (`toMatchInlineSnapshot`). Run → PASS on main; commit it alone so later diffs show any schema drift.
- [ ] **Step 2: Move the code.** No logic edits.
- [ ] **Step 3: Run** `(cd backend && npm test)`. Expected: PASS, snapshot unchanged. Each new file is under 200 lines and each function under 40, excluding the `registerTool` option literals.
- [ ] **Step 4: Commit** `Split the MCP server into note and goal tool modules`

### Task P8: Slim MonthPage

Part of C4 and C19. Size M.

**Files:**

- Create:
  - `frontend/src/noteUpdate.ts`: `buildNoteUpdate(editing: Note, input: { type: NoteType; text: string; kind: NoteKind | null; month: YearMonth }, month: YearMonth): NoteUpdate | null`, which returns `null` when nothing changed
  - `frontend/src/useNotice.ts`: `useNotice(ms: number): { notice: string | null; show: (message: string) => void; clear: () => void }`
  - `frontend/src/components/MonthAlerts.tsx`: load error, refresh error and error, using P6's `LoadErrorAlert`/`ErrorAlert`
  - `frontend/src/components/BottomToast.tsx`: the fixed `role="status"` region, children rendered as the pill
  - `frontend/src/noteUpdate.test.ts`, `frontend/src/useNotice.test.ts`
- Modify: `frontend/src/pages/MonthPage.tsx`. Target: `MonthPage` under 150 lines, no function over 40 except the JSX return. Result on 2026-12-30: `MonthPage` went from 241 to 217 lines (131 → 115 before the JSX return, 110 → 102 in it), and every inner function is under 40; t16 accepted this, and the remaining size is outside P8.
- Split: `MonthPage.test.tsx` (1421 lines) into `MonthPage.test.tsx` (render, navigation), `MonthPage.edit.test.tsx` and `MonthPage.add.test.tsx`, moving `describe` blocks unchanged.

- [ ] **Step 1: Write the failing tests.**
  - `buildNoteUpdate`:
    - `'returns null when nothing changed'`;
    - `'sends only the changed text'` → `{ text: 'New' }`;
    - `'sends kind null when a kind is cleared'`;
    - `'adds moveTo when the month differs'`.
  - `useNotice` with fake timers:
    - `'clears the notice after the given ms'`;
    - `'a second show restarts the timer'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement and wire into MonthPage.** **Step 4: Run** all checks → PASS with no expectation edited.
- [ ] **Step 5: Commit** `Extract MonthPage alerts, toast, notice and update building`

### Task P9: Shared write tracking and pending delete for both stores

Closes C5 and the rest of C4/C19. Size L. Split into two commits; one PR or two, the reviewer's choice.

**Files:**

- Create:
  - `frontend/src/versionClock.ts`: `createVersionClock(): { now(): number; stamp(id: string): number; isNewest(id: string, version: number): boolean; begin(id: string): Write; retract(id: string, write: Write): void; observe(id: string, version: number): void }`, with `export interface Write { version: number; previous: number | undefined }`. `observe` was added on 2026-12-30 (decided by t16): the notes store's refresh records the version it saw (`versions.set(id, since)`), and `stamp` would take a newer one
  - `frontend/src/pendingDelete.ts`: `export const UNDO_MS = 5000` and `createPendingDelete<T extends { id: string }>(options: { flush: (item: T) => Promise<void>; onChange: (item: T | null) => void }): { start(item: T): void; cancel(): T | null; flush(): Promise<void>; isPending(id: string): boolean; replace(item: T): void }`. `replace` was added on 2026-12-30 (decided by t16): a notes refresh swaps in a newer copy of the note waiting to be deleted, keeping its timer, and `start` would flush it
  - `frontend/src/versionClock.test.ts`, `frontend/src/pendingDelete.test.ts`
- Modify: `frontend/src/notesStore.ts` (`stamp`/`begin`/`newest`/`retract`/`pending`), `frontend/src/goalsStore.ts` (`touch`/`untouchedSince`/`pending`). Goals uses `isNewest` where it used `untouchedSince`, and `stamp` where it used `touch`.

- [ ] **Step 1: Write the failing tests.**
  - `versionClock`:
    - `'a later stamp makes an earlier version stale'` → `isNewest('a', v1) === false` after `stamp('a')`;
    - `'an id never stamped is newest for any version'`;
    - `'retract restores the previous version'`;
    - `'retract does nothing when a newer write exists'`.
  - `pendingDelete` with fake timers:
    - `'flushes the item after 5000 ms'`;
    - `'cancel returns the item and never flushes it'`;
    - `'starting a second delete flushes the first at once'`;
    - `'isPending is true only for the pending id'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement both modules; commit.**
- [ ] **Step 4: Move both stores onto them**, deleting the local copies. Run `notesStore.test.ts`, `notesStore.model.test.ts` (the randomized model test is the safety net), `useYearGoals.test.tsx`, `notesAcrossMonths.test.tsx`, `goalsAcrossViews.test.tsx` and e2e `races.spec.ts`. Expected: PASS with no expectation edited.
- [ ] **Step 5: Verify** that `createMonthNotesStore` and `createYearGoalsStore` each shrink by at least 40 lines, and that `rg -n "UNDO_MS = " frontend/src` has exactly one hit. Result on 2026-12-30: `createMonthNotesStore` 316 → 282 lines and `createYearGoalsStore` 184 → 167, short of 40; t16 accepted this, and the remaining size is outside P9.
- [ ] **Step 6: Commit** `Stores share one version clock and one pending-delete`

---

## Optional PRs (change behaviour; each needs approval)

### Task O1 (OPTIONAL): Save and add failures shown where the user is, with Retry

Closes U1 and D6. Size M. Depends on P2; easier after P8.

**Decision taken here (Q6):** errors go in the bottom toast region and stay until Retry, Dismiss, the next successful write, or leaving the month. They do not auto-hide.

**Files:**

- Modify:
  - `frontend/src/notesStore.ts`: state `error: string | null` becomes `failure: { message: string; retry: (() => Promise<void>) | null } | null`
  - `frontend/src/goalsStore.ts`: same
  - `MonthPage.tsx` / `BottomToast.tsx`, `GoalsPanel.tsx`
- Test: `notesStore.test.ts`, `useYearGoals.test.tsx`, `MonthPage.edit.test.tsx`, `GoalsPanel.test.tsx`
- Update expectations: tests asserting `Could not save: API error: 500` (`MonthPage.test.tsx`, `notesAcrossMonths.test.tsx`, `useYearGoals.test.tsx`, `GoalsPanel.test.tsx`)

**Copy:**

- save: "Couldn't save your change. Check your connection." with **Retry**
- add: "Couldn't add the note. Your text is kept." with **Retry**
- delete: "Couldn't delete. The note is back." with no Retry
- 404: keep "the note no longer exists" with no Retry
- goals: the same set with "goal"
- the 409 goals limit: keep its current text

- [ ] **Step 1: Write the failing tests.**
  - `'shows a failed save in the bottom toast with Retry'`: find `role="alert"` inside the fixed region, text as above.
  - `'Retry resends the same update and clears the toast on success'`: `api.updateNote` called twice with equal args.
  - `'offers no Retry when the note no longer exists'`.
  - `'clears the save error when the month changes'` (Review Focus 1).
  - `'keeps the add text after a failed add'` (already true; pin it).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** all checks, then e2e. **Step 5: Screenshots** (`save-error` at both widths). **Step 6: Commit** `Show failed saves in the toast with Retry`

### Task O2 (OPTIONAL): Delete from the note and goal editors

Closes U2. Size S.

**Files:**

- Modify:
  - `frontend/src/components/Button.tsx`: add variant `danger`, `border border-gray-300 bg-white text-red-600`
  - `EditNoteForm.tsx`: new props `onDelete: () => void` and `saving: boolean` (disables Delete note)
  - `MonthPage.tsx`: pass `onDelete` (close the editor, then `handleDelete`)
  - `GoalEditor.tsx`: optional `onDelete`
  - `GoalRow.tsx`
- Test: `EditNoteForm.test.tsx`, `MonthPage.edit.test.tsx`, `GoalsPanel.test.tsx`, e2e `edit.spec.ts`

- [ ] **Step 1: Write the failing tests.**
  - `'shows Delete note in the editor and deletes with Undo'`: the row disappears, then the "Deleted" toast with Undo.
  - `'disables Delete note while the note is saving'` (Review Focus 3).
  - Goal editor: `'Delete goal removes the goal with Undo'`.
- [ ] **Step 2–4:** red, implement, green. The Delete button sits left (`mr-auto`), with Cancel and Save on the right, as in the to-be image. **Step 5: Commit** `Delete from the note and goal editors`

### Task O3 (OPTIONAL): Editor copy and labels

Closes U3, U5 and U8. Size S.

**Files:**

- Modify:
  - `frontend/src/notes.ts`: add `TYPE_LABELS: Record<NoteType, string> = { event: 'Event', learn: 'Learned', next: 'Next step' }`
  - `EditNoteForm.tsx`: chip labels from `TYPE_LABELS`; visible labels "Section" and "Kind" above the chip groups (the groups keep `aria-label`s "Type"/"Kind"); a `<label>` "Month" wrapping the input, replacing `aria-label`; submit "Save note"
  - `AddNoteForm.tsx`: submit "Add event" / "Add learning" / "Add next step", by type
  - `GoalRow.tsx`: `submitLabel` "Save goal"
- Update expectations:
  - `name: 'learn'`/`'next'` in `EditNoteForm.test.tsx`, `MonthPage.test.tsx` (5 sites), e2e `edit.spec.ts:19`, `kinds.spec.ts:36`
  - `'Add note'` in `AddNoteForm.test.tsx`, `MonthPage.test.tsx`, `notesAcrossMonths.test.tsx`, e2e `fixtures/notes.ts`, `multiline.spec.ts`
  - `name: 'Save'` in the 9 files listed by `rg -l "name: 'Save'" frontend/src e2e`

- [ ] **Step 1: Failing tests:**
  - `'labels the section chips Event, Learned and Next step'`;
  - `'labels the month field Month visibly'` (`getByLabelText('Month')` resolves to the input inside a `<label>` whose text is visible);
  - `'names the add button after the section'`.
- [ ] **Step 2–4:** red, implement, green, e2e. **Step 5: Commit** `Editor copy: section names on chips, visible labels, action-named buttons`

### Task O4 (OPTIONAL): Login screen

Closes U4, U11 and U12. Size S.

**Files:**

- Modify:
  - `frontend/src/pages/LoginPage.tsx`: no card or tagline; `<Button variant="primary" type="button">Sign in with Google</Button>`; error `<p role="alert">` with the copy "Couldn't sign in. Try again, or check that this Google account is allowed."
  - `frontend/src/App.tsx:81`: render `<AuthPending />` (header-height blank bar plus `ListSkeleton`) instead of `null`
- Create: `frontend/src/components/AuthPending.tsx`
- Test: `LoginPage.test.tsx` (update the "shows an error message" expectation), `App.test.tsx`

- [ ] **Step 1: Failing tests:**
  - `'announces a failed sign-in as an alert'` → `getByRole('alert')` with the copy above;
  - `'shows a loading skeleton while auth resolves'` → `getByRole('status', { name: 'Loading' })` before `onAuthStateChanged` fires.
- [ ] **Step 2–4.** **Step 5: Commit** `Login: one primary action, announced error, skeleton while auth resolves`

### Task O5 (OPTIONAL): Visual consistency

Closes U6, U7, U9, U10, U13, U14, U15 and C7. Size M.

**Files:**

- Modify:
  - `GoalsPanel.tsx`: pending delete uses P8's `BottomToast` with the text "Deleted"; heading `text-sm font-semibold text-gray-700` with the text "N goals" / "No goals yet"
  - `Button.tsx`: `disabled:text-gray-600`; focus token `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600` added to `Button`, `ChipGroup`, `AddRowButton`, `PageHeader` arrows, `RowDeleteButton`, `NoteRow`/`GoalRow` (replacing `outline-blue-500`) and `ViewTabs`
  - `PageHeader.tsx:26`: `bg-white` without `/95 backdrop-blur`
  - `GoalsPage.tsx`: the Sign out button, sharing a `SignOutButton` component with `MonthPage`
  - `GoalEditor.tsx`: renders `NoteTextField` with new props `max: number` and `counterFrom: number`; border becomes `gray-300`
- Update expectations: `'Goal deleted'` (`GoalsPanel.test.tsx`, e2e `goals.spec.ts`), `'goals for 20'` / `'No goals for'` (`GoalsPanel.test.tsx`)

- [ ] **Step 1: Failing tests:**
  - `'shows the goal Undo in the bottom toast'`;
  - `'headings read "3 goals" and "No goals yet"'`;
  - `'GoalsPage has Sign out'`;
  - `'ignores Escape while composing'` and `'⌘↩ submits a goal'` (Review Focus 5) on the merged editor.
- [ ] **Step 2–4.** **Step 5: Screenshots** for goals, the undo toast and focus at both widths. **Step 6: Commit** `One undo toast, heading style and focus ring; solid header; Sign out on goals`

### Task O6 (OPTIONAL): Backend config and logging

Closes C12 and the log finding. Size S.

**Files:** `backend/src/app.ts:14`, `backend/src/index.ts`, `backend/src/middleware/auth.ts:30-34`; tests in `app.test.ts`, `auth.test.ts`

- [ ] **Step 1: Failing tests:**
  - `'refuses to start without FRONTEND_URL'` → `createApp()` throws `'FRONTEND_URL is not set'`;
  - `'logs the uid, not the email, of a rejected sign-in'` → the `console.warn` args contain `uid` and no `email` key.
- [ ] **Step 2: Confirm** `FRONTEND_URL` is set in `backend.yml` deploy env before merging; read the workflow and record the line.
- [ ] **Step 3–4.** **Step 5: Commit** `Backend: fail fast without FRONTEND_URL; log uid only for rejected sign-ins`

### Task O7 (OPTIONAL, gated on Q1): Retire the `hobby` kind

Closes C11. Size S if no stored `hobby` remains, M with a migration.

- [ ] **Step 1 (user runs it, read-only):** count notes whose `kind == 'hobby'` across `reviews/*/notes` with a collection-group query, using their own credentials. The plan does not run it against production.
- [ ] **Step 2a (count 0):** failing test `storedDocs.test.ts` → `'rejects the unknown kind hobby'`. Remove `KIND_RENAMES` and the `('hobby' is now 'personal')` suffix in `mcp/server.ts:33`. Update the MCP error-text test.
- [ ] **Step 2b (count > 0):** a one-off `backend/scripts/migrate-hobby-kind.ts` that the user runs once with `--dry-run` first, then without. Then Step 2a. Delete the script in the same PR after the run.

---

## Order and dependencies

| Order | PR                           | Depends on                              |
| ----- | ---------------------------- | --------------------------------------- |
| 1     | P1 docs                      | —                                       |
| 2     | P2 typed errors              | —                                       |
| 3     | P4 constants                 | —                                       |
| 4     | P3 parse docs                | P4 (uses `NOTE_TYPES` from `domain.ts`) |
| 5     | P5 CI                        | —                                       |
| 6     | P6 dedup                     | —                                       |
| 7     | P7 MCP split                 | P4                                      |
| 8     | P8 MonthPage                 | P6 (`LoadErrorAlert`, `ErrorAlert`)     |
| 9     | P9 stores                    | P2                                      |
| opt   | O3 copy, O2 delete, O4 login | — (O2 after P8 if both approved)        |
| opt   | O1 errors with Retry         | P2, P8, P9                              |
| opt   | O5 consistency               | P8 (`BottomToast`), P6                  |
| opt   | O6 backend config            | —                                       |
| opt   | O7 hobby                     | Q1 answer, P3                           |

## Risks

- **P9** touches the concurrency core. The randomized `notesStore.model.test.ts` and e2e `races.spec.ts` must pass unchanged; if either needs an edited expectation, stop and report.
- **P3** turns a malformed doc's `TypeError` into a named error. Both are 500s, but if production holds docs without `createdAt`, those months already fail today. P3 makes that visible in the logs.
- **P6** font stack: moving it into `@theme` must leave the stack identical; the pixel diff in Step 4 guards this.
- **O1** changes the store state shape (`error` → `failure`), touching every consumer. Do it after P9 so it lands on the smaller stores.
- **O5's** merged editor changes the goal editor border from blue-300 to gray-300. The to-be image shows it.

## Out of scope

- **Validating API response bodies on the frontend.** The backend is first-party and typed in the same repo, so this would duplicate P3's schemas. Revisit if the API gets other clients.
- **A global (Firestore-backed) rate limit.** P1 documents the real per-instance limit instead. Build it only if Q4 is answered "global".
- **Dark mode, an account menu, or changing the desktop goals width (Q3).**
- **Splitting test files beyond those named in P8.** `server.test.ts` splits in P7.
