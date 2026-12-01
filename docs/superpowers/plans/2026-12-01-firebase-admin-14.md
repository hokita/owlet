# firebase-admin 14 (owlet backend) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove uuid GHSA-w5hq-g745-h8pq from owlet's production dependency tree by upgrading `firebase-admin` from `^12.0.0` (12.7.0) to `^14.5.1` in `backend/`. The existing Firestore and Auth behaviour must stay the same, proven against the emulators.

**Architecture:** Today's backend unit tests mock `firebase-admin/*` completely, so they can't show that the real SDK behaves the same. First add emulator-backed characterization tests for every firebase-admin call site and make them pass on 12.7.0. Then bump to 14.5.1, change no code, and run them again. The bump changes only `backend/package.json` and `backend/package-lock.json`.

**Tech Stack:** Node 26.13.1 (Volta, CI, Docker `node:26.13.1-alpine`), TypeScript 5, vitest 5, Express 4, firebase-admin, Firebase Local Emulator Suite via the `firebase-tools` that `e2e/` already has (15.35.0, devDependency). Java 21 is needed for the Firestore emulator.

**Spec:** the task brief (upgrade firebase-admin 12 → 14 to fix uuid GHSA-w5hq-g745-h8pq, chosen over an override) and the owlet section of `/tmp/audit-survey/REPORT.md`. The report says "runtime is node 26.13.1". That is true on `origin/main` since #19 (`f9a24bd`). This branch was created one commit before that and was rebased onto `f9a24bd` before this plan was written.

## Global Constraints

- Target version: `"firebase-admin": "^14.5.1"` (latest is 14.5.1, `engines.node >=22`). Repo Node is 26.13.1 everywhere (`scripts/check-node-pins.sh 26.13.1`). Change no Node pins.
- No application code changes are expected. If a characterization test fails after the bump, stop and report; don't adapt the code silently.
- No code comments, no lint/type ignores, no new global installs, no `npx` for tools that aren't in the repo. The emulator CLI is `e2e/node_modules/.bin/firebase`.
- Emulator project ID: `demo-owlet-test`. The `demo-` prefix keeps the emulators offline, so no real project is used. Never put a real project ID, email, or secret in tests or logs. Test emails use `@example.com`.
- No GCP/Firebase config changes. `firebase.json`, `.firebaserc`, rules and indexes stay as they are.
- Audit gates, verbatim from the nightly: `npm audit --omit=dev --audit-level=high` (backend, frontend), `npm audit --audit-level=high` (backend, frontend, e2e).
- Never merge, never push without approval, no GitHub comments.

## What the research found (2026-12-01)

**Call sites** (the complete list. `grep -rn firebase-admin backend/src` shows these three files plus their unit tests. frontend uses the `firebase` web SDK, and e2e talks to the emulators over REST):

| File | API | Used for |
|---|---|---|
| `backend/src/config/firebase.ts` | `initializeApp({ projectId })` from `firebase-admin/app` | called once from `src/index.ts` |
| `backend/src/middleware/auth.ts` | `getAuth().verifyIdToken(token)` reading `email`, `email_verified`, `uid`; logs `err.code` on failure | every REST/MCP request with a Firebase ID token |
| `backend/src/services/reviews.ts` | `getFirestore()`, `collection/doc/collection('notes')`, `orderBy('createdAt','asc').get()`, `doc().id`, `batch().set(…, {merge:true})`, `batch.commit()`, `doc.delete()`, `runTransaction` with `tx.get/update/delete/set(merge)/create`, `FieldValue.serverTimestamp()`, `Timestamp.now()`, `Timestamp#toDate()`, global `FirebaseFirestore.DocumentData` type | all note CRUD and moving a note between months |

Not used: Storage, Messaging, Database, Remote Config, Instance ID, Functions, the legacy `admin.*` namespace, `credential.*`.

**Breaking changes, from the official notes** (GitHub releases v13.0.0 and v14.0.0, firebase.google.com admin/node release notes, and google-cloud-node `firestore-v9.0.0` / `storage-v8.0.0`):

