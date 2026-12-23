# Elevate Backend

Spring Boot (Java 21, Maven) modular monolith.

## Modules

- `auth` – GitHub OAuth sign-in and sessions
- `user` – accounts, profiles, contribution stats, premium status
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

Sign-in uses the GitHub App's OAuth flow. In the GitHub App settings, set the callback URL to `http://localhost:8080/login/oauth2/code/github-app` and set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `.env`.

- Sign in: `GET /oauth2/authorization/github-app`
- Current user: `GET /api/auth/me`
- Sign out: `POST /api/auth/logout`

## Projects API

- `GET /api/projects` – list/filter projects (public; supports `q`, `tags`, `page`, `size`)
- `GET /api/projects/{id}` – project details (public)
- `POST /api/projects` – create a project (authenticated; free accounts limited to 1; tags must exist in the predefined library)
- `PUT /api/projects/{id}` – update a project (owner only)
- `DELETE /api/projects/{id}` – delete a project and its stored images (owner only)
- `POST /api/projects/{id}/images` – upload an image as multipart field `image` (owner only; max 3 per project, 5 MB each, JPEG/PNG/WEBP/GIF)
- `DELETE /api/projects/{id}/images/{imageId}` – delete an image (owner only)
- `POST /api/projects/{id}/github/refresh` – force-refresh cached GitHub stats and return the updated project (authenticated; rate-limited per member)
- `GET /api/projects/{id}/github/star-status` – whether the signed-in member has starred the project's GitHub repo (authenticated; `{"starred": true|false|null}`; rate-limited per member)
- `GET /api/me/analytics?days=14` – personal analytics for the signed-in member (authenticated; `days` 1–90, default 14)
- `GET /api/users/{githubLogin}` – public profile with projects (public)
- `GET /api/tags?q=&facet=&limit=` – search predefined tags (public; `limit` max 50)

## Activity tracking

On-platform activity is measured separately from external metrics such as GitHub stars and forks:

- `POST /api/projects/{id}/activity` – record a `VISIT` or `GITHUB_CLICK` (public; signed-in or anonymous; body `{"type":"VISIT"}`). Returns `{ "visits", "githubClicks" }`.
- Project responses include `activity: { visits, githubClicks }`.
- `GET /api/users/{githubLogin}` includes `supportGiven` and `supportReceived` (deduplicated member activity on other members' projects and on their own projects).

Duplicate prevention: at most one visit and one GitHub click per viewer, project and UTC day. Signed-in viewers are identified by account; anonymous viewers by a salted HMAC hash of IP + user agent (`ACTIVITY_HASH_SALT` in `.env`; a local default is used when unset). Owners' own activity is not recorded. Activity rows are stored in `project_activity` (migration `V9`) and deleted with their project.

## Personal analytics

`GET /api/me/analytics?days=14` (authenticated) returns the signed-in member's analytics: `supportGiven`, `supportReceived`, all-time totals (`totalVisits`, `totalGithubClicks`, `totalStars`, `totalForks`), a `daily` series of `{ date, visits, githubClicks }` for the requested UTC-day window (1–90 days, default 14, clamped), and a `projects` breakdown with visits, GitHub clicks and cached GitHub stats (`stars`/`forks` are `null` when unavailable).

## Security, rate limits and moderation

- Rate limiting uses an in-memory fixed-window `RateLimiter`: `app.rate-limit.activity-per-minute` (default 60, per client IP, `0` disables) for `POST /api/projects/{id}/activity`, `app.rate-limit.github-refresh-per-hour` (default 30, per member, `0` disables) for `POST /api/projects/{id}/github/refresh`, and `app.rate-limit.github-star-status-per-minute` (default 30, per member, `0` disables) for `GET /api/projects/{id}/github/star-status`. Exceeding a limit returns `429 Too Many Requests`.
- `ProjectContentModeration` rejects project titles/descriptions with blocked abusive terms (zero-width characters are stripped first), 12+ repeated identical characters, control characters, or more than 3 links (`400 Bad Request`).
- All mutating endpoints require authentication and direct ownership checks; see `ProjectSecurityTests`, `ProjectActivityRateLimitTests`, `ProjectModerationTests`, and `MemberAnalyticsServiceTests`.

## GitHub repository statistics

Public repository stats (stars and forks) are fetched from `GET https://api.github.com/repos/{owner}/{repo}` and cached in `github_repository_cache` (migration `V10`), keyed by lower-cased `owner/repo`.

- Project responses include `githubStats: { repository, stars, forks, fetchedAt }` (`null` when unavailable).
- `POST /api/projects/{id}/github/refresh` (authenticated) bypasses the cache TTL for one project and returns the updated project.
- `GET /api/projects/{id}/github/star-status` (authenticated) checks whether the signed-in member has starred the repository via `GET /user/starred/{owner}/{repo}` using their OAuth access token (`true` = 204, `false` = 404, `null` = unavailable/error). Informational only; not used for support metrics.
- Cached rows are refreshed after `GITHUB_STATS_TTL` (default `PT10M`) using ETag conditional requests; refreshes run concurrently on virtual threads. GitHub failures fall back to stale cached values, and a 404 is cached as unavailable until the TTL expires.
- Optional `.env` settings: `GITHUB_API_TOKEN` (raises the GitHub rate limit from 60/h to 5000/h), `GITHUB_STATS_TTL`, `GITHUB_API_BASE_URL` (default `https://api.github.com`), `GITHUB_CONNECT_TIMEOUT` (`PT2S`), `GITHUB_READ_TIMEOUT` (`PT3S`), `GITHUB_STAR_STATUS_RATE_LIMIT_PER_MINUTE` (default 30, `0` disables).

## Project image storage

Images are stored in a public Supabase Storage bucket named `project-images` and metadata is stored in the `project_images` table (migration `V8`). Configure these in `.env`:

- `SUPABASE_URL` – project URL (for example `https://<ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` – server-side service role key; never expose this to the frontend
- `SUPABASE_STORAGE_BUCKET` – bucket name (defaults to `project-images`)

The bucket must allow public reads and can be created via the Storage API or Supabase Dashboard with a 5 MB file size limit and `image/jpeg`, `image/png`, `image/webp`, `image/gif` allowed MIME types. The backend uploads/deletes objects with the service role key; no Storage RLS policies are needed because clients never access the bucket directly for writes.

Run tests (requires Docker for Testcontainers):

```sh
./mvnw test
```
