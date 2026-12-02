# owlet Home Shows the Current Month Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opening owlet from the Home Screen, or at `/`, always shows the current month, including when a page left open comes back in a new month. `/YYYY/MM` stays a fixed month.

**Architecture:** `App` keeps `pinned` (the month from a `/YYYY/MM` path, or `null`) and `today` (`currentMonth()`), and shows `pinned ?? today`. `/` is never rewritten. `useRefreshOnReturn` in `App` re-sets `today` when the page becomes visible, keeping the same object when the month didn't change. A static `manifest.webmanifest` with `start_url: "/"` makes new Home Screen icons open `/`.

**Tech Stack:** React 18.3, TypeScript 5.4, Vite 6, Vitest 5 + Testing Library (jsdom), Playwright with the Firebase emulators, Firebase Hosting. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-02-home-current-month-design.md`

## Global Constraints

- Red/green TDD for every task: failing test, run it red, minimal code, run it green, commit.
- No code comments; no lint/type suppressions.
- No new dependencies, no backend change, no service worker, no "Today" button.
- Fake dates use `vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime`, with Tokyo times written with an explicit offset. The month must be the same in UTC and Tokyo so CI (UTC) and a Tokyo laptop agree:
  - `NOV_30 = new Date('2026-11-30T12:00:00+09:00')`
  - `DEC_02 = new Date('2026-12-02T12:00:00+09:00')`
  - `DEC_31 = new Date('2026-12-31T12:00:00+09:00')`
- Restore real timers and `document.visibilityState = 'visible'` in `afterEach`.
- Manifest values, exactly: `name` and `short_name` `"owlet"`, `start_url` `"/"`, `scope` `"/"`, `display` `"standalone"`, `background_color` and `theme_color` `"#ffffff"`, one icon `{ "src": "/apple-touch-icon.png", "sizes": "1024x1024", "type": "image/png" }`.
- Commit messages: one plain sentence in the repo's style, ending with the session's attribution line. Commit on `fix/home-month`; don't push or open a PR until told.

## Review Focus

1. **Returning within the same month** (e.g. 12-02 → 12-31) → no `MonthPage` remount, so an unsent Composer draft and the Undo toast survive. Test in Task 2 (draft input keeps its value).
2. **A `hidden` visibility event after the month changed** → nothing changes until the page is actually visible. Test in Task 2.
3. **Back to `/` after paging to another month, once the month has changed** → shows the current month, not the month `/` showed at mount. Test in Task 1 (with `popstate` after a clock move).
4. **A page on a pinned `/YYYY/MM` path that returns in a new month** → stays on that month, path unchanged. Test in Task 2.
5. **An unknown path** (`/2026/13`) → shows the current month and the address becomes `/`, not `/2026/12`. Test in Task 1.

---

### Task 1: `/` is a live home route

**Files:**
- Modify: `frontend/src/App.tsx`
- Test: `frontend/src/App.test.tsx`
- Modify: `e2e/tests/month.spec.ts:6-12`

**Interfaces:**
- Consumes: `parseMonthPath`, `currentMonth`, `monthPath` from `frontend/src/month.ts` (unchanged).
- Produces: `App` state `pinned: YearMonth | null` and `today: YearMonth`; shown month = `pinned ?? today`. Task 2 adds the return handler that updates `today`.

- [ ] **Step 1: Write the failing tests** in `App.test.tsx`. Add a fake-date `beforeEach`/`afterEach` as described in Global Constraints. Add `<input aria-label="draft" />` to the mocked `MonthPage` (Task 2 uses it). Replace `redirects / to the current month` and `redirects an unknown path to the current month` with:

```tsx
it('shows the current month at / and keeps the path /', () => {
  vi.setSystemTime(DEC_02)
  signedIn()
  render(<App />)
  expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
})