| Release | Breaking change | Effect on owlet |
|---|---|---|
| 13.0.0 | Node ≥18; credentials moved to google-auth-library; legacy FCM send APIs removed; RC percentage hashing changed | None. Node 26, ADC on Cloud Run, no FCM or RC. |
| 13.5.0 | `initializeApp` idempotent; throws if the same app name is re-initialized with a different config | None. Called once. Pinned by Task 1. |
| 14.0.0 | Node ≥22; legacy namespace removed (modular entry points only); legacy FCM types and Instance ID removed; error handling revamped with new error types/codes; Auth emulator host is read at construction | Modular imports only, so no code change. The error-code change can only alter the `verifyIdToken failed:` log text, because the response is always 401. The emulator-host read is safe because `--env-file` / Cloud Run env is set before `getAuth()`. |
| 14.4.0 | `@google-cloud/firestore` 8 → 9, `@google-cloud/storage` 7 → 8 | Firestore 8.0.0 breaking items: Node ≥18 and `WithFieldData`/`PartialWithFieldData` typings (unused). Firestore 9.0.0 has only Node ≥22. Storage 8.0.0 has only Node ≥22. 9.1.0 sets `grpc.use_local_subchannel_pool`, which is runtime behaviour, so the emulator tests cover it. |

**Dependency facts (throwaway install in `/tmp/fa14-probe` from `origin/main`'s lockfile, `npm install firebase-admin@^14.5.1`):**
- Resolves firebase-admin 14.5.1 → @google-cloud/firestore 9.4.1, @google-cloud/storage 8.4.0, google-gax 6.17.0, gaxios 7.3.1/8.3.3, teeny-request 11.1.1, google-auth-library 11.3.4. **No `uuid` remains anywhere** (`npm ls uuid --all` is empty). None of these packages depends on uuid, so the "≥11.1.1" question doesn't arise. The direct `uuid@10.0.0` came from firebase-admin 12 and goes away with it.
- No peer deps. `firebase-functions` is not in the repo. `@google-cloud/*` are optionalDependencies of firebase-admin and are installed by default. `@grpc/grpc-js` stays 1.14.7.
- `npm ls --omit=dev` has no invalid or missing entries. Prod audit: `found 0 vulnerabilities`, down from 7 moderates (firebase-admin, firestore, storage, gaxios, google-gax, retry-request, teeny-request, uuid).
- In the probe, `tsc --noEmit`, `eslint src` and the existing 151 unit tests all pass unchanged.
- Dev audit: 18 findings (1 critical) before, 10 (1 critical) after. **The dev gate still fails** on cross-spawn GHSA-ghv9-86vm-4v8m (critical, Windows-only, via eslint and @modelcontextprotocol/client). That is a separate, pre-existing finding (fix: `npm update cross-spawn`, see REPORT.md). See Decisions.

**Deploy impact:** merging to `main` with `backend/**` changes runs `.github/workflows/backend.yml`: lint, test, build, Docker image (`node:26.13.1-alpine`, `npm ci --omit=dev`) → Cloud Run. The Docker build and Node runtime are unchanged. The prod image loses uuid and gains newer Google libs. There are no Cloud Functions. Frontend and Hosting are not touched.

## Review Focus

1. Moving a note into a month where a note with the same id already exists: `tx.create` must still reject (gRPC `ALREADY_EXISTS`, code 6), and the source note must remain. Task 1 pins this.
2. `verifyIdToken` with a malformed or expired token must still reject, so the middleware answers 401. The error *code* may change in v14, which only affects logs. Task 2 pins rejection plus the observed code, and records any change.
3. `FieldValue.serverTimestamp()` with `{ merge: true }` on an existing review doc must keep `year`/`month` and refresh `updatedAt`. It must not wipe other fields. Task 1.
4. `createdAt` round-trip: `Timestamp.now()` → stored → `toDate().toISOString()` keeps millisecond ISO format, and `orderBy('createdAt','asc')` keeps insertion order. Task 1.
5. `FIREBASE_AUTH_EMULATOR_HOST` being read at construction in v14: the Auth test must set env before `getAuth()`. The e2e run (Task 4) proves `start:e2e` (`--env-file`) still works.

---

### Task 1: Emulator test harness + Firestore characterization tests (on 12.7.0)

**Files:**
- Modify: `backend/vitest.config.mts` (exclude `**/*.emulator.test.ts` on top of `configDefaults.exclude`)
- Create: `backend/vitest.emulator.config.mts` (`include: ['src/**/*.emulator.test.ts']`, `fileParallelism: false`, `testTimeout: 20_000`)
- Modify: `backend/package.json` scripts: `"test:emulator": "../e2e/node_modules/.bin/firebase emulators:exec --config ../firebase.json --project demo-owlet-test --only auth,firestore \"vitest run --config vitest.emulator.config.mts\""`
- Create: `backend/src/services/reviews.emulator.test.ts`

**Interfaces:**
- Consumes: `initFirebase()` (`src/config/firebase.ts`); `listNotes`, `addNote`, `deleteNote`, `updateNote` (`src/services/reviews.ts`).
- Produces: `npm run test:emulator` (used by Tasks 2–5). Pattern: `beforeAll` sets `process.env.FIREBASE_PROJECT_ID = 'demo-owlet-test'` and calls `initFirebase()`. `beforeEach` clears Firestore with `DELETE http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-owlet-test/databases/(default)/documents`.

- [ ] **Step 0:** Check that `e2e/` deps are installed (`cd e2e && npm ci`) and that `java -version` reports 21. The baseline must show `npm ls firebase-admin` = 12.7.0 in `backend/`.
- [ ] **Step 1: Write the failing tests** in `reviews.emulator.test.ts`, using real Firestore reads (`getFirestore().doc(...).get()`) for the assertions:
  - `addNote stores the note and stamps the review doc`: `addNote(2026, 11, {type:'event', text:'Trip', source:'app'})`, then `reviews/2026-11` has `year 2026`, `month 11`, and `updatedAt instanceof Timestamp`. The note doc has `type/text/source` and `createdAt instanceof Timestamp`. The returned `createdAt` matches `/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/` and equals the stored `createdAt.toDate().toISOString()`.
  - `addNote merges into an existing review doc`: pre-set `reviews/2026-11` to `{year:2026, month:11, extra:'keep'}`. After `addNote`, `extra === 'keep'` and `updatedAt` is a Timestamp.
  - `listNotes returns notes in creation order`: three `addNote` calls → `listNotes(2026, 11).map(n => n.text)` equals insertion order. A note stored without `source` lists as `source: 'app'`.
  - `deleteNote removes only that note`.
  - `updateNote edits in place`: `{text:'New'}` returns `{year:2026, month:11, note:{…text:'New'}}`, and the stored doc matches.
  - `updateNote returns null for a missing note` (no doc written in `reviews/2026-11/notes`).
  - `updateNote moves a note to another month keeping id, source and createdAt`: source doc gone. Target `reviews/2026-12/notes/<id>` exists with the same `createdAt` (`isEqual`). Target review doc has `year 2026`, `month 12` and a Timestamp `updatedAt`.
  - `updateNote move rejects when the target id already exists`: pre-create `reviews/2026-12/notes/<id>`. `await expect(updateNote(...)).rejects.toMatchObject({ code: 6 })`, and the source note still exists.
- [ ] **Step 2: Run to see red.** Before the config and script exist: `cd backend && npm run test:emulator` → FAIL (`Missing script: "test:emulator"`). `npm test` also must not try to run the new file. With `vitest.config.mts` not yet changed it does, and fails on missing `FIRESTORE_EMULATOR_HOST`.
- [ ] **Step 3: Add the configs and script** listed under Files.
- [ ] **Step 4: Run green on 12.7.0.** `npm run test:emulator` → all pass. `npm test` → 151 pass, emulator file not collected. If any assertion doesn't hold on 12.7.0, fix the *test* to match the observed 12.7.0 behaviour, because that is the baseline being pinned, and note it in the PR body.
- [ ] **Step 5:** `npm run lint && npx tsc --noEmit && npm run format:check`.
- [ ] **Step 6: Commit** `test(backend): pin Firestore behaviour against the emulator`.

### Task 2: Auth characterization test (on 12.7.0)

**Files:**
- Create: `backend/src/middleware/auth.emulator.test.ts`

**Interfaces:**
- Consumes: `initFirebase()`, `authMiddleware`, `npm run test:emulator` (Task 1). The Auth emulator REST endpoints already used in `e2e/global-setup.ts`: `accounts:signUp`, `accounts:update` (header `Authorization: Bearer owner`), plus `accounts:signInWithPassword`, all `?key=fake-api-key` on `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/…`.

- [ ] **Step 1: Write the failing tests.** Use a local helper `verifiedIdToken(email)` (sign up → set `emailVerified: true` → sign in with password → `idToken`) and supertest against `express().get('/t', authMiddleware, ok)`, with `ALLOWED_EMAILS='allowed@example.com'`:
  - `verifyIdToken decodes an emulator token`: `getAuth().verifyIdToken(token)` resolves with `email === 'allowed@example.com'`, `email_verified === true`, `uid` equal to the signUp `localId`.
  - `allowed verified user passes the middleware` → 200.
  - `verified user not on the allowlist gets 401 Unauthorized`.
  - `unverified user gets 401 Unauthorized` (skip the `accounts:update` step).
  - `malformed token gets 401 Invalid token`, and `getAuth().verifyIdToken('not-a-jwt')` rejects with `code` equal to the value observed on 12.7.0 (expected `'auth/argument-error'`; record the actual value).
- [ ] **Step 2: Run red.** `npm run test:emulator` before the file's helper is written → FAIL. Then write the helper.
- [ ] **Step 3: Run green on 12.7.0.** All pass.
- [ ] **Step 4:** lint, `tsc --noEmit`, format check.
- [ ] **Step 5: Commit** `test(backend): pin verifyIdToken behaviour against the Auth emulator`.

### Task 3: Run the emulator tests in CI (subject to Decision 1)

**Files:**
- Modify: `.github/workflows/ci.yml`, job `e2e`: after "Install e2e dependencies", add step `Backend emulator tests` (`working-directory: backend`, `run: npm run test:emulator`). Java, Node 26.13.1 and all three `npm ci` already run in this job. No new `uses:`, so `check_action_pins.py` and `check-node-pins.sh` counts stay the same.
- Modify: `README.md` `## Tests` block: add `(cd backend && npm run test:emulator)  # needs e2e deps and Java 21`.

- [ ] **Step 1:** Make the edits. Run `bash scripts/check-node-pins.sh 26.13.1` → `All Node pins are 26.13.1`. Run `python3 .github/scripts/check_action_pins.py .github/workflows` in a venv per `requirements-pins.txt` → exit 0.
- [ ] **Step 2: Commit** `ci: run backend emulator tests in the e2e job`.

### Task 4: Bump firebase-admin to ^14.5.1

**Files:**
- Modify: `backend/package.json` (`"firebase-admin": "^14.5.1"`), `backend/package-lock.json`

- [ ] **Step 1:** `cd backend && npm install firebase-admin@^14.5.1`.
- [ ] **Step 2: Verify the tree.** `npm ls firebase-admin @google-cloud/firestore @google-cloud/storage` → 14.5.1 / 9.4.x / 8.4.x (or newer in range). `npm ls uuid --all` → empty. `npm ls --omit=dev` → no `invalid`/`missing`. `git diff --stat` touches only the two backend files.
- [ ] **Step 3: Run every backend check unchanged:** `npm run lint`, `npx tsc --noEmit`, `npm test` (151 pass), `npm run test:emulator` (all Task 1–2 tests pass), `npm run build`, `npm run format:check`. If a characterization test fails, stop and report the diff in behaviour. Don't edit `src/` without the user.
- [ ] **Step 4: Commit** `fix(backend): upgrade firebase-admin to 14 (uuid GHSA-w5hq-g745-h8pq)`.

### Task 5: Full verification (no commit unless something changes)

- [ ] **E2E** (emulators + real backend + frontend): `cd e2e && npx playwright install chromium` (repo-local Playwright; browser cache only) then `npm test` → all specs pass. Then `npm run test:servers-stopped` → exit 0.
- [ ] **Frontend unchanged:** `git diff origin/main --stat -- frontend` is empty. Skip its tests.
- [ ] **Audits at the nightly level:** `backend`: `npm audit --omit=dev --audit-level=high` → `found 0 vulnerabilities` (it was 7 moderates). `npm audit --audit-level=high` → only the eslint/typescript-eslint/minimatch moderates and cross-spawn critical, all already on `main`, with nothing new. Exit 1 is expected until cross-spawn is fixed (Decision 2). `frontend` and `e2e`: unchanged from `main`. Record the counts.
- [ ] **Image, as CI and deploy build it:** `docker build -t owlet-backend:fa14 backend` (if Docker isn't available locally, say so; CI's `image-scan` job covers it). Smoke test: `docker run --rm --entrypoint node owlet-backend:fa14 -e "require('firebase-admin/app');require('firebase-admin/auth');require('firebase-admin/firestore');console.log(require('firebase-admin/package.json').version)"` → `14.5.1`. Trivy exactly as `ci.yml` `image-scan` → exit 0.
- [ ] **Scripts:** `node --test 'scripts/*.test.mjs'` → pass.
- [ ] **Report** results with real output. Don't push. Open the PR only after the user approves it, and never merge.

## Decisions only the user can make

1. **Emulator tests in CI** (Task 3): add them to the PR `e2e` job (recommended: it already has Java and e2e deps, at about 30–60 s cost), or keep them local-only. Reusing `e2e/node_modules/.bin/firebase` avoids adding firebase-tools (and its moderate-advisory chain) to backend devDependencies.
2. **Dev audit still red after this PR** because of cross-spawn (critical, Windows-only, pre-existing). Fix it in this PR (`npm update cross-spawn` in backend, frontend, e2e) or in its own PR (recommended: keeps this PR to one package).
3. **Deploy and production check:** merging deploys the backend to Cloud Run automatically. Someone has to watch the deploy and sign in once on the live app (Google sign-in → load a month → add, edit and delete a note), because the emulators can't cover real Google credentials and ADC.
4. **Range:** `^14.5.1` (matches corgi/pigeon, recommended) or an exact pin.
