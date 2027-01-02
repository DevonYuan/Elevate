# Elevate Backend

Spring Boot (Java 21, Maven) modular monolith.

## Modules

- `auth` – GitHub OAuth sign-in and sessions
- `user` – accounts, profiles, contribution stats, premium status, followed categories
- `project` – project submission, tags, search, feed
- `community` – on-platform activity tracking
- `integration` – GitHub integrations
- `config` – shared configuration

## Running locally

Start PostgreSQL:

```sh
docker compose up -d
```

The defaults in `application.yml` match `compose.yaml` (`elevate` / `elevate` / `secret` on `localhost:5432`).

To run against Supabase instead, copy `.env.example` to `.env` and fill in the values. `application.yml` imports `backend/.env` automatically when the app is started from `backend/`, so no manual exporting is needed:

```sh
./mvnw spring-boot:run
```

## GitHub sign-in

Sign-in, starring and watching use a GitHub **OAuth App**. In the OAuth App settings, set the homepage URL to `http://localhost:8081/` and the callback URL to `http://localhost:8080/login/oauth2/code/github`, then set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env`. Sign-in requests the `read:user`, `notifications` and `public_repo` scopes: `notifications` is required to watch/unwatch repositories and `public_repo` is required to star/unstar public repositories. Members must sign out and sign back in after scopes change so their GitHub access token is re-issued with the new scopes.

To refresh cached star/watcher counts from GitHub webhooks, create and install a GitHub **App** (separate from the OAuth App), enable webhooks with URL `https://<backend-host>/api/webhooks/github` (use Smee or ngrok for local development), subscribe to **Star** and **Watch** events (requires the **Metadata** repository read permission), install the app on the listed repositories, and set `GITHUB_WEBHOOK_SECRET` to the same webhook secret.

- Sign in: `GET /oauth2/authorization/github`
- Current user: `GET /api/auth/me`
- Sign out: `POST /api/auth/logout`

## Projects API

- `GET /api/projects` – list/filter projects (public; supports `q`, `tags`, `sort` = `recent` | `updated` | `trending`, `page`, `size`; trending orders by GitHub stars gained in the current UTC month; responses include `starsThisMonth`)
- `GET /api/projects/{id}` – project details (public)
- `GET /api/projects/stats/weekly` – count of projects shared in the current UTC week plus a per-day breakdown (public)
- `GET /api/projects/project-of-the-month` – previous UTC month's project with the most GitHub stars gained that month as `{ month, project, starsReceived }` (`project` is `null` when no project gained stars that month; public)
- `POST /api/projects` – create a project (authenticated; free accounts limited to 1; tags must exist in the predefined library; `githubUrl` must be a direct public repository link like `https://github.com/owner/repo` — profile links, subpages (`/tree/...`, `/issues`), query strings/fragments, and non-GitHub URLs are rejected, and GitHub is checked to confirm the repository is public)
- `PUT /api/projects/{id}` – update a project (owner only)
- `DELETE /api/projects/{id}` – delete a project and its stored images (owner only)
- `POST /api/projects/{id}/images` – upload an image as multipart field `image` (owner only; max 3 per project, 5 MB each, JPEG/PNG/WEBP/GIF)
- `DELETE /api/projects/{id}/images/{imageId}` – delete an image (owner only)
- `POST /api/projects/{id}/github/refresh` – force-refresh cached GitHub stats and return the updated project (authenticated; rate-limited per member)
- `GET /api/projects/{id}/github/star-status` – whether the signed-in member has starred the project's GitHub repo (authenticated; `{"starred": true|false|null}`; rate-limited per member)
- `GET /api/projects/{id}/github/support-status` – combined star and watch status from GitHub (authenticated; `{"starred": true|false|null, "watching": true|false|null}`)
- `PUT /api/projects/{id}/github/star` – star the project's GitHub repo for the signed-in member using their OAuth token (authenticated; `{"starred": true}`; rate-limited per member)
- `DELETE /api/projects/{id}/github/star` – remove the signed-in member's star from the project's GitHub repo (authenticated; `{"starred": false}`; rate-limited per member)
- `PUT /api/projects/{id}/github/watch` – watch the project's GitHub repo for the signed-in member (authenticated; `{"watching": true}`; rate-limited per member)
- `DELETE /api/projects/{id}/github/watch` – stop watching the project's GitHub repo (authenticated; `{"watching": false}`; rate-limited per member)
- `POST /api/webhooks/github` – GitHub App webhook for `star` and `watch` events (public; requires valid `X-Hub-Signature-256` with `GITHUB_WEBHOOK_SECRET`); evicts cached repository stats so GitHub star/watcher counts refresh
- `GET /api/me/analytics?days=14` – personal analytics for the signed-in member (authenticated; `days` 1–90, default 14)
- `GET /api/me/categories` / `PUT /api/me/categories` – list or replace the categories (predefined tags) the signed-in member follows in the sidebar (authenticated; body `{"tags":["react"]}`; max 20; unknown names return `400`; replaces the whole list)
- `GET /api/users/{githubLogin}` – public profile with projects (public)
- `GET /api/tags?q=&facet=&limit=` – search predefined tags (public; `limit` max 50)

