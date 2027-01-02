# Elevate Frontend (React Native + Expo)

The frontend is a React Native application built with [Expo](https://expo.dev) and TypeScript. It currently runs as a web app through Expo Web (`react-native-web`) at http://localhost:8081. The same components are written with React Native primitives (`View`, `Text`, `Pressable`, `TextInput`, `StyleSheet`) so iOS and Android builds can be added later with minimal code changes.

## Prerequisites

- **Node.js 20+ and npm** — required to install dependencies and run the app.
- **No global Expo CLI needed** — use `npx expo` or the npm scripts below.
- For the web app: nothing else is required.
- For future native development (optional today): the [Expo Go](https://expo.dev/go) app on a device, and/or Xcode (iOS) and Android Studio (Android).

## Dependencies

Install everything with npm from the `frontend/` directory:

```sh
cd frontend
npm install
```

The direct dependencies declared in `package.json` are:

| Package | Purpose |
| --- | --- |
| `expo` | Expo SDK (Metro bundler, CLI, runtime) |
| `expo-blur` | Blurred backdrop for the project detail modal |
| `expo-image-picker` | Selecting up to 3 project images on web and native |
| `expo-status-bar` | Status bar control that works across platforms |
| `react` / `react-dom` | React renderer and web renderer |
| `react-native` | Cross-platform UI primitives |
| `react-native-web` | Runs React Native components in the browser |
| `@expo/metro-runtime` | Web support for Expo's Metro bundler |
| `react-native-safe-area-context` | Safe-area handling for notches and home indicators |

Dev dependencies: `typescript`, `@types/react`, `@types/react-dom`, and `oxlint` (linting).

When adding a new Expo/React Native library, install it with Expo so versions match the SDK:

```sh
npx expo install <package>
```

## Running locally

Start the Spring Boot backend first (it listens on http://localhost:8080). Then:

```sh
npm run dev        # same as: npm run web
```

The app runs at http://localhost:8081. It calls the backend at http://localhost:8080 by default.

### Configuration

- **`EXPO_PUBLIC_API_URL`** (optional) — base URL of the Spring Boot backend. Defaults to `http://localhost:8080` on web/iOS and `http://10.0.2.2:8080` on the Android emulator. Put local overrides in `frontend/.env.local` (gitignored), for example `EXPO_PUBLIC_API_URL=http://localhost:8080`.
- **Backend CORS and redirects** — the backend allows the origin configured by `FRONTEND_URL` in `backend/.env`. For local development it should be `http://localhost:8081/` (the default in `backend/.env.example`). Also set the GitHub OAuth App homepage URL to `http://localhost:8081/`; the OAuth callback stays at `http://localhost:8080/login/oauth2/code/github`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` / `npm run web` | Start the Expo web dev server on port 8081 |
| `npm start` | Start the Expo dev server (choose a platform interactively) |
| `npm run ios` | Start on the iOS simulator (requires Xcode) |
| `npm run android` | Start on an Android emulator/device (requires Android Studio) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run lint` | Run `oxlint` |
| `npm run build` | Type-check and export a static web build to `dist/` |

## Testing

There is no standalone frontend unit-test runner. The frontend quality gates are:

```sh
npm run typecheck   # TypeScript
npm run lint        # oxlint
npm run build       # type-check + static Expo web export to dist/
```

End-to-end browser tests live in the sibling [`e2e/`](../e2e/README.md)
Playwright package. That stack builds this app with
`npx expo export --platform web --output-dir dist-e2e` (with
`EXPO_PUBLIC_API_URL` pointing at the E2E backend) and drives it with isolated
authenticated browser contexts. Keep the following test hooks stable — the E2E
helpers depend on them:

| Area | Hook |
| --- | --- |
| Project form inputs (`ProjectForm`) | `accessibilityLabel` values `"Project title"`, `"Project description"`, `"GitHub repository URL"` |
| Discover feed search (top bar) | `accessibilityLabel="Search projects"` |
| Project of the month hero (`ExploreFeed`) | `testID="project-of-the-month"`, `project-of-the-month-title`, `project-of-the-month-stars`, `project-of-the-month-empty`; clickable row with accessible name `View <title> project` |
| Gallery controls (`ExploreFeed`) | `Previous` / `Next project` buttons, `Project gallery layout` selector |
| Categories (`CategoryPickerModal` / sidebar) | `Search categories` input, `Add categories` button, `All projects` filter |
| Detail panel (`DetailPanel`) | `testID="detail-panel-title"` |
| Tag picker (`TagPicker`) | input `accessibilityLabel={placeholder}` |
| Analytics summary tiles (`AnalyticsPanel`) | `testID="analytics-total-visits"`, `...-githubClicks`, `...-stars`, `...-forks`, `...-watchers` |
| Analytics project rows (`AnalyticsPanel`) | `testID="analytics-project-<projectId>"`, `...-activity`, `...-github` |
| Project cards (`ProjectCard`) | `testID="project-<projectId>-activity"` (visits/GitHub clicks summary) and `testID="project-<projectId>-github-stats"` (stars/forks/watchers summary) |
| Project detail modal (`ProjectDetailModal`) | `testID="project-detail-modal"`, `detail-activity-summary`, `detail-github-summary`, `refresh-github-stats`, and `star-toggle` / `watch-toggle` on the support buttons |
| Shared `Button` | optional `testID` prop, forwarded to `Pressable` |

On web, React Native `testID` renders as `data-testid` and `accessibilityLabel`
as `aria-label`. The E2E statistics helpers (`e2e/src/support/stats.ts`) parse the
summary text rendered by the card/modal hooks (for example `12 stars · 3 forks ·
5 watchers`), so keep those summary strings intact when changing markup. See
[`e2e/README.md`](../e2e/README.md) for the Playwright setup, commands and
failure artifacts.

## Project structure

- `index.ts` — registers the root component with Expo.
- `src/App.tsx` — landing page and signed-in dashboard.
- `src/api.ts` — API client, backend base URL, GitHub sign-in URL, activity tracking (`recordProjectActivity`), project detail refresh (`getProject`), GitHub stats refresh (`refreshProjectGitHubStats`), support status/actions (`getProjectSupportStatus`, `setProjectStarred`, `setProjectWatching`) and personal analytics (`getMyAnalytics`). This is the single place to adjust when moving to a different host or native auth.
- `src/activity.ts` — formatting for measured on-platform activity (visits and GitHub clicks) and external GitHub stats (stars, forks and watchers).
- `src/theme.tsx` — dark/light/system palettes (matching `docs/ui-mockups/Elevate-Gallery-Concepts.html`), `ThemeProvider`, `useTheme`, and the injected web stylesheet (CSS variables, hover/spotlight effects, animations).
- `src/web.ts` — web-only `data-elevate` attribute helper.
- `src/components/` — `AnalyticsPanel`, `Button`, `CategoryPickerModal`, `DetailPanel`, `Dialog`, `ExploreFeed`, `MyProjectsPage`, `ProjectCard`, `ProjectDetailModal`, `ProjectForm`, `TagPicker` (all React Native components). The app shell has **Discover**, **My projects** and **Insights** navigation, a searchable **+ Add categories** sidebar (followed categories persisted per account through `GET`/`PUT /api/me/categories`; anonymous visitors are asked to sign in instead), a plain **Project of the month** panel for the previous UTC month (label, featured project, stars gained, `View project` link — no canvas or gradient effects), and **Explore/Trending/Recent** tabs where Trending orders projects by GitHub stars gained in the current month. `ExploreFeed` includes the switchable gallery layouts (Card Swap, 3D Cover Flow, Fan Deck, Filmstrip, grid), and `DetailPanel` shows the selected project with real GitHub metrics plus this week's new-project activity from `GET /api/projects/stats/weekly`. Clicking a card opens `ProjectDetailModal`, a large detail view over a blurred, dimmed backdrop. `ProjectForm` supports selecting up to 3 images via `expo-image-picker` or by dragging and dropping images on web (`ImageDropZone.web.tsx`; `ImageDropZone.tsx` is the native fallback). On web, drops are accepted anywhere on the page while the form is open, a full-page overlay confirms the drop target, and images dragged from another browser tab or web page are supported when the source permits fetching. Image validation errors are shown directly under the drop zone. Project cards and the detail modal display measured visits and GitHub clicks (“Measured on Elevate”); opening a project's detail modal records a visit and clicking a GitHub repository link records a click (deduplicated by the backend). They also show cached external GitHub stats (“N stars · M forks · K watchers · External (GitHub)”), and signed-in members get a **Refresh** action in the modal to force a GitHub stats refresh plus `★ Star on GitHub` / `★ Starred — click to unstar` and `Watch on GitHub` / `Watching — click to unwatch` buttons. The buttons reflect the member's current star/watch state on GitHub and apply changes directly on GitHub; GitHub's own star and watcher counts are shown on cards and in the modal. On-platform visits and GitHub clicks remain separate measured activity.
- `src/types.ts` — shared API types.
- `app.json` — Expo app configuration (name, icons, web settings).
- `env.d.ts` — typing for `EXPO_PUBLIC_*` environment variables.

## Mobile notes

The UI is already built with React Native primitives, so adding iOS/Android mainly involves running `npm run ios` or `npm run android`. Two web-specific pieces are isolated for that transition:

- **Sign-in** — on web the app redirects to the backend OAuth endpoint in the same tab. On native, the app opens the URL via `Linking`, and cookie-based session auth will need to be adapted (e.g. a deep-link callback or token-based session).
- **API base URL** — configured through `EXPO_PUBLIC_API_URL` in `src/api.ts`.
