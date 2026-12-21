# Yearly Goals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: approved 2026-12-21** with the recommended option for every decision D1–D12,
> including the revised D7. Planned against `origin/main` at
> `0290a9b7330f8fd4e8f8e2902ef797c7e7b4278c`.

**Goal:** The owner can keep a short list of goals for each year (for example "2027 goals"). The list shows at the top of every month of that year, where the owner can add, edit and delete goals. Muse can do the same over the existing `/mcp` server.

**Architecture:** Goals live in a new Firestore subcollection, `years/{YYYY}/goals/{id}`. It mirrors `reviews/{YYYY-MM}/notes/{id}`, is read and written only by the backend through the Admin SDK, and needs no rules or index change. A new service (`services/goals.ts`) and input parser (`services/goalInput.ts`) are shared by a new REST router (`/api/years/:year/goals`) and four new MCP tools on the existing `/mcp` server. In the frontend, a self-contained `GoalsPanel` with its own `useYearGoals(year)` hook goes above "Events" on `MonthPage`.

**Tech Stack:** Node 26 / Express 4 / firebase-admin 14 / `@modelcontextprotocol/server` 2.4.0 + zod 4 (backend, vitest, emulator tests). React 18 / Vite 6 / Tailwind 4 (frontend, vitest + Testing Library). Playwright + Firebase emulators (e2e).

**Spec:** This document is also the design (§1–§9 below). There is no separate spec file. If the owner approves it, the builder may copy §1–§6 to `docs/superpowers/specs/2026-12-21-yearly-goals-design.md`.

---

## What exists today (read from the code at 0290a9b)

- **One owner, no per-user data.** Access is controlled by `ALLOWED_EMAILS` (`backend/src/middleware/auth.ts`), and all data is global: `reviews/{YYYY-MM}` holds `{year, month, updatedAt}`, and `reviews/{YYYY-MM}/notes/{id}` holds `{type, text, kind?, source: 'app'|'api', createdAt}` (`backend/src/services/reviews.ts`). Goals follow the same model, so "per-user scoping" means "the owner's data", just as notes do.
- **Firestore rules deny every client** (`firestore.rules`: `allow read, write: if false`), and `firestore.indexes.json` is empty. The frontend never touches Firestore. The backend uses the Admin SDK, which bypasses rules.
- **An MCP server already exists.** `backend/src/mcp/server.ts` serves streamable HTTP in stateless mode at `/mcp`, with the SDK pinned to `@modelcontextprotocol/server` 2.4.0. It is guarded by `apiTokenAuth` (`OWLET_API_TOKEN` bearer, at least 43 chars) and has four tools: `list_notes`, `add_note`, `update_note` and `delete_note`. Tool calls share one in-memory limiter of 30 an hour (`app.ts`). Tool errors come back as `isError: true` text. Muse connects to it as a custom connector with the bearer token (see the README "MCP (Muse)" section). Nothing about the transport, auth or hosting needs to change.
- **REST is sign-in only:** `/api/reviews/:year/:month` (GET, plus POST/PATCH/DELETE on `notes`), guarded by `authMiddleware`. Errors look like `{ error: 'Invalid text' }`, and failures are a 500 `{ error: 'Internal error' }`.
- **The frontend has one screen.** `App.tsx` renders `LoginPage` or `MonthPage` (`/YYYY/M`, or `/` for the current month), with ‹ › to move between months. There is **no list of reviews**. `MonthPage` has the Events / Learns / Nexts sections, the fixed bottom `Composer`, swipe-to-delete with a 5-second undo toast, pull to refresh, and refresh on return.
- **Tests:** backend unit tests (`vitest`, with the services mocked), emulator tests (`*.emulator.test.ts` via `npm run test:emulator`), frontend tests (vitest + Testing Library, with `api` mocked) and Playwright e2e (`e2e/tests/*.spec.ts`, with MCP helpers in `e2e/fixtures/mcp.ts`). CI (`ci.yml`) runs all of them on pull requests. **There are no Firestore rules tests.**
- **Deploys** (on push to `main`): `backend.yml` (`backend/**`) goes to Cloud Run, `frontend.yml` (`frontend/**`) goes to Hosting, and `firestore-rules.yml` (rules and indexes files) deploys `firestore`. This feature changes neither rules nor indexes, so that workflow doesn't run.
- **Prior art:** hokita/pigeon (`origin/main` db8753f) uses the same SDK versions and avoids duplicate saves with a `dedupeKey`, where saving again updates the item. Owlet's `add_note` has no dedupe.
- **MCP facts checked 2026-12-21:** the latest spec revision is 2026-07-28, whose core is stateless (no session handshake). SDK v2 (`@modelcontextprotocol/server`) is the stable line. Owlet already runs stateless on v2, so it needs no migration for this feature.

