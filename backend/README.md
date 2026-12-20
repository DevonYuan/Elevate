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

To run against Supabase instead, copy `.env.example` to `.env`, fill in the values, and export them:

```sh
set -a && source .env && set +a
./mvnw spring-boot:run
```

Run tests (requires Docker for Testcontainers):

```sh
./mvnw test
```
