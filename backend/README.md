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
- `POST /api/projects/{id}/github/refresh` – force-refresh cached GitHub stats and return the updated project (authenticated)
- `GET /api/users/{githubLogin}` – public profile with projects (public)
- `GET /api/tags?q=&facet=&limit=` – search predefined tags (public; `limit` max 50)

## Activity tracking

On-platform activity is measured separately from external metrics such as GitHub stars and forks:

- `POST /api/projects/{id}/activity` – record a `VISIT` or `GITHUB_CLICK` (public; signed-in or anonymous; body `{"type":"VISIT"}`). Returns `{ "visits", "githubClicks" }`.
- Project responses include `activity: { visits, githubClicks }`.
- `GET /api/users/{githubLogin}` includes `supportGiven` and `supportReceived` (deduplicated member activity on other members' projects and on their own projects).

Duplicate prevention: at most one visit and one GitHub click per viewer, project and UTC day. Signed-in viewers are identified by account; anonymous viewers by a salted HMAC hash of IP + user agent (`ACTIVITY_HASH_SALT` in `.env`; a local default is used when unset). Owners' own activity is not recorded. Activity rows are stored in `project_activity` (migration `V9`) and deleted with their project.

## GitHub repository statistics

Public repository stats (stars and forks) are fetched from `GET https://api.github.com/repos/{owner}/{repo}` and cached in `github_repository_cache` (migration `V10`), keyed by lower-cased `owner/repo`.

- Project responses include `githubStats: { repository, stars, forks, fetchedAt }` (`null` when unavailable).
- `POST /api/projects/{id}/github/refresh` (authenticated) bypasses the cache TTL for one project and returns the updated project.
- Cached rows are refreshed after `GITHUB_STATS_TTL` (default `PT10M`) using ETag conditional requests; refreshes run concurrently on virtual threads. GitHub failures fall back to stale cached values, and a 404 is cached as unavailable until the TTL expires.
- Optional `.env` settings: `GITHUB_API_TOKEN` (raises the GitHub rate limit from 60/h to 5000/h), `GITHUB_STATS_TTL`, `GITHUB_API_BASE_URL` (default `https://api.github.com`), `GITHUB_CONNECT_TIMEOUT` (`PT2S`), `GITHUB_READ_TIMEOUT` (`PT3S`).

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