Nothing contradicts the premise: Owlet has no goals today, and "alongside monthly reviews" fits the month screen.

## 1. The feature in the owner's terms

- For any year, the owner keeps a list of goals: short lines such as "Run a half marathon".
- Every month screen of that year shows the year's goals at the top, above Events. From there the owner can add a goal, tap one to edit its text, or delete one (with an undo, as notes have).
- In December, a `Plan {next year} goals →` link under the panel opens January of the next year, where that year's goals can be added (D7). The ‹ › arrows have no forward limit, so any future month can also be reached directly.
- Muse can list, add, change and delete a year's goals. Goals Muse added show the same "agent" badge that notes do.

**Proposed exclusions** (each can be overridden; see the Decisions section):

- No progress tracking, percentages or "achieved" state (D2).
- No link between a goal and particular months or notes.
- No reminders or notifications.
- No manual reordering: goals show in the order they were added (D3).
- No moving a goal to another year. To move one, delete it and add it again (D9).
- No categories, descriptions or extra fields.

## 2. Data model

```
years/{YYYY}                 { year: number, updatedAt: serverTimestamp }       // stamped on add/update, like reviews/{YYYY-MM}
years/{YYYY}/goals/{autoId}  { text: string, source: 'app' | 'api', createdAt: Timestamp }
```

- `YYYY` is 2000–2100, the same range as notes.
- `text` uses the note text rules (`normalizeNoteText`: CRLF→LF, trimmed, runs of blank lines collapsed) and must be **1–200 characters** after normalizing (D4).
- A year holds **at most 20 goals** (D5). The limit is enforced inside the add transaction.
- **Duplicate add** (D6): adding text equal to an existing goal of the same year, compared case-insensitively after normalizing, writes nothing and returns that goal with `status: 'exists'`. The check runs in the same transaction as the count.
- Goals are listed by `orderBy('createdAt', 'asc')`, a single-field index on a subcollection that Firestore creates automatically, so **no composite index** is needed.
- **Rules:** unchanged. The catch-all `match /{document=**} { allow read, write: if false; }` already covers `years/**`.
- `kind`, `type`, `status`, `order` and `description` are **not** stored.

## 3. REST API

The router is mounted at `/api/years`. Every route uses `userAuth` (Firebase sign-in plus `ALLOWED_EMAILS`). The API token is not accepted, matching the notes API.

| Method & path                       | Body       | Success                                       | Errors                                                                                         |
| ----------------------------------- | ---------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `GET /api/years/:year/goals`        | none       | `200 { year, goals: Goal[] }`                 | `400 Invalid year`                                                                             |
| `POST /api/years/:year/goals`       | `{ text }` | `201 Goal` (new) / `200 Goal` (already there) | `400 Invalid year` / `Invalid text`, `409 Too many goals`                                      |
| `PATCH /api/years/:year/goals/:id`  | `{ text }` | `200 Goal`                                    | `400 Invalid year` / `Invalid id` / `Invalid text` / `Nothing to update`, `404 Goal not found` |
| `DELETE /api/years/:year/goals/:id` | none       | `204` (also when the goal is already gone)    | `400 Invalid year` / `Invalid id`                                                              |

`Goal = { id: string, text: string, source: 'app' | 'api', createdAt: ISO string }`. Any other failure returns `500 { error: 'Internal error' }` and logs it, as `routes/reviews.ts` does. `/api/reviews` is unchanged.

## 4. MCP tools (added to the existing `/mcp` server)

| Tool          | Input (zod)                                                               | Output (text)                                | Annotations                                    |
| ------------- | ------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------- |
| `list_goals`  | `year: int`                                                               | `{"year":2027,"goals":[Goal…]}`              | `readOnlyHint: true`                           |
| `add_goal`    | `year: int`, `text: string` ("1–200 characters; one goal per call")       | `{"status":"created"\|"exists","goal":Goal}` | `destructiveHint: false, idempotentHint: true` |
| `update_goal` | `year: int`, `id: string` ("The goal id from list_goals"), `text: string` | `{"year":2027,"goal":Goal}`                  | `destructiveHint: true, idempotentHint: true`  |
| `delete_goal` | `year: int`, `id: string`                                                 | `Deleted goal <id>`                          | `destructiveHint: true, idempotentHint: true`  |

