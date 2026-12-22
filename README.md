# What Is the App? 
This is an online platform for computer science students and developers to share technical projects. The goal is for members to maximize the metrics that measure the success of their projects, such as views, stars and forks on GitHub, etc. 


# What Problem Does This Solve? 
In this day and age, being qualified for a job does not necessarily mean you are going to get it. The tech job market is incredibly saturated and competitive. One of the most powerful ways one can stand out from the competition is to build something a measurable impact, such as a high number of downloads, active users, and / or traction across GitHub or social media platforms. 


# How Is This Different From Existing Apps? 
Unlike project sharing platforms, the goal is not to provide feedback that improves the project. It is to give the users the abilty to claim on their resume that they scaled an app to X users, has Y stars on GitHub, Z likes and views across social media platforms, etc. It is to help people who have already put in the work to build an app, finish the next step to stand out amongst the crowd, which is to accumulate traction online. 


# Core Values + Legal Concerns and How to Address Them 
It is against the rules to artificially exchange likes and use burner accounts / bots. This project is built for humans, to help each other through difficult times. It is for struggling CS students to help each other strengthen their resumes. This ties directly into our core values: 
1. This is not pay to win. Users may share projects each other on the app, but there is and there will never be an option to pay money in order to make your projects appear as recommended to everyone else. Everyone deserves a fair chance. 
2. Public contribution information: This exists to address the free rider problem. There will come along selfish people who only want to reap the benefits but do not want to conribute and help support others. So for all users, the amount of support given vs received will be on display. 
3. Top builders (who have gained the most support) and top contributors will not be given any preferential treament, such as a "featured" page where people's projects are shared and given more priority over others. This is to prevent people from grinding, and consequently providing artifical support just to place higher on a leaderboard. Rather, users must add tags that categorize and describe their project, so people can explore projects of different niches. In short, there are no rewards for contributing and support is provided purely in good faith. 


# Integrations 
For the base app that is first released, we will start with GitHub, and ideally introduce connectors for users to procure their own platform that smoothly integrates their own existing profiles. 


# Monetization 
Browing and exploring the app should be completely free. Supporting people's apps by clicking on the links to GitHub repos or social media posts is also completely allowed. In that case you are just being redirected to another site. Creating an account to share contributions should also be completely free. Due to hosting costs (and, I will be honest, because I want to make some profit), free users will be limited to sharing 1 project for each account. Premium users who pay a monthly fee will be able to share multiple projects. The exact numbers regarding pricing details will be determined elsewhere. 

# Tech Stack

- Frontend: React Native with Expo (currently running as an Expo Web app; iOS and Android builds can reuse the same codebase later), with React Bits for UI components and animations.
- Backend: Java with Spring Boot.
- Database: PostgreSQL.
- API: REST with JSON.
- Storage: Supabase Storage bucket (`project-images`) for up to 3 images per project.
- Hosting: To be determined later.

Proposed supporting technologies: TypeScript and Expo for the frontend, Spring Security for authentication, Spring Data JPA for database access, Flyway for database migrations, Maven for dependency management, and Docker Compose for local database development.

# Development

The application will initially use a modular monolith, with a React frontend communicating with a single Spring Boot backend. The backend will handle authentication, users, projects, community activity and external platform integrations through separate modules. PostgreSQL will store application data.

## Running Locally

Prerequisites: Java 21+ (the Maven wrapper is included), Node.js 20+ and npm, a Supabase project, and a GitHub App for sign-in. Docker is only required to run the backend tests (Testcontainers). No global Expo CLI install is required — Expo runs through `npx` and the npm scripts. Xcode and Android Studio are only needed later if you want to run native iOS/Android builds.

### Backend

```sh
cd backend
# first time only: create .env from the example, then fill in Supabase + GitHub App values
[ -f .env ] || cp .env.example .env
./mvnw spring-boot:run
```

> **Warning:** Do not run `cp .env.example .env` if `backend/.env` already exists — it will overwrite your Supabase and GitHub App credentials with blanks.

