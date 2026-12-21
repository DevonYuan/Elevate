# Elevate Backend

Spring Boot (Java 21, Maven) modular monolith.

## Modules

- `auth` – GitHub OAuth sign-in and sessions
- `user` – accounts, profiles, contribution stats, premium status
- `project` – project submission, tags, search, feed
- `community` – on-platform activity tracking
- `integration` – GitHub and Instagram integrations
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

- `GET /api/projects` – list projects (public)
- `GET /api/projects/{id}` – project details (public)
- `POST /api/projects` – create a project (authenticated; free accounts limited to 1; tags must exist in the predefined library)
- `PUT /api/projects/{id}` – update a project (owner only)
- `DELETE /api/projects/{id}` – delete a project (owner only)
- `GET /api/users/{githubLogin}` – public profile with projects (public)
- `GET /api/tags?q=&facet=&limit=` – search predefined tags (public; `limit` max 50)

Run tests (requires Docker for Testcontainers):

```sh
./mvnw test
```