- **Auth, transport, hosting:** the existing setup, unchanged (bearer `OWLET_API_TOKEN`, stateless streamable HTTP on Cloud Run).
- **Rate limit:** the shared 30 calls an hour (D10).
- **Saved as `source: 'api'`.**
- **Tool error copy:**
  - `Invalid year: must be 2000–2100`
  - `Invalid text: must be 1–200 characters`
  - `Invalid id`
  - `Goal not found`
  - `Too many goals: <year> already has 20`
  - plus the existing `Rate limit reached…` and `Internal error`
- **Repeated calls:** a retried `add_goal` with the same text returns `exists` and creates no copy. Calling `update_goal` again with the same text, or `delete_goal` on a goal that's already gone, is harmless.
- **Muse:** once deployed, the connector picks up the new tools from `tools/list`. If Muse caches the list, the owner refreshes the connector. The token stays the same.
- **README:** add the four tools to the MCP table, and change the agent-notes intro ("can list, add and delete notes") to mention goals.

## 5. UI placement: as-is and to-be

Screenshots were taken on 2026-12-21 from the app running locally against the Auth and Firestore emulators (project `demo-owlet-plan`, seeded with seven December 2026 notes). The to-be images are mockups injected into the same running page. Images are in `images/yearly-goals-*.png`.

**As-is: month screen (the only screen that changes)**

![As-is, mobile](images/yearly-goals-asis-month-mobile.png)

**Option A (recommended): goals panel at the top of the month screen.** The panel heading is "🎯 2026 goals". Tapping a goal edits it in place, with Save and Cancel. A "+ Add a goal for 2026" row ends the list, and Hide/Show collapses the panel to one line. Notes and the Composer are unchanged.

![A, mobile](images/yearly-goals-tobe-A-mobile.png) ![A editing](images/yearly-goals-tobe-A-edit-mobile.png) ![A collapsed](images/yearly-goals-tobe-A-collapsed-mobile.png) ![A desktop](images/yearly-goals-tobe-A-desktop.png)

**December, with Option A:** a `Plan 2027 goals →` link under the panel opens January 2027 (D7). This was not mocked up; it is one line of the same blue as the add row.

**Option B: a separate year page** (`/2026`) holding the goals and a grid of the 12 months. The month screen gets a one-line "🎯 2026 goals · 4 — View ›" link.

![B month link](images/yearly-goals-tobe-B-month-mobile.png) ![B year page](images/yearly-goals-tobe-B-year-mobile.png)

**Why A:** the owner asked to see goals _alongside_ the monthly reviews, and Owlet has only the month screen, so A puts them on it with no new route. B adds a route, a page and new navigation, and the goals are one tap away rather than in view. A's cost is vertical space on mobile, which the collapse handles. The collapse state is remembered per device in `localStorage` under `owlet.goalsCollapsed` (D8).

## 6. Migration and compatibility

- Existing data is untouched. The new paths are `years/**` only, so no backfill and no migration are needed.
- Old clients keep working. `/api/reviews` and the four note tools are unchanged. An old frontend just never calls `/api/years`, and an old Muse tool list simply lacks the goal tools.
- Rules and indexes are unchanged, so there's nothing to deploy for Firestore and no deploy order to worry about. The backend must be live before the frontend that calls it, which the PR order below ensures.

## Global Constraints

