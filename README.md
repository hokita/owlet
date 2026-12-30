# owlet

Personal monthly review app — successor to hokita/owl.

## Stack

| Layer    | Tech                                                                             |
| -------- | -------------------------------------------------------------------------------- |
| Frontend | React, Vite, TypeScript, Tailwind CSS, Firebase Auth                             |
| Backend  | Node.js 26, Express, TypeScript                                                  |
| Storage  | Firestore (via the backend only — the frontend never touches Firestore directly) |
| Hosting  | Firebase Hosting (frontend) + Cloud Run (backend)                                |

## Project structure

```
owlet/
├── frontend/   # React app
├── backend/    # Express API
└── e2e/        # Playwright end-to-end tests
```

## Local development

Prerequisites: Node 26.15.1 (volta pins it), Java 25 for the Firebase emulators, and the Firebase CLI (`e2e/node_modules/.bin/firebase` after `cd e2e && npm install`, or a global `firebase`).

**1. Start the Firebase emulators (Auth + Firestore)**

```sh
firebase emulators:start --project demo-owlet --only auth,firestore
```

**2. Backend** (in a second terminal)

```sh
cd backend
cp .env.example .env
npm install
npm run dev
```

**3. Frontend** (in a third terminal)

```sh
cd frontend
cp .env.example .env
npm install
npm run dev
```

Locally, sign-in goes through the Auth emulator's fake identity picker, so use the email listed in `ALLOWED_EMAILS`.

## Tests

```sh
(cd backend && npm test)
(cd backend && npm run test:emulator)  # needs e2e deps installed and Java 25
(cd frontend && npm test)
(cd e2e && npm install && npx playwright install --with-deps chromium && npm test)
(cd e2e && npm run test:servers-stopped)  # after a run that started its own servers: fails if any were left running
```

## Deploy

Pushing to `main` runs CI; once every CI job passes it deploys whichever of the backend, frontend and Firestore rules changed.

- Frontend: https://owlet-c659da.web.app
- Backend: https://owlet-backend-185845390027.asia-northeast1.run.app
- GCP project: `owlet-c659da`, region `asia-northeast1`

## Agent notes (API token)

