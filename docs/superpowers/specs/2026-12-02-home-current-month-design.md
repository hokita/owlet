# owlet: Home Always Shows the Current Month — Design

## Why

On 2026-12-02 (Asia/Tokyo) the owner opened owlet from the iPhone Home Screen and saw November. The clock math is correct; the cause is the URL (diagnosis: `/tmp/owlet-month/REPORT.md`):

- `frontend/src/App.tsx` rewrites `/` to `/YYYY/MM` with `replaceState` on first load, so "home" becomes a fixed month.
- A month in the URL always wins over the clock (`parseMonthPath(...) ?? currentMonth()`).
- The month is decided once at mount. Returning to the app (`visibilitychange`) refetches the same month's notes; it never re-checks the month.
- `index.html` has no web app manifest, so iOS "Add to Home Screen" saves the current URL, `/YYYY/MM`, as the icon's start URL.

The owner chose: opening owlet must always show the current month.

## Goals

- `/` shows `currentMonth()` and stays `/` in the address bar.
- A web app manifest with `start_url: "/"`, linked from `index.html`, so a Home Screen icon opens `/`.
- A page showing `/` that comes back to the front after the month changed shows the new month.
- Explicit `/YYYY/MM` URLs stay fixed months, also on return.

## Non-goals

A "Today" button, a service worker or offline support, any backend change, carrying notes between months, keeping an unsent Composer draft across an automatic month change, fixing Home Screen icons already saved at `/YYYY/MM` (the owner re-adds the icon once).

## Approaches

1. **`/` is a live "home" route; manifest `start_url: "/"`; re-check the month on return** — chosen. Fixes every way the user reaches an old month: new icons open `/`, `/` never turns into a fixed month, and a page left open moves on.
2. **Only re-check the month on return**, keeping the rewrite. Fixes a page left open, not an icon or restored tab that already points at `/2026/11`.
3. **A "Today" button.** The app would still open on the old month. Rejected by the owner.

## Design

### Routing (`frontend/src/App.tsx`)

App state splits into two parts:

- `pinned: YearMonth | null`: the month from a `/YYYY/MM` path, or `null` on home.
- `today: YearMonth`: `currentMonth()`, set at mount.

The shown month is `pinned ?? today`. `MonthPage` stays keyed by `monthPath(month)`, so a change of month remounts it and loads that month, as navigation does today.

| Path | Shows | Address bar |
|---|---|---|
| `/` | `today` | stays `/` |
| `/YYYY/MM` (valid) | that month, fixed | unchanged |
| anything else (`/2026/13`, `/foo`) | `today` | replaced with `/` **(my call: unknown paths fall back to home, not to a fixed month)** |

- ‹ / › from any page: `pushState(monthPath(next))`, `pinned = next`, as today.
- `popstate`: re-read the path. On `/`, also refresh `today`, so going Back to home after a month change shows the current month.

### Return to the app

App listens with the existing `useRefreshOnReturn`. When the page becomes visible, it sets `today` to `currentMonth()`, keeping the same object when the month is unchanged (new helper `sameMonth(a, b)` in `frontend/src/month.ts`). So:

- On `/` in a new month: `MonthPage` remounts on the new month.
- On `/` in the same month: no re-render of the month, no remount. Drafts and the Undo toast survive, and `MonthPage`'s own 30-second refresh-on-return runs as before.
- On `/YYYY/MM`: `today` may change, but `pinned` wins, so nothing changes on screen.

Two things already behave correctly on remount. `MonthPage`'s own return refresh may start for the old month in the same event; its result is dropped because it checks `mounted`. A pending delete is sent on unmount, as with navigation.

### Manifest (`frontend/public/manifest.webmanifest`)

```json
{
  "name": "owlet",
  "short_name": "owlet",
  "start_url": "/",
  "scope": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#ffffff",
  "icons": [{ "src": "/apple-touch-icon.png", "sizes": "1024x1024", "type": "image/png" }]
}
```

- `display: standalone` matches how the owner runs owlet today (Home Screen app; see the pull-to-refresh spec). On iOS 26+, Home Screen sites open as web apps by default anyway.
- The icon reuses the existing `apple-touch-icon.png`, which is 1024×1024. No new assets.
- `theme_color` matches the existing `<meta name="theme-color" content="#ffffff">`.
- `index.html` gets `<link rel="manifest" href="/manifest.webmanifest" />`. The iOS tags it needs are already there: `apple-touch-icon` (iOS prefers it over manifest icons) and `apple-mobile-web-app-title`. **(my call: no `apple-mobile-web-app-capable`; it is deprecated, and the manifest's `display` covers it)**
- Firebase Hosting serves files in `frontend/dist` before the `**` rewrite, so the manifest is reachable with no `firebase.json` change.

## Testing (red/green TDD)

- Unit tests (Vitest, jsdom) fake the clock with `vi.useFakeTimers({ toFake: ['Date'] })`, using Tokyo times written with `+09:00`. The times are picked so that the month is the same in UTC (CI) and in Tokyo: 2026-11-30 12:00 JST is November and 2026-12-02 12:00 JST is December in both.
  - `/` on 2026-12-02 shows December, and the path stays `/`.
  - An unknown path shows December and is replaced with `/`.
  - Mount `/` on 11-30, move the clock to 12-02, fire `visibilitychange` (visible) → December, path `/`.
  - The same with `/2026/11` → still November.
  - A return within the same month doesn't remount `MonthPage`.
  - A `hidden` event doesn't change the month.
  - Going Back to `/` after a month change shows the new month.
  - The manifest has `start_url "/"`, `scope "/"`, `display "standalone"` and an icon that exists in `public/`. `index.html` links it.
- E2E: `month.spec.ts` "lands on the current month after signing in" now expects the URL `/`, not `/YYYY/MM`.
- After deploy (owner, on the iPhone): delete the old icon, open owlet in Safari, Add to Home Screen, then open it from the icon. The heading shows the current month. iOS has long supported `start_url`, but no 2026 Apple source confirms it for iOS 26, so the device check settles it.