- Red/green TDD for every task: write the failing test, watch it fail, then make it pass.
- No code comments. Never silence lint or type errors (no `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or rule changes).
- Goal text: `normalizeNoteText`, then 1–200 chars. Year: an integer from 2000 to 2100. At most 20 goals a year. Duplicate = equal after normalizing, compared with `toLocaleLowerCase('en')`.
- REST error strings, exactly: `Invalid year`, `Invalid text`, `Invalid id`, `Nothing to update`, `Goal not found`, `Too many goals`, `Internal error`.
- MCP error copy, exactly as in §4.
- UI copy, exactly:
  - heading `🎯 {year} goals`
  - add row `+ Add a goal for {year}`
  - empty state `No goals for {year} yet`
  - toggles `Hide` / `Show`
  - buttons `Save` / `Cancel`
  - undo row `Goal deleted` + `Undo`
  - December link `Plan {year + 1} goals →`
  - button names `Edit goal "<text>"` / `Delete goal "<text>"`
- Don't change `firestore.rules` or `firestore.indexes.json`.
- No secrets, project IDs or emails in code, docs or commit messages. Work on feature branches. Never push to or merge into `main` without the owner; merging deploys.
- Port 8081 may be held by another project's emulator. Never kill it. Use alternate ports, as this plan's screenshots did (Firestore 8181, hub 4450, logging 4550), or rely on CI.

## Review Focus

1. **A retried `add_goal` from Muse** (same text, different case or extra spaces) creates no second goal and returns `exists`. Pinned in Task 2 (emulator) and Task 4.
2. **The 21st goal** is refused with `409` / `Too many goals`, and nothing is written, including after a concurrent add (the transaction re-reads). Pinned in Task 2.
3. **Navigating months within the same year** keeps the goals panel showing the same data. Moving from Dec 2026 to Jan 2027 shows the 2027 goals or the empty state, never 2026's. Pinned in Task 6.
4. **Deleting a goal and then navigating away before the undo expires** sends the delete, as notes do. It isn't lost and isn't left behind. Pinned in Task 5.
5. **A goal edited by Muse while the page is open** shows the new text after a pull to refresh or a return to the app. Pinned in Task 6 and the e2e in Task 7.

---

## File structure

| File                                                            | Responsibility                                                                                  |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `backend/src/services/noteInput.ts` (modify)                    | export `parseYear(raw: unknown): number \| null`; `parseYearMonth` uses it                      |
| `backend/src/services/goalInput.ts` (new)                       | `MAX_GOAL_TEXT = 200`, `parseGoalText`, `parseGoalUpdate`                                       |
| `backend/src/services/goals.ts` (new)                           | Firestore access: `listGoals`, `addGoal`, `updateGoal`, `deleteGoal`, `MAX_GOALS_PER_YEAR = 20` |
| `backend/src/routes/goals.ts` (new)                             | `createGoalsRouter({ userAuth })`                                                               |
| `backend/src/app.ts` (modify)                                   | mount `/api/years`                                                                              |
| `backend/src/mcp/server.ts` (modify)                            | four goal tools                                                                                 |
| `frontend/src/goals.ts` (new)                                   | `Goal` type, `mergeGoals`                                                                       |
| `frontend/src/api.ts` (modify)                                  | `getGoals`, `addGoal`, `updateGoal`, `deleteGoal`                                               |
| `frontend/src/useYearGoals.ts` (new)                            | load, add, edit and delete with undo, and refresh for one year                                  |
| `frontend/src/components/GoalsPanel.tsx` (new)                  | the panel UI                                                                                    |
| `frontend/src/pages/MonthPage.tsx` (modify)                     | render the panel and wire it into refresh                                                       |
| `e2e/tests/goals.spec.ts` (new), `e2e/fixtures/mcp.ts` (modify) | end-to-end                                                                                      |
| `README.md` (modify)                                            | MCP table and agent-notes intro                                                                 |

## PR 1: backend service and REST (branch `feat/yearly-goals-api`)

### Task 1: Goal input parsing

**Files:** Create `backend/src/services/goalInput.ts` and `goalInput.test.ts`. Modify `noteInput.ts` and `noteInput.test.ts`.

**Interfaces:**

- Produces:
  - `parseYear(raw: unknown): number | null`
  - `parseGoalText(raw: unknown): string | null`
  - `parseGoalUpdate(input: { text?: unknown }): { ok: true; text: string } | { ok: false; error: 'Invalid text' | 'Nothing to update' }`
  - `parseGoalId = parseNoteId` (re-export)
  - `goalKey(text: string): string` (the normalized, lowercased form used for duplicates)

- [ ] **Step 1: Write the failing tests.**
  - `parseYear`: `'2027'` → 2027; `1999`, `2101`, `'2027.5'` and `'x'` → null.
  - `parseGoalText`: `'  Run\r\n'` → `'Run'`; 200 chars ok, 201 chars → null; `''` and `'   '` → null; `5` → null.
  - `parseGoalUpdate({})` → `Nothing to update`; `{ text: '' }` → `Invalid text`.
  - `goalKey(' Read 24 Books ')` → `'read 24 books'`.
  - The existing `parseYearMonth` tests still pass.
- [ ] **Step 2:** Run `cd backend && npx vitest run src/services/goalInput.test.ts src/services/noteInput.test.ts`. Expect FAIL (module not found).
- [ ] **Step 3: Implement.** Extract `parseYear` from `parseYearMonth` in `noteInput.ts` and reuse `normalizeNoteText`.
- [ ] **Step 4:** Run the same command. Expect PASS.
- [ ] **Step 5:** Commit: `feat(backend): parse goal years and text`.

### Task 2: Goals service (Firestore)

**Files:** Create `backend/src/services/goals.ts`, `goals.emulator.test.ts` and `goals.test.ts` (unit tests for `toGoal`).

**Interfaces:**

- Produces:
  - `type GoalSource = 'app' | 'api'`
  - `interface Goal { id: string; text: string; source: GoalSource; createdAt: string }`
  - `MAX_GOALS_PER_YEAR = 20`
  - `listGoals(year: number): Promise<Goal[]>`
  - `addGoal(year: number, input: { text: string; source: GoalSource }): Promise<{ status: 'created' | 'exists'; goal: Goal } | { status: 'full' }>`
  - `updateGoal(year: number, id: string, text: string): Promise<{ status: 'updated'; goal: Goal } | { status: 'not-found' }>`
  - `deleteGoal(year: number, id: string): Promise<void>`

- [ ] **Step 1: Write the failing emulator tests** in `goals.emulator.test.ts`, structured like `reviews.emulator.test.ts`:
  - `addGoal` stores `years/2027/goals/{id}` with `text`, `source` and a Timestamp `createdAt`, and stamps `years/2027` with `{year: 2027, updatedAt}`.
  - `listGoals` returns goals in creation order and only for that year.
  - Adding `'read 24 BOOKS '` after `'Read 24 books'` returns `{status: 'exists', goal: <first>}`, and the year still holds one goal.
  - With 20 goals stored, `addGoal` returns `{status: 'full'}` and the year still holds 20.
  - `updateGoal` changes the text and keeps `source` and `createdAt`. An unknown id returns `not-found` and creates nothing.
  - `deleteGoal` removes the goal, and deleting a missing id resolves.
- [ ] **Step 2:** Run `cd backend && npm run test:emulator -- src/services/goals.emulator.test.ts`, using the alternate ports if 8081 is busy. Expect FAIL.
- [ ] **Step 3: Implement.** `yearRef(year) = collection('years').doc(String(year))`. `addGoal` runs `db.runTransaction`, reading `tx.get(goalsCol.orderBy('createdAt'))` and checking the duplicate (`goalKey`) and then the count before writing the goal and merging the year stamp. `updateGoal` also runs in a transaction. Text-only updates don't apply the duplicate check (D6 is about add).
- [ ] **Step 4:** Run the same command. Expect PASS. Also run `npm test`; expect PASS.
- [ ] **Step 5:** Commit: `feat(backend): store yearly goals in Firestore`.

### Task 3: REST routes

**Files:** Create `backend/src/routes/goals.ts` and `goals.test.ts`. Modify `backend/src/app.ts` and `app.test.ts`.

**Interfaces:** Consumes Tasks 1–2. Produces `createGoalsRouter({ userAuth }: { userAuth: RequestHandler }): Router`, mounted at `/api/years`.

- [ ] **Step 1: Write the failing supertest tests**, with `../services/goals` mocked as in `reviews.test.ts`:
  - Every route is guarded by `userAuth`.
  - `GET /api/years/2027/goals` → `200 {year: 2027, goals}`; `GET /api/years/1999/goals` → `400 {error: 'Invalid year'}`.
  - `POST` with `{text: ' Run '}` → `201` and `addGoal(2027, {text: 'Run', source: 'app'})`; status `exists` → `200`; `full` → `409 {error: 'Too many goals'}`; 201 chars → `400 Invalid text`.
  - `PATCH` with `{}` → `400 Nothing to update`; `not-found` → `404 Goal not found`; ok → `200 goal`.
  - `DELETE` → `204`.
  - A service throw → `500 {error: 'Internal error'}`.
  - In `app.test.ts`, `/api/years/2027/goals` without a token → `401`.
- [ ] **Step 2:** Run `cd backend && npx vitest run src/routes/goals.test.ts src/app.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement** the router, following the shape of `routes/reviews.ts`, and mount it in `createApp`.
- [ ] **Step 4:** Run `cd backend && npm test && npm run lint && npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(backend): REST routes for yearly goals`. Then open PR 1.

## PR 2: MCP tools (branch `feat/yearly-goals-mcp`, after PR 1 merges)

### Task 4: Goal tools on `/mcp`

**Files:** Modify `backend/src/mcp/server.ts`, `server.test.ts`, `README.md`, `e2e/fixtures/mcp.ts`. Create `e2e/tests/goals-mcp.spec.ts`.

**Interfaces:** Consumes Tasks 1–2. Produces the tools `list_goals`, `add_goal`, `update_goal` and `delete_goal`, with the inputs, outputs and annotations given in §4. Produces the e2e helper `addGoalOverMcp(request, { year, text }): Promise<{ status: string; goal: { id: string; text: string } }>`.

- [ ] **Step 1: Write the failing tests** in `server.test.ts`, with `../services/goals` mocked:
  - The tool list now has 8 tools, and their annotations match §4.
  - `add_goal {year: 2027, text: ' Run '}` calls `addGoal(2027, {text: 'Run', source: 'api'})` and returns `{"status":"created",…}`.
  - Status `exists` passes through; `full` → tool error `Too many goals: 2027 already has 20`.
  - `year: 1999` → `Invalid year: must be 2000–2100`.
  - `text` of 201 chars → `Invalid text: must be 1–200 characters`.
  - `update_goal` with `not-found` → `Goal not found`.
  - `delete_goal` → `Deleted goal g1`.
  - Over the rate limit → `Rate limit reached: try again in N seconds`, with no service call.

  In `goals-mcp.spec.ts`: `add_goal` twice with the same text gives `created`, then `exists`, and `list_goals` shows one goal.

- [ ] **Step 2:** Run `cd backend && npx vitest run src/mcp/server.test.ts`. Expect FAIL.
- [ ] **Step 3: Implement** with `registerTool` and the existing `limited()` and `toolError()`. Error copy is as in §4. Update the README's MCP table and intro.
- [ ] **Step 4:** Run `cd backend && npm test && npm run lint`. Expect PASS. Then run the e2e (`cd e2e && npx playwright test goals-mcp`) or rely on CI.
- [ ] **Step 5:** Commit: `feat(mcp): list, add, update and delete yearly goals`. Then open PR 2.

## PR 3: UI (branch `feat/yearly-goals-ui`, after PR 1 is deployed)

### Task 5: Goal client, the `useYearGoals` hook and `GoalsPanel`

**Files:**

- Create `frontend/src/goals.ts`, `goals.test.ts`, `useYearGoals.ts`, `useYearGoals.test.tsx`, `components/GoalsPanel.tsx` and `GoalsPanel.test.tsx`.
- Modify `frontend/src/api.ts` and `api.test.ts`.

**Interfaces:**

- Produces:
  - `interface Goal { id; text; source: 'app' | 'api'; createdAt }`
  - `mergeGoals(current: Goal[], incoming: Goal[]): Goal[]` (by id, sorted by `createdAt`)
  - `api.getGoals(year): Promise<{year; goals: Goal[]}>`
  - `api.addGoal(year, text): Promise<Goal>`
  - `api.updateGoal(year, id, text): Promise<Goal>`
  - `api.deleteGoal(year, id): Promise<void>`
  - `useYearGoals(year: number)` returns `{ goals, loaded, error, pendingDelete: Goal | null, add(text): Promise<void>, save(id, text): void, remove(goal): void, undo(): void, refresh(): void }`
  - `GoalsPanel({ year }: { year: number })` and `GoalsPanelHandle = { refresh(): void }`, exposed through `forwardRef`

- [ ] **Step 1: Write the failing tests:**
  - **API:** paths `/api/years/2027/goals` and `/api/years/2027/goals/g%2F1`, with the right methods and bodies.
  - **`mergeGoals`:** dedupes by id and sorts by `createdAt`.
  - **`useYearGoals`** (api mocked, fake timers):
    - `remove` hides the goal at once and calls `api.deleteGoal` after 5000 ms.
    - `undo` within 5000 ms restores it and sends nothing.
    - Unmounting while a delete is pending sends it immediately.
    - A failed delete puts the goal back and sets an error.
    - `refresh` keeps locally pending deletes hidden.
  - **`GoalsPanel`:**
    - Shows the heading `🎯 2027 goals` and the goals in order. Agent goals have the `agent` badge.
    - With no goals, shows `No goals for 2027 yet` and `+ Add a goal for 2027`.
    - Tapping the add row shows a textarea. Enter or Save calls `add`; the input clears on success and keeps its text on failure.
    - Tapping `Edit goal "Run"` shows the textarea prefilled. Save with changed text calls `save`, Save with unchanged text sends nothing, and Cancel restores the row.
    - The `Delete goal "Run"` button and a swipe left both call `remove`, and the undo row shows `Goal deleted` / `Undo`.
    - `Hide` collapses the panel to `🎯 2027 goals · N` / `Show` and stores `owlet.goalsCollapsed=1`. The panel still renders if `localStorage` throws.
    - A text counter appears from 150 characters, and Save is disabled above 200.
- [ ] **Step 2:** Run `cd frontend && npx vitest run src/goals.test.ts src/api.test.ts src/useYearGoals.test.tsx src/components/GoalsPanel.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement.** Reuse `useAutoGrow` for the textareas. Match the styling of the `NoteRow` card (`rounded-xl bg-white shadow-sm`, rows `min-h-11`). Copy the swipe gesture from `NoteRow`, or extract a shared `useSwipeToDelete` if the copy would be long. Extracting is the builder's call; it's a refactor that keeps the `NoteRow` tests green.
- [ ] **Step 4:** Run the same command, then `npm test && npm run lint && npx tsc --noEmit`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(frontend): goals panel with add, edit and undoable delete`.

### Task 6: Put the panel on the month screen

**Files:** Modify `frontend/src/pages/MonthPage.tsx` and `MonthPage.test.tsx`.

**Interfaces:** Consumes `GoalsPanel` and `GoalsPanelHandle` from Task 5.

- [ ] **Step 1: Write the failing tests:**
  - With the review loaded, the goals panel for `month.year` renders above the `Events` heading (DOM order).
  - A month of 2027 calls `api.getGoals(2027)`.
  - A pull to refresh and a refresh on return both call `api.getGoals` again, as well as `api.getReview`.
  - A goals load failure shows the panel's own `Couldn't load goals` with Retry, and notes still render.
  - In December 2026, a `Plan 2027 goals →` link shows under the panel, and clicking it calls `onNavigate({year: 2027, month: 1})`. November 2026 and January 2027 show no such link.
- [ ] **Step 2:** Run `cd frontend && npx vitest run src/pages/MonthPage.test.tsx`. Expect FAIL.
- [ ] **Step 3: Implement.** Render `<GoalsPanel ref={goalsRef} year={month.year} />` before the sections. `refresh()` also calls `goalsRef.current?.refresh()`. Because `MonthPage` is keyed by month, the panel remounts on navigation; that is accepted. When `month.month === 12`, render the `Plan {year + 1} goals →` button (styled as a link, `min-h-11`) under the panel, calling `onNavigate({ year: month.year + 1, month: 1 })`.
- [ ] **Step 4:** Run `cd frontend && npm test`. Expect PASS.
- [ ] **Step 5:** Commit: `feat(frontend): show the year's goals on the month screen`.

### Task 7: End-to-end

**Files:** Create `e2e/tests/goals.spec.ts`.

- [ ] **Step 1: Write the specs:**
  - Sign in, then go to `/2027/1`. Add "Run a half marathon"; it shows, and it's still there after a reload.
  - Edit it to "Run a full marathon".
  - Delete it, press Undo, and it's back. Delete it again and wait 6 s; after a reload it's gone.
  - Navigate to `/2026/12`: no 2027 goal shows. Click `Plan 2027 goals →`: the URL is `/2027/1` and the 2027 goal shows.
  - `addGoalOverMcp(2027, 'Read 24 books')` followed by a pull to refresh (or a reload) shows it with the `agent` badge.
- [ ] **Step 2:** Run `cd e2e && npx playwright test goals`. Expect FAIL before Tasks 5–6 are in, PASS after.
- [ ] **Step 3: Visual check** at 390 px and 900 px against `images/yearly-goals-tobe-A-*.png`.
- [ ] **Step 4:** Commit: `test(e2e): yearly goals in the app and over MCP`. Then open PR 3.

## 7. Test plan summary

| Layer            | Where                                                                                                | What                                                                                                                      |
| ---------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Backend unit     | `goalInput.test.ts`, `goals.test.ts`, `routes/goals.test.ts`, `app.test.ts`                          | parsing, `toGoal`, status codes, auth guard                                                                               |
| Backend emulator | `goals.emulator.test.ts`                                                                             | stored shape, order, duplicates, the 20-goal limit, transactions                                                          |
| MCP              | `mcp/server.test.ts` (real MCP client over HTTP) and `e2e/tests/goals-mcp.spec.ts`                   | tool list and annotations, copy, dedupe, rate limit                                                                       |
| Frontend         | `goals.test.ts`, `api.test.ts`, `useYearGoals.test.tsx`, `GoalsPanel.test.tsx`, `MonthPage.test.tsx` | UI, undo, refresh, collapse                                                                                               |
| E2E              | `e2e/tests/goals.spec.ts`                                                                            | the full flow against the emulators                                                                                       |
| Security rules   | none new                                                                                             | Rules are unchanged and deny all, and the backend uses the Admin SDK. A rules test would only re-test the catch-all (D11) |

## 8. Rollout

1. **PR 1 (backend + REST)** merges and `backend.yml` deploys it. Watch it with `gh run watch` on the "Deploy Backend" run.
   - **Verify:** `GET /health` → `{ok: true}`. The app still loads December's notes. `GET /api/years/2027/goals` without a token → `401`. No Firestore workflow runs.
2. **PR 2 (MCP)** merges and `backend.yml` deploys it.
   - **Verify:** in Muse, refresh the connector, then call `list_goals 2027` (empty), `add_goal` (`created`), the same `add_goal` again (`exists`), and `delete_goal` (Muse asks first).
3. **PR 3 (UI + e2e)** merges and `frontend.yml` deploys it.
   - **Verify on the phone:** the panel is on December 2026 and on January 2027. Add, edit, and delete with undo all work, and the goal Muse added shows the agent badge.
4. **Rollback:**
   - Revert the PR on `main`, which redeploys the previous code. Data under `years/` is left in place and is harmless.
   - For an urgent backend rollback, the owner can send Cloud Run traffic back to the previous revision. The frontend can be rolled back from Firebase Hosting's release history.
   - There's nothing to roll back in Firestore rules or indexes.

## Decisions needing approval

Each decision lists the recommended option first.

| #   | Decision                       | Options (recommended first)                                                                                                                                                                                                                                           | Trade-off                                                                                                                                                                                                                                                                               |
| --- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Where goals show               | **A: panel at the top of each month** / B: separate `/YYYY` year page linked from the month / both                                                                                                                                                                    | A keeps goals in view with no new page. B is tidier on mobile but a tap away, and adds a route.                                                                                                                                                                                         |
| D2  | Goal fields                    | **Text only** / text + "achieved" checkbox / text + longer description                                                                                                                                                                                                | An "achieved" checkbox would be cheap to add later (a boolean field, one more tool argument).                                                                                                                                                                                           |
| D3  | Order                          | **Order added** / manual reorder (an `order` field, a drag UI, a `move_goal` tool)                                                                                                                                                                                    | Reordering is the biggest UI cost.                                                                                                                                                                                                                                                      |
| D4  | Text length                    | **1–200 chars, line breaks allowed** / 1–500 like notes / one line only                                                                                                                                                                                               | Goals are short; 200 keeps the panel compact.                                                                                                                                                                                                                                           |
| D5  | Goals per year                 | **At most 20** / no limit / 10                                                                                                                                                                                                                                        | A cap protects the panel and Muse loops.                                                                                                                                                                                                                                                |
| D6  | Duplicate add                  | **Same text in the same year returns the existing goal** / a `dedupeKey` argument (pigeon style) / no check (like notes)                                                                                                                                              | Text matching needs nothing from Muse; a dedupeKey is more exact but Muse must send one.                                                                                                                                                                                                |
| D7  | Planning next year in December | **In December, show a `Plan {next year} goals →` link under the panel that opens January of next year** / a ‹ › year switcher inside the panel, so any year's goals can be edited without leaving the month / no special case (press › to reach January, or ask Muse) | The owner's own example is "2027 goals", and goals are usually set in December. › already reaches January (there's no forward limit), but that isn't obvious. The link is one line of UI with no new state. The switcher is more general but adds state and a second year to the panel. |
| D8  | Panel collapse                 | **Collapsible, remembered per device, open by default** / always open / collapsed by default                                                                                                                                                                          |                                                                                                                                                                                                                                                                                         |
| D9  | Move a goal to another year    | **No (delete and re-add)** / a `moveTo: {year}` like notes                                                                                                                                                                                                            |                                                                                                                                                                                                                                                                                         |
| D10 | Rate limit                     | **Share the existing 30 an hour** / a separate limit for goals                                                                                                                                                                                                        | Planning a year with Muse is about 5–10 calls.                                                                                                                                                                                                                                          |
| D11 | Rules tests                    | **None (rules unchanged, deny-all)** / add `@firebase/rules-unit-testing` with a deny test for `years/**`                                                                                                                                                             | The rules test adds a dependency to re-test an unchanged catch-all.                                                                                                                                                                                                                     |
| D12 | Delete in the app              | **Undo row (5 s), like notes** / confirm dialog                                                                                                                                                                                                                       | Undo matches the app; a confirm dialog is simpler.                                                                                                                                                                                                                                      |