## Feed sorting, trending and weekly stats

`GET /api/projects` supports `sort=recent` (default, newest first),
`sort=updated` (most recently updated first) and `sort=trending` (highest
GitHub stars gained in the **current** UTC month first, ties broken by newest
project). Every project response includes `starsThisMonth`, the current-month
star gain observed for its repository in `github_repository_monthly_stars`.
Only projects whose repository gained at least one star in the current month
are eligible to lead Trending; projects with no gains remain in the feed after
them.

`GET /api/projects/stats/weekly` (public) returns the current UTC calendar
week's shared-project count and a per-day breakdown for Monday to Sunday:
`{ "weekStart": "YYYY-MM-DD", "newProjects": <int>, "days": [{ "date":
"YYYY-MM-DD", "label": "MON", "count": <int> }, ...] }` (7 days, including
zero-count days).

## Project of the month

`GET /api/projects/project-of-the-month` (public) returns the project whose GitHub
repository gained the most stars in the **previous** UTC month, together with
that month (`YYYY-MM`) and the project's `starsReceived` count for it. `project`
is `null` when no project gained stars during that month; ties break by the most
recently updated tracker row. Any visitor can read it — no authentication or
admin configuration is required. Current-month star gains are exposed through
`GET /api/projects?sort=trending` (and `starsThisMonth` on project responses) and
drive the **Trending** tab on the Discover page.

- Monthly star tracking lives in `github_repository_monthly_stars` (migration
  `V15`; `V14` created the earlier manual showcase table which `V15` drops): one
  row per lower-cased `owner/repo` and UTC month (`month`,
  `YYYY-MM`) with `stars_received`, `last_observed_stars` and `updated_at`.
- `GitHubMonthlyStarsTracker` is called by `GitHubStatsService` whenever fresh
  repository statistics are resolved (200 or 304 responses, including forced
  refreshes and webhook-evicted refreshes). The first observation of a
  repository sets a baseline (0 gained); later differences from the last
  observed total are added to the current month. Entering a new month uses the
  previous month's last observed total as the baseline, and net gains are
  clamped at zero. This tracks star growth observed by Elevate during the month
  without needing a GitHub token or per-star timestamps.
- `ProjectOfTheMonthService` maps tracked repositories to projects, requires
  `stars_received > 0`, and returns the normal `ProjectResponse` for the winner
  (activity, cached GitHub stats, tags, images, owner).
- Tests in `project/ProjectOfTheMonthTests` cover the empty/baseline state,
  previous-month selection (current-month gains are ignored), monthly-gain
  winner vs. highest total, updates and star decreases, deletion fallback, and
  cross-month attribution.

## Followed categories

