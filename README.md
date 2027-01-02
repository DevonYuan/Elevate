# What Is the App? 
This is an online platform for computer science students and developers to share technical projects. The goal is for members to maximize the metrics that measure the success of their projects, such as views, stars and forks on GitHub, etc. 


# What Problem Does This Solve? 
In this day and age, being qualified for a job does not necessarily mean you are going to get it. The tech job market is incredibly saturated and competitive. One of the most powerful ways one can stand out from the competition is to build something a measurable impact, such as a high number of downloads, active users, and / or traction across GitHub or social media platforms. 


# How Is This Different From Existing Apps? 
Unlike project sharing platforms, the goal is not to provide feedback that improves the project. It is to give the users the abilty to claim on their resume that they scaled an app to X users, has Y stars on GitHub, Z likes and views across social media platforms, etc. It is to help people who have already put in the work to build an app, finish the next step to stand out amongst the crowd, which is to accumulate traction online. 


# Core Values + Legal Concerns and How to Address Them 
It is against the rules to artificially exchange likes and use burner accounts / bots. This project is built for humans, to help each other through difficult times. It is for struggling CS students to help each other strengthen their resumes. This ties directly into our core values: 
1. This is not pay to win. Users may share projects each other on the app, but there is and there will never be an option to pay money in order to make your projects appear as recommended to everyone else. Everyone deserves a fair chance. 
2. Public contribution information: This exists to address the free rider problem. There will come along selfish people who only want to reap the benefits but do not want to contribute and help support others. So for all users, GitHub stars and watchers given and received will be on display (as reported by GitHub). Starring or watching your own repository counts on GitHub toward both what you gave and what the repository received. 
3. Top builders (who have gained the most support) and top contributors will not be given any preferential treament, such as a "featured" page where people's projects are shared and given more priority over others. This is to prevent people from grinding, and consequently providing artifical support just to place higher on a leaderboard. Rather, users must add tags that categorize and describe their project, so people can explore projects of different niches. In short, there are no rewards for contributing and support is provided purely in good faith. 


# Integrations 
For the base app that is first released, we will start with GitHub, and ideally introduce connectors for users to procure their own platform that smoothly integrates their own existing profiles. 


# Monetization 
Browing and exploring the app should be completely free. Supporting people's apps by clicking on the links to GitHub repos or social media posts is also completely allowed. In that case you are just being redirected to another site. Creating an account to share contributions should also be completely free. Due to hosting costs (and, I will be honest, because I want to make some profit), free users will be limited to sharing 1 project for each account. Premium users who pay a monthly fee will be able to share multiple projects. The exact numbers regarding pricing details will be determined elsewhere. 

# Tech Stack

- Frontend: React Native with Expo (currently running as an Expo Web app; iOS and Android builds can reuse the same codebase later), with a minimal monochrome shell modeled on `docs/ui-mockups/Elevate-Gallery-Concepts.html` and React Bits-style card effects (hover lift, spotlight glow, cover zoom).
- Backend: Java with Spring Boot.
- Database: PostgreSQL.
- API: REST with JSON.
- Storage: Supabase Storage bucket (`project-images`) for up to 3 images per project.
- Hosting: To be determined later.

Proposed supporting technologies: TypeScript and Expo for the frontend, Spring Security for authentication, Spring Data JPA for database access, Flyway for database migrations, Maven for dependency management, and Docker Compose for local database development.

# Development

The application will initially use a modular monolith, with a React frontend communicating with a single Spring Boot backend. The backend will handle authentication, users, projects, community activity and external platform integrations through separate modules. PostgreSQL will store application data.

## Running Locally

Prerequisites: Java 21+ (the Maven wrapper is included), Node.js 20+ and npm, a Supabase project, a GitHub **OAuth App** for sign-in, starring and watching, and a GitHub **App** for webhooks. Docker is required to run backend tests (Testcontainers) and the multi-user E2E stack (or point `E2E_DATABASE_URL` at a local dedicated test PostgreSQL). No global Expo CLI install is required — Expo runs through `npx` and the npm scripts. Xcode and Android Studio are only needed later if you want to run native iOS/Android builds.

### Backend

```sh
cd backend
# first time only: create .env from the example, then fill in Supabase + GitHub OAuth App and GitHub App values
[ -f .env ] || cp .env.example .env
./mvnw spring-boot:run
```