it('shows the current month for an unknown path and replaces it with /', () => {
  vi.setSystemTime(DEC_02)
  window.history.replaceState(null, '', '/2026/13')
  signedIn()
  render(<App />)
  expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
})

it('shows the current month when going back to / after the month changed', () => {
  vi.setSystemTime(NOV_30)
  signedIn()
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'go' }))
  expect(window.location.pathname).toBe('/2027/1')
  vi.setSystemTime(DEC_02)
  act(() => {
    window.history.replaceState(null, '', '/')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
})
```

The other existing tests (`shows the month in the URL`, pushes/back-forward) stay unchanged.

- [ ] **Step 2: Run it red**

Run: `cd frontend && npx vitest run src/App.test.tsx`
Expected: the three new tests FAIL. The path is `/2026/12` instead of `/`, and the Back test shows `month page 2026-11`.

- [ ] **Step 3: Implement in `App.tsx`**
  - Replace the single `month` state with `pinned` (initial `parseMonthPath(location.pathname)`) and `today` (initial `currentMonth()`). `month = pinned ?? today`.
  - Replace the `replaceState`-to-month effect with: when `pinned` is `null` and the path isn't `/`, `replaceState(null, '', '/')`.
  - `popstate`: set `pinned` from the path; when it's `null`, also set `today` to `currentMonth()`.
  - `navigate(next)`: `pushState(monthPath(next))`, `setPinned(next)`.

- [ ] **Step 4: Run it green**

Run: `cd frontend && npx vitest run src/App.test.tsx`
Expected: all App tests PASS.

- [ ] **Step 5: Update the e2e expectation** in `e2e/tests/month.spec.ts` "lands on the current month after signing in": keep the heading check, and change the URL check to `await expect(page).toHaveURL('/')`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/App.tsx frontend/src/App.test.tsx e2e/tests/month.spec.ts
git commit -m "Keep / as the current-month home instead of rewriting it to a fixed month"
```

---

### Task 2: Move home to the new month on return

**Files:**
- Modify: `frontend/src/month.ts`, `frontend/src/App.tsx`
- Test: `frontend/src/month.test.ts`, `frontend/src/App.test.tsx`

**Interfaces:**
- Consumes: `pinned`/`today` from Task 1; `useRefreshOnReturn(onReturn: () => void): void` from `frontend/src/useRefreshOnReturn.ts` (unchanged).
- Produces: `sameMonth(a: YearMonth, b: YearMonth): boolean` in `month.ts`.

- [ ] **Step 1: Write the failing tests**

`month.test.ts`:

```ts
describe('sameMonth', () => {
  it('compares year and month', () => {
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 12 })).toBe(true)
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 11 })).toBe(false)
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2025, month: 12 })).toBe(false)
  })
})
```

`App.test.tsx` uses a `setVisibility(value)` helper, the same as in `useRefreshOnReturn.test.ts`, wrapped in `act`:

```tsx
it('moves / to the new month when the app comes back after the month changed', () => {
  vi.setSystemTime(NOV_30)
  signedIn()
  render(<App />)
  expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
  vi.setSystemTime(DEC_02)
  setVisibility('hidden')
  setVisibility('visible')
  expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/')
})

it("doesn't change the month while the page stays hidden", () => {
  vi.setSystemTime(NOV_30)
  signedIn()
  render(<App />)
  vi.setSystemTime(DEC_02)
  setVisibility('hidden')
  expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
})

it('keeps a /YYYY/MM month fixed when the app comes back in a new month', () => {
  vi.setSystemTime(NOV_30)
  window.history.replaceState(null, '', '/2026/11')
  signedIn()
  render(<App />)
  vi.setSystemTime(DEC_02)
  setVisibility('hidden')
  setVisibility('visible')
  expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
  expect(window.location.pathname).toBe('/2026/11')
})

it("doesn't remount the month page on return within the same month", () => {
  vi.setSystemTime(DEC_02)
  signedIn()
  render(<App />)
  fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'unsent' } })
  vi.setSystemTime(DEC_31)
  setVisibility('hidden')
  setVisibility('visible')
  expect(screen.getByLabelText('draft')).toHaveValue('unsent')
})
```