Members follow categories (predefined tags) to control which filters appear in
the sidebar; the sidebar always shows **All projects**.

- **Storage:** `user_followed_categories` (migration `V16`) has a composite
  primary key `(user_id, tag_name)`, a `position` column for follow order,
  `created_at`, a foreign key to `users` with `ON DELETE CASCADE`, and row-level
  security with `anon`/`authenticated` table grants revoked (backend-only access).
- **API:** `GET /api/me/categories` (authenticated) returns the member's followed
  categories in follow order as `TagResponse` objects. `PUT /api/me/categories`
  (authenticated, body `{"tags":["react","docker"]}`) replaces the whole list:
  names are trimmed, lower-cased and de-duplicated, must exist in the predefined
  tag library (otherwise `400 Bad Request`), and at most 20 categories may be
  followed. Anonymous callers receive `401`.
- **Tests:** `user/FollowedCategoryServiceTests` cover ordering/replacement,
  per-member isolation, unknown-category rejection leaving the existing list
  intact, and the 20-category limit.

## Activity tracking

On-platform activity is measured separately from external metrics such as GitHub stars, forks and watchers:

- `POST /api/projects/{id}/activity` – record a `VISIT` or `GITHUB_CLICK` (public; signed-in or anonymous; body `{"type":"VISIT"}`). Returns `{ "visits", "githubClicks" }`.
- Project responses include `activity: { visits, githubClicks }`.
- `GET /api/users/{githubLogin}` returns the member's profile and projects with cached GitHub stats (no separate support counts).

Duplicate prevention: at most one visit and one GitHub click per viewer, project and UTC day. Signed-in viewers are identified by account; anonymous viewers by a salted HMAC hash of IP + user agent (`ACTIVITY_HASH_SALT` in `.env`; a local default is used when unset). Owners' own activity is not recorded. Activity rows are stored in `project_activity` (migration `V9`) and deleted with their project.

## GitHub stars, watchers and webhooks

Stars and watches are applied directly on GitHub, and counts come from GitHub's repository stats (the old `project_support` table was dropped in migration `V13`).

- In-app star/watch actions (`PUT`/`DELETE /api/projects/{id}/github/star`, `PUT`/`DELETE /api/projects/{id}/github/watch`) call GitHub with the member's OAuth App token; no separate support ledger is kept. Starring or watching your own repository counts on GitHub as both given and received, as GitHub reports it.
- GitHub webhooks (`POST /api/webhooks/github`) verify `X-Hub-Signature-256` using `GITHUB_WEBHOOK_SECRET` and handle `star` and `watch` events by evicting cached repository stats so the next read refreshes GitHub's star/watcher counts. `ping` deliveries are accepted.
- `GET /api/projects/{id}/github/support-status` returns the signed-in member's current star and watch status from GitHub.
- GitHub App setup: install the app on project repositories, subscribe to **Star** and **Watch** events, and forward webhooks (Smee/ngrok locally) to `/api/webhooks/github`.

## Personal analytics

`GET /api/me/analytics?days=14` (authenticated) returns the signed-in member's analytics: all-time totals (`totalVisits`, `totalGithubClicks`, `totalStars`, `totalForks`, `totalWatchers`), a `daily` series of `{ date, visits, githubClicks }` for the requested UTC-day window (1–90 days, default 14, clamped), and a `projects` breakdown with visits, GitHub clicks and cached GitHub stats (`stars`/`forks`/`watchers` are `null` when unavailable).

## Security, rate limits and moderation

