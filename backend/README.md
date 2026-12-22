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
- `GET /api/users/{githubLogin}` – public profile with projects (public)
- `GET /api/tags?q=&facet=&limit=` – search predefined tags (public; `limit` max 50)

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
