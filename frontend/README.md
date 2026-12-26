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
| `expo-constants` | Detects the Metro/dev host to derive the LAN backend URL |
| `expo-image-picker` | Selecting up to 3 project images on web and native |
| `expo-secure-store` | Stores the native mobile bearer session token |
| `expo-status-bar` | Status bar control that works across platforms |
| `expo-web-browser` | Opens the browser-assisted GitHub sign-in flow on native |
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

- **`EXPO_PUBLIC_API_URL`** (optional) — base URL of the Spring Boot backend. When unset, web/iOS fall back to `http://localhost:8080` and Android emulators to `http://10.0.2.2:8080`; dev runs on a physical phone infer the computer's LAN host (`http://<LAN-IP>:8080`) from the Metro host (native) or page hostname (web). Put local overrides in `frontend/.env.local` (gitignored), for example `EXPO_PUBLIC_API_URL=http://localhost:8080`.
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
| Explore feed search (`ExploreFeed`) | `accessibilityLabel="Search projects"` |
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
- `src/theme.ts` — shared colors and layout constants.
- `src/components/` — `AnalyticsPanel`, `Button`, `ExploreFeed`, `ProjectCard`, `ProjectDetailModal`, `ProjectForm`, `TagPicker` (all React Native components). The signed-in dashboard has **Your projects**, **Explore** and **Analytics** tabs; `AnalyticsPanel` shows summary tiles, a daily visits/GitHub-clicks bar chart (7/14/30-day ranges) and a per-project breakdown fetched from `GET /api/me/analytics`. `ExploreFeed` is the public project feed with debounced search, tag filtering, and pagination. Clicking a card opens `ProjectDetailModal`, a large detail view over a blurred, dimmed backdrop. `ProjectForm` supports selecting up to 3 images via `expo-image-picker` or by dragging and dropping images on web (`ImageDropZone.web.tsx`; `ImageDropZone.tsx` is the native fallback). On web, drops are accepted anywhere on the page while the form is open, a full-page overlay confirms the drop target, and images dragged from another browser tab or web page are supported when the source permits fetching. Image validation errors are shown directly under the drop zone. Project cards and the detail modal display measured visits and GitHub clicks (“Measured on Elevate”); opening a project's detail modal records a visit and clicking a GitHub repository link records a click (deduplicated by the backend). They also show cached external GitHub stats (“N stars · M forks · K watchers · External (GitHub)”), and signed-in members get a **Refresh** action in the modal to force a GitHub stats refresh plus `★ Star on GitHub` / `★ Starred — click to unstar` and `Watch on GitHub` / `Watching — click to unwatch` buttons. The buttons reflect the member's current star/watch state on GitHub and apply changes directly on GitHub; GitHub's own star and watcher counts are shown on cards and in the modal. On-platform visits and GitHub clicks remain separate measured activity.
- `src/nativeAuth.ts` / `src/nativeAuth.web.ts` — native token storage (`expo-secure-store`) and browser helpers (`expo-web-browser`); the `.web.ts` versions are no-ops because web uses session cookies.
- `src/types.ts` — shared API types.
- `app.json` — Expo app configuration (name, icons, web settings).
- `env.d.ts` — typing for `EXPO_PUBLIC_*` environment variables.

## Mobile development (Expo Go on a phone)

The UI is built with React Native primitives, so the same app runs natively through Expo Go (SDK 58) or a native build. Native sign-in uses a browser-assisted polling flow and bearer tokens instead of browser session cookies:

- **Web** sign-in still redirects to `/oauth2/authorization/github` in the same tab and uses the `JSESSIONID` cookie.
- **Native** sign-in calls `signInWithGitHubMobile()` in `src/api.ts`: it requests `POST /api/auth/mobile/start`, opens the returned `loginUrl` in the in-app browser (`expo-web-browser`), and polls `POST /api/auth/mobile/poll`. The backend stores the login attempt in the browser session, runs the normal GitHub OAuth2 flow, and redirects to an HTML "Signed in" page when the callback succeeds. The app receives a one-time bearer token, stores it with `expo-secure-store` (`src/nativeAuth.ts`), and sends `Authorization: Bearer <token>` on all API requests, including star/watch actions (the backend keeps the member's GitHub access token for that session) and activity tracking. Signing out revokes the token server-side.
- **API base URL** — `src/api.ts` uses `EXPO_PUBLIC_API_URL` when set. Otherwise, native development derives the computer's LAN host from the Metro `hostUri` (`expo-constants`) and web development uses the page hostname when it is not localhost, so phones call `http://<LAN-IP>:8080` instead of their own localhost. Android emulators fall back to `http://10.0.2.2:8080`; web/iOS fall back to `http://localhost:8080`.

### Testing on a physical phone via Expo Go

The phone cannot reach `localhost` and GitHub must redirect back to a reachable URL, so the OAuth callback has to use your computer's LAN address (or an HTTPS tunnel):

1. Put the phone and computer on the same Wi-Fi network. Allow incoming connections for Java (port 8080) and Node (port 8081) if your firewall prompts.
2. Detect the LAN address and the exact values to use:

   ```sh
   node ../scripts/mobile-dev.mjs
   ```

3. Set the GitHub OAuth App **Authorization callback URL** to `http://<LAN-IP>:8080/login/oauth2/code/github`, and set the same value for `GITHUB_REDIRECT_URI` in `backend/.env` (or remove that override and restart the backend; its `{baseUrl}` default resolves to the LAN address the phone uses). GitHub OAuth Apps store only one callback URL — switch it back to `http://localhost:8080/login/oauth2/code/github` for desktop-only work, or use a single HTTPS tunnel (ngrok/cloudflared) for both desktop and phone.
4. Start the backend: `cd backend && ./mvnw spring-boot:run`.
5. Start Expo (`cd frontend && npx expo start`) and open the app in Expo Go on the phone. It automatically calls `http://<LAN-IP>:8080`; override with `EXPO_PUBLIC_API_URL=http://<LAN-IP>:8080` in `frontend/.env.local` if your network setup needs it (for example a tunnel).
6. Tap **Sign in with GitHub**. The in-app browser opens the backend on the LAN address, GitHub redirects back, the page shows "Signed in", and the app polls and signs you in. If the browser remains open after sign-in, return to the Elevate app and the poll completes.

**Phone browser (Expo web) instead of Expo Go:** the web app also infers `http://<LAN-IP>:8080`, but cookie sign-in redirects to `FRONTEND_URL` and the API's CORS configuration must allow the LAN origin. For that session set `FRONTEND_URL=http://<LAN-IP>:8081/` and `CORS_ALLOWED_ORIGINS=http://<LAN-IP>:8081` in `backend/.env`, and use the LAN callback URL above.

**Current mobile auth limitations:** mobile bearer sessions are in memory with a 7-day TTL (`MOBILE_SESSION_TTL`); restarting the backend signs mobile members out. A production mobile release should persist/encrypt sessions or use short-lived tokens with refresh. The development flow uses plain HTTP on the LAN; use HTTPS for any non-local deployment.
