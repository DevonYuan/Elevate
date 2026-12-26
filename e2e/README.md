# Elevate E2E Testing Framework (Playwright)

Multi-user end-to-end tests for Elevate. The framework runs the real Spring Boot
backend and the exported Expo web frontend against a dedicated throwaway
PostgreSQL database, a local fake GitHub server, and isolated Playwright browser
contexts for each student account.

## What it covers

| Requirement | Where |
| --- | --- |
| Multiple independent authenticated student accounts with isolated browser contexts | `src/tests/multi-user-sessions.spec.ts`, `src/support/session.ts` |
| Dedicated test database with seeded users and projects | `src/stack/stack.ts`, `src/db/database.ts`, `src/data/seed.ts`, `compose.yaml` |
| Mocked GitHub OAuth and GitHub REST/GraphQL APIs | `src/fake-github/server.mjs`, `backend/src/main/resources/application-e2e.yml` |
| Project creation, discovery, sharing, supporting, removing support, analytics sync | `project-creation.spec.ts`, `discovery-sharing.spec.ts`, `support-actions.spec.ts`, `analytics-sync.spec.ts` |
| Concurrent interactions, duplicate actions, authorization failures | `concurrency.spec.ts`, `support-actions.spec.ts`, `authorization.spec.ts` |
| Frontend statistics verified against backend API and database rows | `analytics-sync.spec.ts`, `project-creation.spec.ts`, `discovery-sharing.spec.ts` |
| Screenshots, traces, videos and error logs on failure | `playwright.config.ts`, `src/fixtures/test.ts`, `src/support/diagnostics.ts` |
| Fresh data for every run (and every test) | `src/stack/global-setup.ts`, `resetEnvironment` fixture, ephemeral PostgreSQL `tmpfs` volume |
| Test mechanisms cannot run against production | `backend/.../config/E2eTestSupportGuard.java`, `E2eTestSupportGuardTests.java`, local-only checks in `src/config.ts` |
| No real GitHub stars or production user data are touched | Fake GitHub server on loopback only, external network blocked in browser contexts, dedicated E2E database |

## How it works

```
┌──────────────────────────── e2e/stack (global setup) ─────────────────────────────┐
│                                                                                   │
│  Playwright test worker(s)                     Spring Boot backend (profile e2e)  │
│  ┌────────────────────┐   HTTP (cookies)      ┌────────────────────────────────┐  │
│  │ Browser contexts   │──────────────────────▶│  real APIs, Flyway, security   │  │
│  │ alice / bob / …    │                       └───────────────┬────────────────┘  │
│  └────────┬───────────┘                                       │ OAuth2 + GitHub   │
│           │ static files                                      ▼ REST/GraphQL      │
│           ▼                                    ┌────────────────────────────────┐  │
│  Static export server (localhost:18081)        │ Fake GitHub (127.0.0.1:19090)  │  │
│                                                │ OAuth2 + /repos + /user/starred│  │
│                                                │ + /graphql + /__control        │  │
│                                                └────────────────────────────────┘  │
│                                                                                   │
│  Dedicated PostgreSQL container (localhost:55432, db elevate_e2e, tmpfs data)     │
└───────────────────────────────────────────────────────────────────────────────────┘
```

- **Ports:** backend `18080`, frontend `18081`, fake GitHub `19090`, PostgreSQL
  `55432`. Override with the `E2E_*` environment variables below.
- **Authentication:** Spring Security still performs the full OAuth2
  authorization-code flow, but the provider endpoints in `application-e2e.yml`
  point at the fake GitHub server. The browser context gets a host-only
  `elevate_e2e_user` cookie on `http://127.0.0.1:19090`; the fake authorize
  endpoint reads it, issues a code, and the backend exchanges the code and loads
  the matching seeded profile. Each browser context has its own session cookie,
  so signed-in identities are isolated.
- **Database:** a dedicated `elevate_e2e` database runs in an ephemeral container
  (`e2e/compose.yaml`, `tmpfs` data directory). Before each test, the framework
  truncates the application tables and re-inserts deterministic seed users and
  projects, then resets fake GitHub to the matching stats. No test-only endpoints
  exist in the backend for seeding/resetting.
- **External calls:** the backend's GitHub API base URL, OAuth endpoints, and
  frontend URL are all loopback in the E2E profile. Playwright browser contexts
  additionally intercept and block every non-localhost request.
