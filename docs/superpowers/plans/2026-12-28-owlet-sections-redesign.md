# owlet "Sections own their input" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Events, Learned and Next steps sit side by side on desktop and stacked on phones. Each section has its own add row, and yearly goals move to their own tab.

**Architecture:** Four PRs, each revertable on its own, with no backend, Firestore or MCP change. The month screen (`frontend/src/pages/MonthPage.tsx`) loses the goals block (step 2) and the fixed `Composer` (step 3). It gains per-section add rows (step 3) and a three-column grid (step 4).

**Tech Stack:** React 18, Vite, TypeScript, Tailwind CSS 4, lucide-react, Vitest + Testing Library, Playwright against the Firebase emulators.

**Spec:** the approved redesign page "owlet redesign: Sections own their input" (https://claude.ai/artifact/4AmG9Ad8YDpRscCEMcGX7w, approved 2026-12-28). The direction is "Sections own their input"; the alternative "Month journal" was not chosen.

## State on 2026-12-28 and what changed since the page

The page's as-is screenshots come from `df4a7ab` (2026-12-27). UI PRs #54 to #58 merged after that; origin/main is `e6ec92a`. This plan starts from `e6ec92a`. It keeps those PRs' decisions and drops the plan items they already delivered.

| Page item                                        | On origin/main `e6ec92a`                                                                                                         | This plan                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Step 1: add lucide-react                         | Done in #55 (`frontend/package.json`, `components/kindIcons.ts`)                                                                 | Dropped                                               |
| Step 1: one Button for Composer and GoalEditor   | Done in #57 (`components/Button.tsx`)                                                                                            | Dropped                                               |
| Step 1: kinds as icon plus label                 | Composer kind chips: done in #55 (`Composer.tsx:178-200`). Note rows: icon only, with a `role="img"` label (`NoteRow.tsx:47-55`) | Step 1 does the note rows only                        |
| "One icon set replaces emoji and Unicode glyphs" | Emoji are gone (#55). One glyph is left: `·` in the collapsed goals header (`GoalsPanel.tsx:53`)                                 | Step 2 removes it with the collapse control           |
| Section headings "Events / Learned / Next"       | #56 named them "Events / Learned / Next steps" (`MonthPage.tsx:28-32`)                                                           | Keep "Next steps" (#56)                               |
| Card style in the mocks (1px border)             | Cards use `rounded-lg bg-white shadow-sm` (#53, one radius)                                                                      | Keep main's card style                                |
| One filled primary                               | #57: one enabled filled button at a time (`MonthPage.test.tsx` "leaves Add goal as the only enabled main button…")               | Step 3 keeps it: one add row or editor open at a time |
| Reduced motion                                   | #58                                                                                                                              | Keep: new animations get `motion-reduce:`             |

Other differences from the page:

- **Account icon at top right (mocks):** no step on the page covers it. Sign out stays a text button at the end of the month screen. It is not built unless asked.
- **Counts next to section headings ("Events 4", mocks):** not in the page's step table. Step 4 adds them with the source line, because both state facts about the month.

## Global Constraints

- No backend, Firestore, firestore.rules or MCP change. Month URLs stay `/:year/:month`.
- Swipe to delete with Undo, pull to refresh and refresh on return keep working.
- Note types (`event | learn | next`) and kinds (`party | work | family | outing | personal | dev`) stay as data. Kind applies to events only.
- Blue (`blue-600`) is the only accent. One radius (`rounded-lg`, plus `rounded-full` for pills). Icons come from lucide-react only.
- Tap targets are at least 44px (`min-h-11`).
- No code comments, no lint suppression, no type escapes (user CLAUDE.md).
- TDD: a failing test before each production change.
- Each PR includes as-is and to-be screenshots (1280×800 and 390×844), side by side, from a local emulator build with fake data. It also includes the full check run: frontend and backend lint, `tsc --noEmit`, knip, unit tests, backend emulator tests, e2e, `npm run build`.

## Review Focus

1. **Multi-line notes:** the kind line (step 1) and the inline editor (step 3) keep line breaks (`whitespace-pre-wrap`) and the auto-growing box (`useAutoGrow`).
2. **A save in flight while the user opens another section's add row** (races.spec): the open row keeps its draft, and the note lands in its own section.
3. **Editing a note's type:** it moves to another section when saved, and the editor closes without losing focus order.
4. **Phone keyboard:** the inline add row stays visible above the keyboard, now that the fixed composer and `useKeyboardInset` padding are gone.
5. **Back and forward between the month tab and the goals tab:** each restores the right tab and year (step 2).

---

## Step 1 (PR 1): Kind shown as icon plus label on note rows

Branch `feat/redesign-icons`. This PR also adds this plan.

### Task 1.1: NoteRow shows the kind under the note text

**Files:**

- Modify: `frontend/src/components/NoteRow.tsx:18-55`
- Test: `frontend/src/components/NoteRow.test.tsx` (`describe('kinds')`)
- Modify: `e2e/tests/kinds.spec.ts` (kind assertions on rows use `getByRole('img', …)`)

**Interfaces:**

- Produces: the note row's edit button carries the kind label as its accessible description (`aria-describedby`). Its accessible name stays `Edit "<text>"`, which every e2e spec uses.

- [ ] **Step 1: Write the failing tests** in `NoteRow.test.tsx`, replacing the icon-only tests:
  - `shows the kind as icon and label under an event's text`: for `kind: 'party'` and text `Team dinner`, the edit button has accessible description `Party`, contains an `svg`, and its `textContent` is `Team dinnerParty`. No `img` role is named `Party`.
  - `keeps a multi-line event's text whole above the kind`: text `Trip\n- day 1` with `kind: 'outing'` gives `textContent` `Trip\n- day 1Outing`.
  - `it.each` over all six kinds: the description equals `KINDS[kind].label`.
  - Keep `shows the text alone without a kind` (no description) and `shows no kind on a learn note carrying a kind`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/components/NoteRow.test.tsx`. Expected: the new tests FAIL, because the button has no description.
- [ ] **Step 3: Implement.** In `NoteRow`, render the text, then, for an event with a kind, a `<span id={kindId}>` on its own line with the icon (`aria-hidden`) and `KINDS[kind].label` in `text-sm text-gray-500`. `kindId` comes from `useId()`. Set `aria-describedby={kindId}` on the edit button. Remove the `role="img"` wrapper.
- [ ] **Step 4: Run** the frontend suite (`npm test`). Expected: PASS.
- [ ] **Step 5: Update `e2e/tests/kinds.spec.ts`:** row kind checks become `expect(row()).toHaveAccessibleDescription('Party')`, and the no-kind checks become `not.toHaveAccessibleDescription(…)`. Run the e2e suite. Expected: PASS.
- [ ] **Step 6: Commit.**

---

## Step 2 (PR 2): Goals tab

### Task 2.1: Routes for the month and goals tabs

**Files:**

- Modify: `frontend/src/month.ts` (add `parseGoalsPath`, `goalsPath`), `frontend/src/month.test.ts`
- Modify: `frontend/src/App.tsx:13-61`, `frontend/src/App.test.tsx`

**Interfaces:**

- Produces: `goalsPath(year: number): string` returns `/${year}/goals`. `parseGoalsPath(pathname: string): number | null` accepts `/2026/goals` and `/2026/goals/` within 2000–2100 and returns `null` otherwise.
- Produces: `App` keeps its month state (`pinned ?? today`) and adds `goalsYear: number | null`. The goals tab gets that month as `from`, and the month tab returns to it. After a reload on `/:year/goals`, `from` is the current month.

- [ ] Tests first: `month.test.ts` covers `parseGoalsPath` (valid, trailing slash, out of range, `/2026/13`), and `App.test.tsx` covers these four behaviors: `/2026/goals` opens the goals tab; the month tab pushes `/:year/:month`; back from goals returns to the month; a reload on `/2026/goals` stays on goals.
- [ ] Implement with `history.pushState` and the existing `popstate` handler. `/` keeps meaning "current month".

### Task 2.2: Tabs and the goals screen

**Files:**

- Create: `frontend/src/components/ViewTabs.tsx` (two links in a `nav`: month name and `<year> goals`; `aria-current="page"` on the active one)
- Create: `frontend/src/pages/GoalsPage.tsx` (header with year arrows, title `<n> goals for <year>`, GoalsPanel body, "Plan <year+1> goals" button)
- Modify: `frontend/src/components/GoalsPanel.tsx`: drop the collapse toggle and its localStorage key `owlet.goalsCollapsed` (the tab replaces it), drop the `·` glyph, add-row copy `Add a <year> goal`
- Modify: `frontend/src/pages/MonthPage.tsx:212-224`: remove GoalsPanel and "Plan next year" from the month screen
- Create: `components/PageHeader.tsx`, `components/PullIndicator.tsx`, `useManualRefresh.ts`, moved out of MonthPage so both screens share them
- Tests: `GoalsPanel.test.tsx`, new `GoalsPage.test.tsx`, `MonthPage.test.tsx`, `goalsAcrossMonths.test.tsx` renamed `goalsAcrossViews.test.tsx`; e2e `goals.spec.ts`, `reduced-motion.spec.ts` (`goals-mcp.spec.ts` has no UI step)

**Decisions:**

- Goals screen header shows `<year>` with Previous year and Next year buttons (44px), which push `/:year/goals`.
- "Plan <year+1> goals" shows on the goals tab when `from` is December of the year shown. That matches main's rule, which showed it on December month screens, and keeps it off once you are on next year's goals. It is a secondary `Button` with a `ChevronRight` icon, as in the mock.
- The month tab reads the month name ("December"). When the goals year differs from `from`'s year it reads the month and year ("December 2026").
- The goals section keeps the accessible name `<year> goals`. Its visible heading states the count: `<n> goals for <year>`, `1 goal for <year>`, or `No goals for <year> yet`.
- Sign out stays on the month screen only.
- Pull to refresh on the goals screen refreshes that year's goals.
- Loading, empty and error states move with GoalsPanel unchanged (#49).

- [ ] Failing tests first for each decision above, then implement, then run the unit and e2e suites, then commit.

---

## Step 3 (PR 3): Section add rows replace the fixed Composer

Branch `feat/redesign-section-add-rows`. As built; deviations from the first draft of this step are in the table.

**Main risk:** month, kinds, edit, multiline, races and reduced-motion specs all drove the Composer. They now share `addNote(page, type, text, kind?)` and `openAddRow(page, type)` in `e2e/fixtures/notes.ts`.

### Task 3.1: The add and edit forms

**Files:**

- Create: `components/NoteTextField.tsx` (textarea, 500 limit, counter from 400, Cmd/Ctrl+Enter submits the form, IME-safe, `useAutoGrow`, focus on mount), `components/ChipGroup.tsx` (pressed-chip group), `components/KindPicker.tsx` (the six kinds, icon plus label, toggles off)
- Create: `components/AddNoteForm.tsx` + test: props `type`, `initialText`, `onDraftChange(text)`, `onAdd(input): Promise<void>`, `onClose()`. No type chips; kind chips for `event` only; Cancel and primary `Add note`. Stays open and focused after an add; keeps text typed during a send; keeps text and kind on failure; Escape or Cancel closes.
- Create: `components/EditNoteForm.tsx` + test: props `note`, `month`, `onSave(input)`, `onCancel()`. Type chips, kind chips, month input, Cancel and primary Save.
- Delete: `components/Composer.tsx`, `components/Composer.test.tsx`; the form-height part of `testing/fakeResizeObserver.ts`.

### Task 3.2: Sections own the form

**Files:**

- Create: `components/NoteSection.tsx` (heading, card, rows, last row is the add button or the open `AddNoteForm`), `components/AddRowButton.tsx` (Plus icon, blue; also used by `GoalsPanel`)
- Modify: `pages/MonthPage.tsx`: `open: { kind: 'add'; type } | { kind: 'edit'; note } | null`; per-section drafts; the editing note's `li` renders `EditNoteForm` in place of `NoteRow`
- Modify: `components/NoteRow.tsx`: `editing` prop and `aria-current` removed; optional `editButtonRef`

**Decisions:**

- Add row copy: `Add event`, `Add learning`, `Add next step`. An empty section shows only its add row; "Nothing yet. Add one below." is gone. No add rows while loading or after a failed load.
- One form open at a time (#57's one primary). Switching forms keeps each section's draft; Cancel drops it.
- Focus: Cancel, Escape, or a save with no change returns focus to the note's Edit button. A save moves focus to the add row of the section the note lands in (the source section for a move to another month), because the note's own buttons are disabled until the save returns.
- The toast sits at the bottom above the safe area and lifts by `useKeyboardInset`. `--composer-height`, `onHeightChange`, `DEFAULT_COMPOSER_HEIGHT`, `owlet.lastNoteType` and the `as CSSProperties` cast are gone.

| First draft of this step                 | Built                                                                               | Why                                                                           |
| ---------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| One `NoteForm` with an add/edit `mode`   | `AddNoteForm` and `EditNoteForm` sharing `NoteTextField`, `KindPicker`, `ChipGroup` | Each form takes only the props it uses; no mode branches                      |
| `open` holds `noteId`                    | `open` holds the note as opened                                                     | A save after a refresh sends only the fields the user changed (existing test) |
| `NoteRow` renders the form while editing | `MonthPage` renders `EditNoteForm` in the row's place                               | `NoteRow` stays about swipe, delete and edit; the editor row has no Delete    |
| "Editing" label in the form              | None                                                                                | The editor sits in the row it edits, on a blue-50 background                  |
| Not specified                            | Focus return after closing the editor                                               | Review Focus 3                                                                |

---

## Step 4 (PR 4): Desktop columns, counts and the source line

Branch `feat/redesign-desktop-columns`. As built; deviations from the first draft of this step are in the table.

**Files:**

- Create: `frontend/src/noteSources.ts` (`describeNoteSources(items)` and `describeGoalSources(items)`, each returning `{ line: string | null; perRow: boolean }`) and `noteSources.test.ts`
- Modify: `pages/MonthPage.tsx`: `main` is `max-w-2xl lg:max-w-6xl`; sections sit in `grid gap-6 lg:grid-cols-3 lg:items-start`; the source line (lucide `Bot` icon) sits above the grid once the month has loaded
- Modify: `components/NoteSection.tsx`: the count after the heading, hidden at 0; `components/ListSkeleton.tsx` takes the same grid class, so loading matches the columns
- Modify: `components/NoteRow.tsx`, `components/GoalRow.tsx`: `showSource` prop; the badge shows only when it is true
- Modify: `components/GoalsPanel.tsx`: the goals line under the heading

**Copy:**

| Notes in the month  | Source line                                                                                         | Per-row badge      |
| ------------------- | --------------------------------------------------------------------------------------------------- | ------------------ |
| 0                   | none                                                                                                | none               |
| all from the agent  | `<n> notes this month, all added by your agent`; one note: `1 note this month, added by your agent` | no                 |
| none from the agent | `<n> notes this month`                                                                              | no                 |
| mixed               | `<n> notes this month, <k> added by your agent`                                                     | yes, on agent rows |

| Goals in the year                | Line under the heading                                         | Per-row badge      |
| -------------------------------- | -------------------------------------------------------------- | ------------------ |
| all from the agent               | `All <n> added by your agent`; one goal: `Added by your agent` | no                 |
| mixed                            | none                                                           | yes, on agent rows |
| none from the agent, or no goals | none                                                           | no                 |

| First draft of this step           | Built                                                                                                                                                                                         | Why                                                                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| One `describeSources(notes)`       | `describeNoteSources` and `describeGoalSources`                                                                                                                                               | Notes and goals have different copy; one function would need a mode                                                                    |
| `GoalsPage.tsx` changes            | `GoalsPanel.tsx` changes                                                                                                                                                                      | The heading and rows live in `GoalsPanel` since step 2                                                                                 |
| Goals: "same rules"                | A goals line only when all came from the agent                                                                                                                                                | The heading already gives the count ("3 goals for 2026"); a mixed line would repeat it                                                 |
| Count always shown                 | Hidden at 0                                                                                                                                                                                   | An empty section shows only its add row; "0" adds nothing                                                                              |
| Mock: "Next" heading, account icon | "Next steps" (#56), Sign out at the end                                                                                                                                                       | Earlier decisions kept (see the table at the top)                                                                                      |
| Not in the plan                    | Header, tabs, month and goals share `PAGE_WIDTH` (`max-w-2xl lg:max-w-6xl`, `layout.ts`); from 1024px the arrows sit beside the title on the left; the goals list keeps `max-w-2xl` inside it | As in the mocks; a header narrower than the columns didn't line up, and a width per screen would move the tabs between Month and Goals |
| Not in the plan                    | `RowDeleteButton` (notes and goals): on mouse devices it sits over the row's right end, shows on hover or focus, and ignores the pointer while hidden                                         | The hidden button reserved ~60px per row, so notes wrapped at half a 340px column                                                      |

- [x] Failing tests first: `noteSources.test.ts` (one case per row plus singular forms), MonthPage and GoalsPanel tests for the line, counts and badges, e2e for the columns at 1280 / 1023 / 390 px, a mixed month, text width and header alignment at 1280 px.

## Rollback

Each step is one PR with no data or API change: revert the PR. `/:year/:month` stays valid throughout. `/:year/goals` is new in step 2 and goes away if step 2 is reverted.