- [ ] **Step 2: Run it red**

Run: `cd frontend && npx vitest run src/month.test.ts src/App.test.tsx`
Expected: `sameMonth` FAILS (it isn't exported), and "moves / to the new month…" FAILS showing `month page 2026-11`. The hidden, pinned and same-month tests may already pass; they are there to pin behavior.

- [ ] **Step 3: Implement**
  - `month.ts`: `export function sameMonth(a: YearMonth, b: YearMonth): boolean`.
  - `App.tsx`: `useRefreshOnReturn(() => setToday((prev) => { const now = currentMonth(); return sameMonth(prev, now) ? prev : now }))`. Use the same keep-if-same update in the Task 1 `popstate` branch.

- [ ] **Step 4: Run it green**

Run: `cd frontend && npx vitest run`
Expected: all frontend tests PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/month.ts frontend/src/month.test.ts frontend/src/App.tsx frontend/src/App.test.tsx
git commit -m "Show the new month at / when owlet comes back after the month changed"
```

---

### Task 3: Web app manifest with `start_url: "/"`

**Files:**
- Create: `frontend/public/manifest.webmanifest`
- Modify: `frontend/index.html`
- Test: `frontend/src/manifest.test.ts`

**Interfaces:**
- Consumes: the existing `frontend/public/apple-touch-icon.png` (1024×1024).
- Produces: `/manifest.webmanifest`, served by Vite and Firebase Hosting.

- [ ] **Step 1: Write the failing test** `manifest.test.ts`. It reads `../public/manifest.webmanifest` and `../index.html` with `node:fs` (`new URL(..., import.meta.url)`):
  - `manifest` deep-equals the exact object in Global Constraints.
  - Every `icons[].src` exists under `frontend/public/`.
  - `index.html` contains `<link rel="manifest" href="/manifest.webmanifest" />`, and still contains `rel="apple-touch-icon"` and `name="apple-mobile-web-app-title"`.

- [ ] **Step 2: Run it red**

Run: `cd frontend && npx vitest run src/manifest.test.ts`
Expected: FAIL with ENOENT for `manifest.webmanifest`.

- [ ] **Step 3: Create the manifest** with the exact values. Add the `<link rel="manifest" …>` next to the existing `apple-touch-icon` link in `index.html`.

- [ ] **Step 4: Run it green, then build**

Run: `cd frontend && npx vitest run src/manifest.test.ts && npm run build && test -f dist/manifest.webmanifest && grep -c 'rel="manifest"' dist/index.html`
Expected: PASS; the build succeeds; prints `1`.

- [ ] **Step 5: Commit**

```bash
git add frontend/public/manifest.webmanifest frontend/index.html frontend/src/manifest.test.ts
git commit -m "Add a web app manifest so the Home Screen icon opens /"
```

---

### Task 4: Full verification

- [ ] **Step 1: Frontend**

Run: `cd frontend && npm test && npm run lint && npm run build && npm run format:check`
Expected: all pass, with no warnings added.

- [ ] **Step 2: Same tests in both time zones**

Run: `cd frontend && TZ=UTC npm test && TZ=Asia/Tokyo npm test`
Expected: both pass.

- [ ] **Step 3: E2E** (the existing setup, ports 9099/8081/8090/5174, with no other worker on them)

Run: `cd e2e && npm test`
Expected: all pass, including the updated "lands on the current month after signing in".

- [ ] **Step 4: Report to the owner** with test output. List the checks the owner does after deploy:
  - `curl -sI <live site>/manifest.webmanifest`: 200, with a JSON manifest content type.
  - On the iPhone: delete the old owlet icon, open owlet at `/` in Safari, Add to Home Screen, then open it from the icon. The heading shows the current month.