- **Frontend build:** the stack builds a static Expo web export
  (`frontend/dist-e2e`) with `EXPO_PUBLIC_API_URL=http://localhost:18080` and
  serves it with a tiny Node static server. This avoids the Metro dev server and
  hot-reload websockets during tests.

## Safety: impossible to enable in production

- `application-e2e.yml` is a Spring profile file: it is only loaded when the
  `e2e` profile is active.
- `E2eTestSupportGuard` (annotated `@Profile("e2e")`) runs at startup and
  **refuses to boot** unless:
  - the `e2e` profile is active and no `prod`/`production` profile is active,
  - `app.test-support.enabled=true`,
  - the datasource host is loopback and the database name contains `e2e` or
    `test`,
  - GitHub API + OAuth authorization/token/user-info URLs are loopback,
  - `app.frontend-url` (and any configured storage URL) is loopback.
- The guard bean does not exist outside the `e2e` profile. Unit tests in
  `E2eTestSupportGuardTests` verify both the refusals and profile isolation.
- `src/config.ts` enforces the same local-database rules for the Node side and
  refuses non-loopback hosts or database names that do not look like test
  databases.
- The fake GitHub server binds to `127.0.0.1` only and refuses non-loopback
  OAuth redirects.
- The Playwright `openSession` helper blocks all external HTTP requests, and the
  stack overrides GitHub/Supabase/API token env values with blanks in the backend
  process.

## Prerequisites

- Node.js 20+ (Playwright and the Expo export are run through `npx`/npm scripts)
- Java 21+ and the Maven wrapper (`backend/mvnw`)
- Docker (Docker Desktop or another daemon) for the ephemeral PostgreSQL
  container — **or** set `E2E_DATABASE_URL` to a local dedicated test database
  whose name contains `e2e` or `test` (for example
  `postgresql://elevate:secret@localhost:5432/elevate_e2e`). The backend runs
  Flyway migrations automatically.
- Frontend dependencies installed once: `cd frontend && npm install`
- Playwright Chromium browser: `cd e2e && npx playwright install chromium` (only
  needed if it is not already cached)

## Running

```sh
cd e2e
npm install
npm test                 # headless, full suite (19 tests)
npm run test:smoke       # session isolation spec only
npm run test:headed      # watch the browser
npm run test:ui          # Playwright UI mode
npm run typecheck        # tsc --noEmit for the E2E package
```

The global setup builds the backend jar (`./mvnw -q -Dmaven.test.skip=true
package`), exports the frontend, starts PostgreSQL (Docker), fake GitHub,
backend, and the static frontend server, then seeds the database. Global teardown
stops all processes and removes the container/volume. First run takes longer
because of the Maven build and Expo export; subsequent runs reuse the Maven
target cache.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `E2E_BACKEND_PORT` | `18080` | Backend HTTP port |
| `E2E_FRONTEND_PORT` | `18081` | Static frontend port |
| `E2E_FAKE_GITHUB_PORT` | `19090` | Fake GitHub port |
| `E2E_DATABASE_URL` | `postgresql://elevate:elevate_e2e_secret@localhost:55432/elevate_e2e` | Use an external local test DB instead of the compose container. Must be loopback and named `*e2e*`/`*test*`. |
| `E2E_DATABASE_PORT` | `55432` | Host port mapped for the managed Postgres container (used only when `E2E_DATABASE_URL` is unset) |
| `E2E_BACKEND_JAR` | `backend/target/backend-0.0.1-SNAPSHOT.jar` | Use a prebuilt backend jar and skip the Maven build |
| `E2E_FRONTEND_DIST` | `frontend/dist-e2e` | Use a prebuilt Expo web export and skip the export step |
| `E2E_SKIP_BACKEND_BUILD=1` | unset | Require the jar to already exist |
| `E2E_SKIP_FRONTEND_BUILD=1` | unset | Require the export to already exist |
| `E2E_KEEP_STACK=1` | unset | Leave the stack running after the run for debugging |

## Seeded data

Defined once in `src/data/seed.ts` and used both for SQL seeding and for the
fake GitHub identities/repos:

- `alice-e2e` (free, no seeded projects — used for creation/limit tests)
- `bob-e2e` (free, owns **Campus Course Planner**, tags: React, TypeScript, Web
  Development)
- `carol-e2e` (free, owns **ML Study Buddy**, tags: Python, Machine Learning)
- `dave-e2e` (premium, owns **Rust Ray Tracer** and **Habit Tracker**)

Each seeded repository has deterministic fake GitHub stats (for example
`Campus Course Planner` starts at 12 stars / 3 forks / 5 watchers).