- `backend/.env` is loaded automatically; no need to export variables manually.
- Flyway migrations run on startup, and the API listens on http://localhost:8080.
- Set your GitHub App callback URL to `http://localhost:8080/login/oauth2/code/github-app` and the GitHub App homepage URL to `http://localhost:8081/`.
- Keep `FRONTEND_URL=http://localhost:8081/` in `backend/.env`; it is used for post-sign-in redirects and to allow the Expo web origin via CORS.
- For project images, also set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `SUPABASE_STORAGE_BUCKET` (default `project-images`) in `backend/.env`.
- Supabase's direct database host is IPv6-only; if your network lacks IPv6, use the session pooler connection details (host `aws-<n>-<region>.pooler.supabase.com`, port `5432`, user `postgres.<project-ref>`).

Run backend tests (requires Docker):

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
- `page` — zero-based page number (default `0`).
- `size` — page size between 1 and 50 (default `20`).

Responses are currently ordered newest first and have the shape:

```json
{ "items": [], "page": 0, "size": 20, "total": 0, "hasMore": false }
```

On the frontend, the Explore feed (`frontend/src/components/ExploreFeed.tsx`) provides debounced text search, tag filters backed by the predefined tag library, result counts, and "Load more" pagination. It is available to signed-out visitors below the landing hero and to signed-in users via the Explore tab. Clicking a project card opens a large detail modal (`ProjectDetailModal.tsx`) over a dimmed, blurred backdrop; it closes via the close button, clicking outside the panel, or Escape on web.

## Project Images

Each project can store up to **3 images** in a public Supabase Storage bucket named `project-images` (path pattern `projects/{projectId}/{imageId}.{ext}`). Supported formats are JPEG, PNG, WEBP, and GIF with a **5 MB** maximum per image. Image metadata is stored in PostgreSQL (`project_images`, migration `V8`).

Backend configuration in `backend/.env`:

- `SUPABASE_URL` — Supabase project URL (`https://<project-ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — server-side service role key; never expose it to the frontend
- `SUPABASE_STORAGE_BUCKET` — bucket name (defaults to `project-images`)

The bucket must be public for reads and configured with the same file size/MIME restrictions. Image management is owner-only:

- `POST /api/projects/{id}/images` — multipart upload with form field `image`
- `DELETE /api/projects/{id}/images/{imageId}` — remove an image

Deleting an image or project removes the corresponding storage objects. The frontend uses `expo-image-picker` (the **Add images** button in the project form), supports dragging and dropping images on web, and displays the images in project cards. While the project form is open, files can be dropped anywhere on the page (a full-page overlay confirms the drop target), and images dragged directly from another browser tab or web page are fetched and added too when the source allows it. Validation messages for rejected drops appear directly under the drop zone.

## GitHub Integration

- Allow users to authenticate using GitHub.
- Retrieve the authenticated user's account information through the GitHub API (`GET /user`), including their stable GitHub ID, username, display name, profile URL and profile picture URL (`avatar_url`).
- Store the profile information in PostgreSQL and display the profile picture directly from its URL. Refresh the information at sign-in; a manual refresh may be added later.
- Retrieve and cache public repository information, including star counts.
- GitHub supports checking an authorized user's current star status through `GET /user/starred/{owner}/{repo}`, with appropriate read permissions. This cannot establish whether the star originated from this app or whether it is genuine. Any individual verification feature should be evaluated against GitHub's policies and must not be used to incentivize artificial engagement or reciprocal starring.

## Development Roadmap

- [x] Set up the Expo (React Native) frontend, Spring Boot backend and PostgreSQL database.
- [x] Implement GitHub authentication and profile synchronization.
- [x] Implement user profiles and project submission, editing and deletion.
- [x] Implement the project feed, search and tag filtering.
- [x] Add project image storage (up to 3 images per project via Supabase Storage).
- [ ] Implement on-platform activity tracking with duplicate prevention, distinguishing measured visits and clicks from external metrics.
- [ ] Integrate GitHub repository statistics.
- [ ] Implement basic security, testing and moderation throughout development.
- [ ] Test the MVP with an initial community of students.
- [ ] Determine hosting and deployment requirements.
- [ ] Implement premium subscriptions and additional integrations in a later phase.

## API References

- [GitHub Users API](https://docs.github.com/en/rest/users/users)
- [GitHub Starring API](https://docs.github.com/en/rest/activity/starring)
- [GitHub Acceptable Use Policies](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies)