Agents (e.g. Muse) use the API token only with the [MCP server](#mcp-muse), which can list, add, edit and delete notes and yearly goals. The REST API accepts only the signed-in app. Tool calls are rate-limited (see [Rate limit](#mcp-muse)); agent notes are marked in the app.

**One-time setup** (owner, once; nothing here is automated)

```sh
# 1. Generate a token: 32 random bytes, kept only in this shell for now
TOKEN="$(openssl rand -hex 32)"

# 2. Store it in Secret Manager
printf %s "$TOKEN" | gcloud secrets create owlet-api-token \
  --project owlet-c659da --replication-policy automatic --data-file=-

# 3. Let the Cloud Run runtime service account read it
gcloud secrets add-iam-policy-binding owlet-api-token --project owlet-c659da \
  --member serviceAccount:185845390027-compute@developer.gserviceaccount.com \
  --role roles/secretmanager.secretAccessor

# 4. Wire it into backend deploys, then redeploy
gh variable set OWLET_API_TOKEN_SECRET --repo hokita/owlet --body owlet-api-token
gh workflow run backend.yml --repo hokita/owlet --ref main

# 5. Check it works (after the redeploy finishes): expect HTTP 200 (writes no note)
curl -sS -o /dev/null -w "%{http_code}\n" -X POST \
  "https://owlet-backend-185845390027.asia-northeast1.run.app/mcp" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "curl", "version": "0"}}}'

# 6. Paste the token into the Muse connector's Bearer token field, then drop it from the shell
unset TOKEN
```

Until step 4, deploys run without the token and token auth stays off. To rotate, add a new secret version (`gcloud secrets versions add owlet-api-token --data-file=-`), redeploy, and update the token in the Muse connector.

## MCP (Muse)

The backend serves an MCP server (streamable HTTP, stateless) at:

```
https://owlet-backend-185845390027.asia-northeast1.run.app/mcp
Authorization: Bearer <token>
```

It uses the API token above and accepts nothing else (no Firebase sign-in); a missing or wrong token gets `401`.

| Tool          | Arguments                                                                                                                                                                                          | Notes                                                                                                                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `list_notes`  | `year`, `month`                                                                                                                                                                                    | Read-only                                                                                                                                              |
| `add_note`    | `year`, `month`, `type` (`event` \| `learn` \| `next`), `text` (1–500 chars; line breaks allowed), optional `kind` (events only: `party` \| `work` \| `family` \| `outing` \| `personal` \| `dev`) | Same validation as the app; saved as an agent note                                                                                                     |
| `update_note` | `year`, `month`, `id`, optional `type`, `text`, `kind` (a kind above, or `null` to clear), `moveTo` (`year`, `month`)                                                                              | Marked destructive; give only the fields to change                                                                                                     |
| `delete_note` | `year`, `month`, `id`                                                                                                                                                                              | Marked destructive, so the client asks first; a note not in that month (e.g. moved) is a `Note not found` error                                        |
| `list_goals`  | `year`                                                                                                                                                                                             | Read-only; goals in the order they were added                                                                                                          |
| `add_goal`    | `year`, `text` (1–200 chars; line breaks allowed)                                                                                                                                                  | Saved as an agent goal; at most 20 a year; the same text again (ignoring case and surrounding space) returns the existing goal with `status: "exists"` |
| `update_goal` | `year`, `id`, `text`                                                                                                                                                                               | Marked destructive                                                                                                                                     |
| `delete_goal` | `year`, `id`                                                                                                                                                                                       | Marked destructive, so the client asks first                                                                                                           |

**Rate limit:** MCP tool calls are limited to 30 an hour per backend instance. The backend runs up to 2 instances and the count resets when an instance starts, so the effective ceiling is up to 60 an hour. Protocol requests (`initialize`, `tools/list`) aren't counted. Over the limit, a tool call returns a tool error `Rate limit reached: try again in <N> seconds` (HTTP status stays 200).

**Muse setup** (after a deploy): add a custom connector with the URL above and the token as a Bearer header, then try each tool: list this month's notes, add one (in a month that also has your own notes it gets an "agent" badge; otherwise the line above the sections says it was added by your agent), delete it (Muse should ask first). If the connector can't send a custom `Authorization` header, it can't connect — OAuth isn't supported.

## Environment variables (backend)

| Variable                      | Description                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------ |
| `ALLOWED_EMAILS`              | Comma-separated Google account emails allowed to use the app (from Secret Manager in production) |
| `FIREBASE_PROJECT_ID`         | Firebase project ID (`demo-owlet` for local dev)                                                 |
| `FRONTEND_URL`                | Frontend origin for CORS                                                                         |
| `PORT`                        | Port the backend listens on                                                                      |
| `OWLET_API_TOKEN`             | Optional. Token agents use for `/mcp` (≥ 43 chars); unset disables `/mcp`                        |
| `FIRESTORE_EMULATOR_HOST`     | Local only; the Firestore emulator address                                                       |
| `FIREBASE_AUTH_EMULATOR_HOST` | Local only; the Auth emulator address                                                            |

## Environment variables (frontend)

| Variable                    | Description                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------- |
| `VITE_FIREBASE_API_KEY`     | Firebase web API key (`fake-api-key` with the emulator)                                        |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase Auth domain                                                                           |
| `VITE_FIREBASE_PROJECT_ID`  | Firebase project ID (`demo-owlet` for local dev)                                               |
| `VITE_API_URL`              | Backend origin                                                                                 |
| `VITE_USE_AUTH_EMULATOR`    | `true` to sign in through the local Auth emulator                                              |
| `VITE_AUTH_EMULATOR_URL`    | Auth emulator URL when `VITE_USE_AUTH_EMULATOR` is `true`; defaults to `http://localhost:9099` |
| `VITE_E2E`                  | E2e mode only: `true` signs in with the e2e email and password instead of the Google popup     |
| `VITE_E2E_TEST_EMAIL`       | E2e mode only: the e2e user's email                                                            |
| `VITE_E2E_TEST_PASSWORD`    | E2e mode only: the e2e user's password                                                         |