## Fake GitHub control API

The server (`src/fake-github/server.mjs`) exposes a `/__control` API used by the
`FakeGithubClient` helper:

- `POST /__control/reset` — restore users/repos/stats from the seed config and
  clear events, calls, tokens, failures and star/watch state.
- `PUT /__control/repos/:owner/:repo` — set `available`, `stars`, `forks`,
  `watchers`.
- `GET /__control/repos/:owner/:repo` — repo state plus per-user star/watch maps.
- `PUT /__control/support` — seed `{ login, repo, starred?, watching? }`.
- `POST /__control/failures` / `DELETE /__control/failures` — inject HTTP
  failures for `star`, `unstar`, `watch`, `unwatch`, `star-status`,
  `watch-status`, `repo-get`, `token`, or `userinfo` (with optional user/repo
  filters and hit count).
- `POST /__control/tokens/expire` — expire a member's fake OAuth token (next
  GitHub call returns 401).
- `GET /__control/events` — inspect star/unstar/watch/unwatch mutations,
  including `changed: false` for duplicate idempotent requests.
- `GET /__control/calls` — inspect GitHub API requests made by the backend.
- `GET /__control/state` — full state summary.

Supported GitHub endpoints: `GET /login/oauth/authorize`, `POST
/login/oauth/access_token`, `GET /user`, `GET /repos/:owner/:repo` (with ETag /
304), `GET|PUT|DELETE /user/starred/:owner/:repo`, `POST /graphql`
(`viewerSubscription`, repository id lookup, `updateSubscription`), and
`GET /avatars/:login.svg`. Starring/watching a repository updates the repo's
star/watcher counts idempotently, mimicking GitHub.

## Test fixtures and helpers

- `test` and `expect` are exported from `src/fixtures/test.ts`.
- `resetEnvironment` (auto fixture) resets fake GitHub and truncates/seeds
  PostgreSQL before **every** test, making specs order-independent.
- `app.open('alice' | 'bob' | …)` opens a fresh browser context (isolated cookies
  and session), records console/page/network diagnostics, intercepts external
  traffic, and optionally signs in via the fake OAuth flow.
- `app.api(session)` returns `SessionApi` helpers that call the backend using the
  context's session cookies (analytics, project, support status, star/watch,
  activity, …).
- `database` worker fixture exposes SQL queries (`getProjectByTitle`,
  `getActivityRows`, `getGitHubCache`, `resetAndSeed`, …).
- `fakeGithub` test fixture wraps the control API.
- `app.open` also gives access to the raw browser `context.request`, which is
  useful for asserting 401/403/404 responses.

## Failure artifacts

Playwright is configured with `trace: 'retain-on-failure'`, `screenshot:
'only-on-failure'`, and `video: 'retain-on-failure'`. On failure the fixtures also
write and attach:

- `error-log.json` — per-session browser console errors, uncaught page errors,
  failed requests, 5xx responses, blocked external URLs, and the tail of the
  backend log.
- `failure-<user>-<n>.png` — explicit full-page screenshot of each open context.
- `backend-log-tail.txt` — last 250 lines of the backend log.
- Playwright's own `trace.zip` / `test-failed-*.png` / `video.webm` in
  `artifacts/test-results/<test>/`.

Artifacts live in `e2e/artifacts/` (gitignored):

```sh
cd e2e
npx playwright show-report artifacts/playwright-report
npx playwright show-trace artifacts/test-results/<test-folder>/trace.zip
```

Per-service logs: `artifacts/backend.log`, `artifacts/fake-github.log`,
`artifacts/frontend-server.log`, `artifacts/backend-build.log`,
`artifacts/frontend-build.log`, `artifacts/docker.log`.

## Notes and limitations

- **Sequential workers:** `workers: 1` because the database and fake GitHub are
  shared. Multi-user concurrency is exercised inside tests with multiple
  browser contexts.
- **Image uploads:** the E2E profile leaves Supabase Storage blank (the backend
  returns 502 for uploads); image upload is not covered by these specs. Image
  ownership is covered by a 403 check in `authorization.spec.ts`.
- **Webhooks:** the E2E profile blanks the GitHub webhook secret, so webhook
  signature handling remains covered by backend JUnit tests.
- **Resetting:** the compose PostgreSQL uses a `tmpfs` data directory and is
  removed with `down -v` on teardown, so each run starts from an empty database
  and Flyway recreates the schema and tag library.