> **Warning:** Do not run `cp .env.example .env` if `backend/.env` already exists — it will overwrite your Supabase and GitHub credentials with blanks.

- `backend/.env` is loaded automatically; no need to export variables manually.
- Flyway migrations run on startup, and the API listens on http://localhost:8080.
- Create a GitHub **OAuth App** (Developer settings → OAuth Apps) with homepage URL `http://localhost:8081/` and callback URL `http://localhost:8080/login/oauth2/code/github`, then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `backend/.env`. Sign-in requests the `read:user`, `notifications` and `public_repo` scopes: `notifications` allows watching/unwatching repositories from within Elevate and `public_repo` allows starring/unstarring public repositories. Members must sign out and sign back in after scopes change so their GitHub access token is re-issued.
- To refresh cached star/watcher counts from GitHub webhooks, create a GitHub **App** (separate from the OAuth App), enable webhooks with URL `https://<backend-host>/api/webhooks/github`, subscribe to the **Star** and **Watch** events (requires the **Metadata** repository read permission), install the app on the repositories that will be listed, and set `GITHUB_WEBHOOK_SECRET` in `backend/.env` to the same high-entropy secret configured on the GitHub App. For local development, use a proxy such as [Smee](https://smee.io/) or ngrok to forward deliveries to `http://localhost:8080/api/webhooks/github`.
- Keep `FRONTEND_URL=http://localhost:8081/` in `backend/.env`; it is used for post-sign-in redirects and to allow the Expo web origin via CORS.
- For project images, also set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `SUPABASE_STORAGE_BUCKET` (default `project-images`) in `backend/.env`.
- Supabase's direct database host is IPv6-only; if your network lacks IPv6, use the session pooler connection details (host `aws-<n>-<region>.pooler.supabase.com`, port `5432`, user `postgres.<project-ref>`).

Run backend tests (requires Docker; see [Testing](#testing) for all test layers):

```sh
cd backend
./mvnw test
```

### Frontend

Install the frontend dependencies (all are declared in `frontend/package.json`):

```sh
cd frontend
npm install
```

Run the web app:

```sh
npm run dev          # or: npm run web
```

The Expo web app runs at http://localhost:8081 and calls the backend at http://localhost:8080 by default. To point it elsewhere, set `EXPO_PUBLIC_API_URL` in `frontend/.env.local` (or your shell). Other commands: `npm run typecheck`, `npm run lint`, and `npm run build` (type-check plus a static web export to `frontend/dist`). See [`frontend/README.md`](frontend/README.md) for the dependency list, scripts, and future mobile notes.

## Tag Library

Users do not create their own tags; they search and select from a predefined library seeded into PostgreSQL by Flyway (`V6__seed_tag_library.sql`). The library currently contains ~1,670 tags generated from open software taxonomies:

- [OSS Taxonomy](https://github.com/ecosyste-ms/oss-taxonomy) (CC0 1.0) — project classification facets: domain, function, layer, role, audience, technology
- [Devicon](https://github.com/devicons/devicon) (MIT) — technologies, frameworks and tools
- [GitHub Linguist](https://github.com/github-linguist/linguist) (MIT) — programming languages

To refresh the library from the upstream sources, run `python3 scripts/generate_tag_library.py` and ship the output as a new Flyway migration version.

## Project Feed, Search and Tag Filtering

The public project feed is served by `GET /api/projects` and works for signed-out visitors as well as signed-in users. Supported query parameters:

- `q` — case-insensitive search across project title, description, owner GitHub login/display name, and tag names/labels.
- `tags` — optional predefined tag slugs, either repeated (`tags=react&tags=docker`) or comma-separated (`tags=react,docker`). A project must have **all** supplied tags to match. Up to 5 filter tags are allowed. If `tags` is omitted (or empty), no tag filter is applied and projects are listed unfiltered.
- `sort` — `recent` (default, newest first), `updated` (recently updated first) or `trending` (highest GitHub stars gained in the **current** UTC month first).
- `page` — zero-based page number (default `0`).
- `size` — page size between 1 and 50 (default `20`).

Responses have the shape below; each project also includes `starsThisMonth` (GitHub stars gained in the current UTC month):

```json
{ "items": [], "page": 0, "size": 20, "total": 0, "hasMore": false }
```

`GET /api/projects/stats/weekly` (public) returns the number of projects shared in the current UTC week (Monday to Sunday) plus a per-day breakdown.

On the frontend, the Discover page (`frontend/src/components/ExploreFeed.tsx`) follows the minimal monochrome shell of `docs/ui-mockups/Elevate-Gallery-Concepts.html`: top-bar search (⌘K), a sidebar with workspace navigation and followed categories, a plain **Project of the month** panel, Explore/Trending/Recent tabs, a switchable project gallery (Card Swap, 3D Cover Flow, Fan Deck, Filmstrip and grid layouts; the Card Swap stack is always centered in the gallery) and a right-hand **Project view** panel with real project metrics and this week's new-project activity from `GET /api/projects/stats/weekly`. Clicking a project opens a detail modal (`ProjectDetailModal.tsx`); it closes via the close button, clicking outside the panel, or Escape on web. **Trending** lists projects ordered by GitHub stars gained in the current month. Only the cards carry the React Bits-style treatment; the rest of the interface is intentionally flat, with no animated hero canvas or gradient effects.

### Followed categories

The sidebar always shows **All projects**. Members can follow specific categories (predefined tags) by searching the category library from **+ Add categories**; followed categories are stored per account in the `user_followed_categories` table (migration `V16`) via `GET`/`PUT /api/me/categories`. `PUT` replaces the list with library-only names, rejects unknown categories with `400`, and allows at most 20. Anonymous visitors cannot follow categories — the picker asks them to sign in with GitHub, because the list belongs to an account.

## Project of the Month

Every visitor can see a **Project of the month** on the Discover page (matching
`docs/ui-mockups/Elevate-Gallery-Concepts.html`): the project whose GitHub
repository received the most stars during the **previous** UTC month. The
featured month is therefore always the most recently completed calendar month,
not the month in progress.

- **Monthly star tracking:** `github_repository_monthly_stars` (migration `V15`)
  stores, per repository and UTC month (`YYYY-MM`), `stars_received` for the
  month and `last_observed_stars`. Whenever `GitHubStatsService` fetches
  repository stats (cache refresh, force refresh, or webhook-triggered refresh),
  `GitHubMonthlyStarsTracker` adds the difference from the last observation to
  the current month; the first observation sets a baseline so existing stars are
  not counted. Net gains are clamped at zero per month. "Stars received"
  therefore means star growth observed by Elevate during the month (including
  gains since the previous month's last observation when entering a new month),
  without requiring a GitHub token or fetching per-star timestamps.
- **Public API:** `GET /api/projects/project-of-the-month` returns
  `{ "month": "YYYY-MM", "project": ProjectResponse | null, "starsReceived": <int> }`
  for the previous UTC month. `project` is the project with the highest
  `starsReceived` during that month (ties break by most recently updated), or
  `null` when no project gained stars during it. Any visitor can call it;
  no authentication or admin configuration is required. Current-month star
  gains drive the **Trending** feed tab instead (`GET /api/projects?sort=trending`).
- **Frontend:** `ExploreFeed` renders a plain **Project of the month** panel
  with the label (`PROJECT OF THE MONTH · <Month YYYY>`), the featured project,
  "N stars in <Month YYYY> · <description>" and a **View project** link;
  activating it opens `ProjectDetailModal`. There is no animated canvas or
  gradient headline — the hero is intentionally minimal.

## Project Images

Each project can store up to **3 images** in a public Supabase Storage bucket named `project-images` (path pattern `projects/{projectId}/{imageId}.{ext}`). Supported formats are JPEG, PNG, WEBP, and GIF with a **5 MB** maximum per image. Image metadata is stored in PostgreSQL (`project_images`, migration `V8`).

Backend configuration in `backend/.env`:

- `SUPABASE_URL` — Supabase project URL (`https://<project-ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — server-side service role key; never expose it to the frontend
- `SUPABASE_STORAGE_BUCKET` — bucket name (defaults to `project-images`)

The bucket must be public for reads and configured with the same file size/MIME restrictions. Image management is owner-only:

- `POST /api/projects/{id}/images` — multipart upload with form field `image`
- `DELETE /api/projects/{id}/images/{imageId}` — remove an image

Deleting an image or project removes the corresponding storage objects. The frontend uses `expo-image-picker` (the **Add images** button in the project form), supports dragging and dropping images on web, uses the first image as the project card cover, and shows all images in the detail modal. While the project form is open, files can be dropped anywhere on the page (a full-page overlay confirms the drop target), and images dragged directly from another browser tab or web page are fetched and added too when the source allows it. Validation messages for rejected drops appear directly under the drop zone.

## On-Platform Activity Tracking

The app measures two kinds of on-platform activity and keeps them separate from external metrics (such as GitHub stars, forks and watchers, which are fetched separately — see GitHub Repository Statistics below):

- **Visits** — recorded when a project's detail modal is opened.
- **GitHub clicks** — recorded when a visitor clicks the **GitHub repository** link for a project.

These counts are shown on the cards in **My projects** and in the project detail modal, labelled **“Measured on Elevate”** (Discover cards include the same summary values as visually hidden test hooks).

Duplicate prevention: each viewer can contribute at most one visit and one GitHub click per project per UTC day. Signed-in viewers are identified by account; anonymous viewers by a salted HMAC hash of IP address and user agent (the raw values are never stored). Project owners' own visits and clicks are ignored, and a unique `dedupe_key` with `INSERT ... ON CONFLICT DO NOTHING` makes deduplication atomic under concurrent requests. Activity rows live in the `project_activity` table (migration `V9`) and are removed when their project is deleted.

Visits and clicks are on-platform activity metrics only. What matters most are GitHub's own metrics — stars and watchers received on each project's repository, and the stars/watches a member gives — which are read from and written to GitHub directly (see GitHub Stars and Watches below).

API:

- `POST /api/projects/{id}/activity` — public (signed-in or anonymous) with a JSON body of `{"type": "VISIT"}` or `{"type": "GITHUB_CLICK"}`; returns the project's deduplicated totals `{ "visits": 0, "githubClicks": 0 }`.
- Project responses (`GET /api/projects`, `GET /api/projects/{id}`, and profile projects) include `activity: { visits, githubClicks }`.
- `GET /api/users/{githubLogin}` returns the member's profile and projects (with cached GitHub stats).

Configuration in `backend/.env`:

- `ACTIVITY_HASH_SALT` (optional) — salt for hashing anonymous visitor identifiers. Set a random secret in production; a local development default is used when unset.

## GitHub Integration

- Allow users to authenticate using GitHub.
- Retrieve the authenticated user's account information through the GitHub API (`GET /user`), including their stable GitHub ID, username, display name, profile URL and profile picture URL (`avatar_url`).
- Store the profile information in PostgreSQL and display the profile picture directly from its URL. Refresh the information at sign-in; a manual refresh may be added later.
- Retrieve and cache public repository information, including star counts.
- Signed-in members can star or unstar a project's GitHub repository from within the app using the GitHub API (`PUT`/`DELETE /user/starred/{owner}/{repo}`) with their own GitHub OAuth App access token. This requires the `public_repo` OAuth scope (GitHub returns 404 without it). The app also checks whether a member has starred a repository via `GET /user/starred/{owner}/{repo}`.
- Signed-in members can also watch or unwatch a project's GitHub repository from within the app using GitHub's GraphQL `viewerSubscription` / `updateSubscription` API with their own GitHub OAuth App access token. This requires the `notifications` OAuth scope ("watch and unwatch access to a repository"). GitHub App user tokens cannot change repository watch state — the REST repository subscription endpoints do not work with GitHub App or fine-grained tokens, and GraphQL `updateSubscription` fails with `Resource not accessible by integration` — so watch state is only writable with a classic OAuth App token carrying the `notifications` scope.
- Project submissions require a direct public GitHub repository link (`https://github.com/owner/repo`). Non-GitHub URLs, profile links, subpages such as `/tree/...` or `/issues`, and URLs with query strings/fragments are rejected. The backend normalizes valid links to `https://github.com/owner/repo` and checks GitHub to confirm the repository exists and is public (if GitHub is temporarily unreachable/rate-limited, submission is allowed and stats are retried later).
- Starring and watching are voluntary member actions; they must not be used to incentivize artificial engagement or reciprocal starring (see GitHub's Acceptable Use Policies).

## GitHub Stars and Watches

What matters most are GitHub's own metrics: **stars and watchers received** on each project's repository, and the **stars and watches a member gives**. Elevate applies those actions directly on GitHub and displays GitHub's repository counts instead of maintaining a separate in-app support ledger.

- **In-app actions:** `PUT`/`DELETE /api/projects/{id}/github/star` and `PUT`/`DELETE /api/projects/{id}/github/watch` call GitHub with the member's own OAuth App token and return `{ "starred": ... }` / `{ "watching": ... }`. Failures map to `401` (token unavailable/expired), `403` (GitHub refusal or missing OAuth scope), `404` (project/repository not found or the authorization lacks access — GitHub also answers 404 for starring without the `public_repo` scope), and `502` (GitHub unavailable).
- **Status checks:** `GET /api/projects/{id}/github/support-status` (authenticated) returns `{ "starred": true|false|null, "watching": true|false|null }` from GitHub so the detail modal shows the signed-in member's current star/watch state; `GET /api/projects/{id}/github/star-status` returns just the star state.
- **GitHub's own counting:** Stars and watches are stored and counted by GitHub itself. Starring or watching your own repository counts as both a star/watch you gave and one the repository received, exactly as GitHub reports it.
- **Webhooks (optional):** `POST /api/webhooks/github` verifies `X-Hub-Signature-256` using `GITHUB_WEBHOOK_SECRET` and handles `star` and `watch` events by evicting the cached repository stats so the next read refreshes GitHub's star/watcher counts; `ping` deliveries are accepted. GitHub Apps receive repository webhooks for repositories the app can access, so install the app on project repositories and subscribe to the **Star** and **Watch** events. For local development forward deliveries with Smee/ngrok to `http://localhost:8080/api/webhooks/github`. Webhooks are not required for in-app star/watch actions to work.

## GitHub Repository Statistics

Projects show **external** GitHub metrics (stars, forks and watchers) alongside the on-platform measured activity, clearly labelled separately:

- **Fetching:** The backend calls the GitHub REST API `GET /repos/{owner}/{repo}` for each project's `githubUrl` (parsing `github.com/{owner}/{repo}` URLs, including `.git` suffixes and sub-paths) and stores `stars`, `forks`, `watchers` (from `subscribers_count`, the number of people watching the repository), the ETag and `fetched_at` in `github_repository_cache` (migrations `V10` and `V11`).
- **Caching:** Stats are cached for 10 minutes by default (`GITHUB_STATS_TTL`). Refreshes use conditional requests with the stored ETag (GitHub replies `304 Not Modified` when unchanged), are shared by all projects pointing at the same repository (case-insensitive `owner/repo` key), and run concurrently.
- **Failure handling:** If GitHub is unreachable or rate-limited, stale cached values are served when available; otherwise the project is returned without stats (`githubStats: null`). A 404 (private or missing repository) is cached as unavailable until the TTL expires.
- **API:**
  - Project responses include `githubStats: { repository, stars, forks, watchers, fetchedAt }` (or `null`).
  - `POST /api/projects/{id}/github/refresh` (authenticated) bypasses the cache TTL for one project and returns the updated project.
  - `GET /api/projects/{id}/github/star-status` (authenticated) reports whether the signed-in member has starred the repository: `{ "starred": true | false | null }`. It calls `GET /user/starred/{owner}/{repo}` with the member's OAuth access token (204 = starred, 404 = not starred); `null` means the status could not be determined (no token available, API error, or insufficient permissions).
  - `GET /api/projects/{id}/github/support-status` (authenticated) reports both star and watch status (`{ "starred": true | false | null, "watching": true | false | null }`) from GitHub.
  - `PUT`/`DELETE /api/projects/{id}/github/star` (authenticated) star/unstar via `PUT`/`DELETE /user/starred/{owner}/{repo}` using the member's OAuth access token.
  - `PUT`/`DELETE /api/projects/{id}/github/watch` (authenticated) watch/unwatch via GitHub's GraphQL `updateSubscription` mutation (state `SUBSCRIBED`/`UNSUBSCRIBED`).
- **Rate limits:** Unauthenticated GitHub API requests are limited to 60 per hour per IP. Optionally set `GITHUB_API_TOKEN` in `backend/.env` to raise the limit to 5000 per hour. Other optional settings: `GITHUB_STATS_TTL` (ISO-8601 duration, default `PT10M`), `GITHUB_API_BASE_URL` (default `https://api.github.com`), `GITHUB_CONNECT_TIMEOUT`/`GITHUB_READ_TIMEOUT` (defaults `PT2S`/`PT3S`). Star-status and support-status lookups share the same limit and star/watch updates are rate-limited per member (`GITHUB_STAR_STATUS_RATE_LIMIT_PER_MINUTE`, `GITHUB_STAR_RATE_LIMIT_PER_MINUTE`, `GITHUB_WATCH_RATE_LIMIT_PER_MINUTE`, default 30 per minute each).
- **Frontend:** Project cards show `N stars · M forks · K watchers · External (GitHub)` below the measured activity line. The detail modal shows the same and, for signed-in members, a **Refresh** action that forces a refresh plus `★ Star on GitHub` / `★ Starred — click to unstar` and `Watch on GitHub` / `Watching — click to unwatch` buttons that star/unstar or watch/unwatch the repository on GitHub directly through the backend without leaving the app. Star/watch status is loaded from the support-status endpoint. Opening the modal also re-fetches the project detail so newer stats appear.

GitHub stars, forks and watchers remain external metrics: they are shown for context and are not mixed into on-platform activity totals. Starring and watching are voluntary member actions; they must not be used to incentivize artificial engagement or reciprocal starring (see GitHub's Acceptable Use Policies). GitHub itself counts a star or watch on your own repository toward both the stars/watches you gave and the stars/watchers the repository received.

## Personal Analytics

Signed-in members get a personal analytics view (`GET /api/me/analytics?days=14`, authenticated) summarising their own projects:

- **Totals (all time per project):** visits, GitHub clicks, GitHub stars, forks and watchers received (external stats are `null` when unavailable).
- **Daily series:** visits and GitHub clicks per UTC day for the requested window (`days` between 1 and 90, default 14; values outside the range are clamped), including zero-activity days.
- **Per-project breakdown:** visits, GitHub clicks and cached GitHub stars/forks/watchers for each of the member's projects.

In the frontend, the signed-in **Insights** page renders `AnalyticsPanel` (`frontend/src/components/AnalyticsPanel.tsx`) under a “Your analytics” section with 7/14/30-day range buttons, summary tiles, a simple bar chart of daily visits vs GitHub clicks (drawn with React Native views, no chart dependency) and a per-project list. All on-platform numbers are deduplicated by the activity tracking rules above; external GitHub stats come from the repository cache.

## Security, Moderation and Testing

- **Authentication and ownership:** every mutating endpoint (project create/update/delete, image upload/delete, GitHub stats refresh, GitHub star/watch updates, personal analytics) and the viewer-specific star-status/support-status lookups require a signed-in session; project mutations and image management are owner-only (403 otherwise). Public read endpoints remain anonymous. The GitHub webhook endpoint is public but requires a valid `X-Hub-Signature-256` HMAC signature. Covered by `ProjectSecurityTests` and `GitHubWebhookControllerTests` (MockMvc).
- **Rate limiting:** a lightweight in-memory fixed-window limiter protects public and GitHub-quota-consuming endpoints:
  - `POST /api/projects/{id}/activity` — 60 requests per minute per client IP (`ACTIVITY_RATE_LIMIT_PER_MINUTE`, `0` disables).
  - `POST /api/projects/{id}/github/refresh` — 30 refreshes per hour per member (`GITHUB_REFRESH_RATE_LIMIT_PER_HOUR`, `0` disables).
  - `GET /api/projects/{id}/github/star-status` and `GET /api/projects/{id}/github/support-status` — 30 lookups per minute per member (`GITHUB_STAR_STATUS_RATE_LIMIT_PER_MINUTE`, `0` disables).
  - `PUT`/`DELETE /api/projects/{id}/github/star` — 30 star updates per minute per member (`GITHUB_STAR_RATE_LIMIT_PER_MINUTE`, `0` disables).
  - `PUT`/`DELETE /api/projects/{id}/github/watch` — 30 watch updates per minute per member (`GITHUB_WATCH_RATE_LIMIT_PER_MINUTE`, `0` disables).
  - Excess requests receive `429 Too Many Requests`. The limiter is per backend instance; a shared store (for example Redis) would be needed if the backend is scaled horizontally.
- **Content moderation:** `ProjectContentModeration` rejects project titles/descriptions that contain blocked abusive terms (including attempts to hide them with zero-width characters), repeated-character spam (12+ identical characters in a row), control characters, or more than 3 links. Rejected submissions return `400` with a descriptive message.
- **Data protection:** Supabase Storage is accessed only with the server-side key; the database denies `anon`/`authenticated` roles on application tables via RLS and revoked grants; anonymous activity is stored only as a salted HMAC of IP + user agent.
- **Testing:** three layers cover the app: backend JUnit/Testcontainers tests (`backend/src/test/java`), frontend type-check/lint/export checks, and multi-user Playwright E2E tests (`e2e/`). Backend tests include `E2eTestSupportGuardTests`, which verifies the E2E profile cannot start against production endpoints or databases and is absent outside the `e2e` profile. See [Testing](#testing) below for commands and coverage.

## Testing

| Layer | Location | Command | Requirements |
| --- | --- | --- | --- |
| Backend unit, controller, security and integration tests (JUnit + Testcontainers PostgreSQL) | `backend/src/test/java` | `cd backend && ./mvnw test` | Java 21+, Docker |
| E2E safety guard unit tests (no Docker needed) | `backend/src/test/java/com/elevate/backend/config/E2eTestSupportGuardTests.java` | `cd backend && ./mvnw -Dtest=E2eTestSupportGuardTests test` | Java 21+ |
| Frontend static checks | `frontend/` | `cd frontend && npm run typecheck && npm run lint && npm run build` | Node 20+ |
| Multi-user E2E (Playwright) | `e2e/` | `cd e2e && npm install && npx playwright install chromium && npm test` | Node 20+, Java 21+, Docker (or `E2E_DATABASE_URL`), frontend dependencies installed |

- **Backend:** 103 JUnit tests across 24 test classes cover services, repositories, the GitHub HTTP client, repository stats caching, activity deduplication, personal analytics, followed categories, rate limiting, moderation, GitHub star/watch actions, webhooks, project-of-the-month monthly star tracking and MockMvc security/controller behaviour. Integration tests use an ephemeral PostgreSQL Testcontainer (`TestcontainersConfiguration`), `InMemoryGitHubClient` and `InMemoryStorageService`. `E2eTestSupportGuardTests` (13 tests, no Docker required) verifies the E2E profile's production-safety guard, including refusal of remote databases, production profiles, real GitHub endpoints and non-local storage/frontend URLs, and confirms the guard bean does not exist outside the `e2e` profile. See [`backend/README.md`](backend/README.md#testing).
- **Frontend:** there is no standalone frontend unit-test runner; `npm run typecheck`, `npm run lint` and `npm run build` validate TypeScript, lint rules and the static Expo web export. Component accessibility labels and `testID` hooks exist for the E2E tests; see [`frontend/README.md`](frontend/README.md#testing) for the hook list.
- **E2E:** the Playwright suite (22 tests in 8 spec files) runs the real backend and exported frontend against the dedicated test database and fake GitHub, including the previous-month project-of-the-month leaderboard, current-month trending ordering, and account-only followed categories. See [`e2e/README.md`](e2e/README.md) for the test inventory, architecture, environment variables and failure artifacts.

### Multi-User End-to-End Testing (Playwright)

The `e2e/` package runs the real Spring Boot backend and the exported Expo web
frontend against a dedicated local PostgreSQL database (`elevate_e2e`) and a
loopback fake GitHub server, using isolated Playwright browser contexts for each
student account.

```sh
cd e2e
npm install
npx playwright install chromium
npm test
```

Key properties:

- **Isolated accounts:** each test opens independent browser contexts (separate
  cookies/sessions) and signs in through a mocked GitHub OAuth flow that issues
  identities matching seeded users. No real GitHub credentials are used.
- **Mocked GitHub:** the fake GitHub server (`127.0.0.1:19090`) implements the
  OAuth2 authorization-code flow, repository stats with ETags, starring and
  watching (REST + GraphQL), and a control API for stats, failures and events.
  Browser contexts block all non-localhost network traffic.
- **Dedicated data:** an ephemeral PostgreSQL container (`elevate_e2e`, `tmpfs`
  data) is never shared with development or production; it is truncated and
  re-seeded with deterministic users and projects before every test, while
  Flyway still manages the schema.
- **Production safety:** the backend `e2e` Spring profile points all GitHub and
  OAuth endpoints at loopback and is guarded by `E2eTestSupportGuard`, which
  refuses to start unless the database is a dedicated local test database and
  every external endpoint is loopback. The guard bean and `application-e2e.yml`
  are never loaded outside the `e2e` profile.
- **Failure artifacts:** Playwright retains traces, screenshots and videos on
  failure; the fixtures additionally capture browser console/page errors, failed
  requests, per-context screenshots, `error-log.json` and backend log tails.
- **Scenarios:** project creation, discovery/search/tag filtering, sharing
  across users, starring/watching and removing support, GitHub stats and
  analytics synchronization, duplicate/idempotent actions, concurrent
  interactions, authorization failures, and frontend-to-backend-to-database
  statistics consistency.

## Hosting and Deployment Requirements

- **Backend:** a Java 21+ runtime running the Spring Boot jar (`./mvnw package`) on a host with outbound HTTPS access to GitHub (`api.github.com`, `github.com`) and Supabase (database + Storage). A single instance is sufficient initially (the rate limiter is in-memory); use HTTPS in production.
- **Database:** PostgreSQL 17 on Supabase; Flyway migrations apply automatically on startup. Keep backups/PITR enabled and use the Supabase session pooler host on IPv4-only networks.
- **Storage:** public Supabase Storage bucket `project-images` (5 MB limit, JPEG/PNG/WEBP/GIF). The service role key stays only in backend secrets.
- **Frontend:** static Expo web export (`cd frontend && npm run build` → `frontend/dist`) served by a static host/CDN, with `EXPO_PUBLIC_API_URL` set at build time to the deployed backend URL.
- **Backend environment:** `SUPABASE_*` database settings, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`, `GITHUB_APP_HOMEPAGE_URL`, `GITHUB_WEBHOOK_SECRET`, `FRONTEND_URL`, `ACTIVITY_HASH_SALT`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, and optionally `GITHUB_API_TOKEN` (recommended in production to raise the GitHub API limit from 60/h to 5000/h) and `GITHUB_STATS_TTL`.
- **OAuth, webhooks and CORS:** register the production callback URL (`https://<api-host>/login/oauth2/code/github`) and homepage URL (`https://<web-host>/`) in the GitHub **OAuth App** settings; register the production webhook URL (`https://<api-host>/api/webhooks/github`) in the GitHub **App** settings, subscribe it to **Star** and **Watch** events, and configure the matching webhook secret. Set `FRONTEND_URL` to the web origin so CORS and post-sign-in redirects match. Prefer serving the web app and API on the same site (e.g. subdomains) so the session cookie works with `SameSite=Lax`.
- **Health checks and logs:** expose `/actuator/health` for liveness/readiness probes and collect backend logs (including GitHub rate-limit warnings).
- **Mobile later:** the same Expo codebase can target iOS/Android; cookie-based sign-in and `EXPO_PUBLIC_API_URL` are the main pieces to adapt.

## Development Roadmap

- [x] Set up the Expo (React Native) frontend, Spring Boot backend and PostgreSQL database.
- [x] Implement GitHub authentication and profile synchronization.
- [x] Implement user profiles and project submission, editing and deletion.
- [x] Implement the project feed, search and tag filtering.
- [x] Add project image storage (up to 3 images per project via Supabase Storage).
- [x] Implement on-platform activity tracking with duplicate prevention, distinguishing measured visits and clicks from external metrics.
- [x] Integrate GitHub repository statistics.
- [x] Add a personal analytics dashboard (daily activity, per-project totals and external GitHub stats).
- [x] Implement basic security, testing and moderation throughout development.
- [ ] Test the MVP with an initial community of students.
- [x] Determine hosting and deployment requirements.
- [x] Add an additional GitHub integration (star status for signed-in viewers).
- [x] Redesign the frontend around a minimal monochrome shell (Discover / My projects / Insights, project gallery layouts with centered Card Swap, previous-month Project of the month, Trending by current-month stars, account-only followed categories, brand favicon).
- [ ] Implement premium subscriptions in a later phase.

## API References

- [GitHub Users API](https://docs.github.com/en/rest/users/users)
- [GitHub Starring API](https://docs.github.com/en/rest/activity/starring)
- [GitHub Acceptable Use Policies](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)