- Rate limiting uses an in-memory fixed-window `RateLimiter`: `app.rate-limit.activity-per-minute` (default 60, per client IP, `0` disables) for `POST /api/projects/{id}/activity`, `app.rate-limit.github-refresh-per-hour` (default 30, per member, `0` disables) for `POST /api/projects/{id}/github/refresh`, `app.rate-limit.github-star-status-per-minute` (default 30, per member, `0` disables) for `GET /api/projects/{id}/github/star-status` and `support-status`, `app.rate-limit.github-star-per-minute` (default 30, per member, `0` disables) for `PUT`/`DELETE /api/projects/{id}/github/star`, and `app.rate-limit.github-watch-per-minute` (default 30, per member, `0` disables) for `PUT`/`DELETE /api/projects/{id}/github/watch`. Exceeding a limit returns `429 Too Many Requests`.
- `ProjectContentModeration` rejects project titles/descriptions with blocked abusive terms (zero-width characters are stripped first), 12+ repeated identical characters, control characters, or more than 3 links (`400 Bad Request`).
- All mutating endpoints require authentication and ownership checks where applicable (star/watch/support-status only require the member's own OAuth session, not project ownership); the webhook endpoint requires a valid HMAC signature. See `ProjectSecurityTests`, `ProjectActivityRateLimitTests`, `ProjectModerationTests`, `GitHubWebhookControllerTests`, and `MemberAnalyticsServiceTests`.

## GitHub repository statistics

Public repository stats (stars, forks and watchers) are fetched from `GET https://api.github.com/repos/{owner}/{repo}` and cached in `github_repository_cache` (migrations `V10` and `V11`), keyed by lower-cased `owner/repo`. Watchers use GitHub's `subscribers_count` field (`watchers_count` is a legacy alias for stars).

- Project responses include `githubStats: { repository, stars, forks, watchers, fetchedAt }` (`null` when unavailable).
- `POST /api/projects/{id}/github/refresh` (authenticated) bypasses the cache TTL for one project and returns the updated project.
- `GET /api/projects/{id}/github/star-status` (authenticated) checks whether the signed-in member has starred the repository via `GET /user/starred/{owner}/{repo}` using their OAuth access token (`true` = 204, `false` = 404, `null` = unavailable/error).
- `GET /api/projects/{id}/github/support-status` (authenticated) returns both star and watch status from GitHub.
- `PUT /api/projects/{id}/github/star` (authenticated) stars the repository via `PUT /user/starred/{owner}/{repo}` (`{"starred": true}`); `DELETE /api/projects/{id}/github/star` unstars it (`{"starred": false}`). Requires the `public_repo` OAuth scope.
- `PUT /api/projects/{id}/github/watch` (authenticated) watches the repository and `DELETE` unwatches it. Watch status and updates use GitHub's GraphQL `viewerSubscription` / `updateSubscription` (state `SUBSCRIBED`/`UNSUBSCRIBED`) with the member's GitHub OAuth App access token. Requires the `notifications` OAuth scope; GitHub App user tokens cannot change watch state, and the REST `/repos/{owner}/{repo}/subscription` endpoints are not used.
- Star/watch GitHub failures map to `401` (token unavailable/expired), `403` (GitHub refusal/missing OAuth scope), `404` (project or repository not found or the authorization lacks access — GitHub returns 404 for starring without `public_repo`), and `502` (GitHub unavailable).
- Cached rows are refreshed after `GITHUB_STATS_TTL` (default `PT10M`) using ETag conditional requests; refreshes run concurrently on virtual threads. GitHub failures fall back to stale cached values, and a 404 is cached as unavailable until the TTL expires. Star/watch webhooks evict cached rows for that repository.
- Optional `.env` settings: `GITHUB_API_TOKEN` (raises the GitHub rate limit from 60/h to 5000/h), `GITHUB_WEBHOOK_SECRET`, `GITHUB_STATS_TTL`, `GITHUB_API_BASE_URL` (default `https://api.github.com`), `GITHUB_CONNECT_TIMEOUT` (`PT2S`), `GITHUB_READ_TIMEOUT` (`PT3S`), `GITHUB_STAR_STATUS_RATE_LIMIT_PER_MINUTE` (default 30, `0` disables), `GITHUB_STAR_RATE_LIMIT_PER_MINUTE` (default 30, `0` disables), `GITHUB_WATCH_RATE_LIMIT_PER_MINUTE` (default 30, `0` disables).

## Project image storage

Images are stored in a public Supabase Storage bucket named `project-images` and metadata is stored in the `project_images` table (migration `V8`). Configure these in `.env`:

- `SUPABASE_URL` – project URL (for example `https://<ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` – server-side service role key; never expose this to the frontend
- `SUPABASE_STORAGE_BUCKET` – bucket name (defaults to `project-images`)

The bucket must allow public reads and can be created via the Storage API or Supabase Dashboard with a 5 MB file size limit and `image/jpeg`, `image/png`, `image/webp`, `image/gif` allowed MIME types. The backend uploads/deletes objects with the service role key; no Storage RLS policies are needed because clients never access the bucket directly for writes.

## Testing

Backend tests live in `src/test/java` and use JUnit 5, Spring Boot Test, AssertJ
and MockMvc.

```sh
./mvnw test                                              # full suite (103 tests; requires Docker for Testcontainers)
./mvnw -Dtest=E2eTestSupportGuardTests test              # guard unit tests only (no Docker needed)
./mvnw -Dtest=ProjectSecurityTests test                  # single test class
./mvnw -Dtest=ProjectSecurityTests#onlyOwnerCanModifyProject test  # single test method
```

- **Test infrastructure:** `TestcontainersConfiguration` provides an ephemeral
  PostgreSQL container (`@ServiceConnection`), an `InMemoryStorageService` and
  an `InMemoryGitHubClient` double. Integration tests use `@SpringBootTest`,
  `@ActiveProfiles("test")` and (for web tests) `@AutoConfigureMockMvc`; the
  `test` profile overrides GitHub OAuth credentials in
  `src/test/resources/application-test.yml`. No real GitHub or Supabase calls
  are made.
- **Coverage areas:** `user/*` (profiles and followed categories), `project/*`
  (creation, tags, moderation, images, ownership/security, feed sorting/trending,
  weekly stats, project-of-the-month monthly star tracking), `community/*`
  (activity deduplication, rate limiting, analytics), `integration/*` (GitHub
  REST/GraphQL client, stats caching/ETags, star/watch endpoints, webhook HMAC
  verification), `config/RateLimiterTests` and `config/E2eTestSupportGuardTests`.
- **E2E safety guard tests:** `config/E2eTestSupportGuardTests` contains 13 unit
  tests verifying that `E2eTestSupportGuard` refuses unsafe configuration
  (production profile active, remote database host, database not named as a
  test database, real GitHub OAuth/API endpoints, non-local frontend/storage
  URLs, test-support flag disabled) and that the guard bean is absent outside
  the `e2e` profile.
- **Browser-level coverage:** the multi-user Playwright suite in
  [`../e2e`](../e2e/README.md) exercises end-to-end flows against the real
  backend. The `e2e` Spring profile below is only used by that stack.

## End-to-end test profile (`e2e`)

The Playwright E2E stack in [`../e2e`](../e2e/README.md) starts the backend with
`--spring.profiles.active=e2e`. That profile (`src/main/resources/application-e2e.yml`)
points the database, OAuth2 provider endpoints, GitHub API base URL and frontend
URL at local test services (fake GitHub on `127.0.0.1:19090`, dedicated
`elevate_e2e` PostgreSQL). Rate limits are raised and the storage URL is blank so
no real external service is reachable. Environment overrides are documented in
`e2e/README.md`; the backend process runs from the repository's `e2e/` directory
so `backend/.env` is not imported, and GitHub/Supabase env values are blanked in
its environment.

`config/E2eTestSupportGuard` (only registered under the `e2e` profile) refuses to
start the application unless `app.test-support.enabled=true`, no
`prod`/`production` profile is active, the datasource is loopback and named like
a test database, and every GitHub/auth/frontend/storage URL is loopback. Unit
tests in `config/E2eTestSupportGuardTests` verify these refusals and that the
guard bean does not exist outside the `e2e` profile. Do not activate the `e2e`
profile against real GitHub or production data.
