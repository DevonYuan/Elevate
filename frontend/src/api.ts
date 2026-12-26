import Constants from 'expo-constants'
import { Platform } from 'react-native'
import {
  closeExternalBrowser,
  loadAuthToken,
  openExternalBrowser,
  saveAuthToken,
} from './nativeAuth'
import type {
  GitHubStarStatus,
  GitHubSupportStatus,
  GitHubWatchStatus,
  MemberAnalytics,
  PendingProjectImage,
  Project,
  ProjectFeed,
  ProjectImage,
  ProjectPayload,
  Tag,
  User,
  UserProfile,
} from './types'

function hostnameFromHostUri(hostUri: string | undefined): string | null {
  if (!hostUri) return null
  let value = hostUri.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
  value = value.split('/')[0] ?? ''
  if (!value) return null
  if (value.startsWith('[')) {
    const end = value.indexOf(']')
    return end > 0 ? value.slice(1, end) : null
  }
  return value.split(':')[0] || null
}

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

/**
 * Resolve the backend base URL.
 *
 * - `EXPO_PUBLIC_API_URL` always wins when set.
 * - On native dev (Expo Go), infer the computer's LAN host from the Metro host so
 *   physical phones reach the backend instead of their own localhost.
 * - On web dev, infer the page hostname when it is not localhost (phone browser
 *   opening the LAN-served web app).
 * - Android emulators fall back to 10.0.2.2; everything else falls back to localhost.
 */
function resolveApiBaseUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      const hostname = window.location.hostname
      if (!isLoopbackHost(hostname)) {
        return `http://${hostname}:8080`
      }
    }
    return 'http://localhost:8080'
  }
  const host = hostnameFromHostUri(Constants.expoConfig?.hostUri)
  if (host && !isLoopbackHost(host)) {
    const formattedHost = host.includes(':') ? `[${host}]` : host
    return `http://${formattedHost}:8080`
  }
  return Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080'
}

export const API_BASE_URL = resolveApiBaseUrl()

export const GITHUB_LOGIN_URL = `${API_BASE_URL}/oauth2/authorization/github`

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

function errorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    if (typeof record.detail === 'string') return record.detail
    if (typeof record.message === 'string') return record.message
    if (typeof record.title === 'string') return record.title
  }
  return fallback
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await loadAuthToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const authorization = await authHeaders()
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
      ...authorization,
    },
  })

  if (res.status === 204) {
    return undefined as T
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      message = errorMessage(await res.json(), message)
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, res.status)
  }

  return res.json() as Promise<T>
}

export async function getMe(): Promise<User> {
  try {
    return await apiFetch<User>('/api/auth/me')
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      await saveAuthToken(null)
    }
    throw error
  }
}

export function getProfile(githubLogin: string): Promise<UserProfile> {
  return apiFetch<UserProfile>(`/api/users/${encodeURIComponent(githubLogin)}`)
}

export function searchTags(query: string, signal?: AbortSignal): Promise<Tag[]> {
  const params = new URLSearchParams({ q: query, limit: '20' })
  return apiFetch<Tag[]>(`/api/tags?${params.toString()}`, { signal })
}

type ProjectFeedQuery = {
  q?: string
  tags?: string[]
  page?: number
  size?: number
}

export function searchProjects(
  { q, tags = [], page = 0, size = 10 }: ProjectFeedQuery = {},
  signal?: AbortSignal,
): Promise<ProjectFeed> {
  const params = new URLSearchParams()
  if (q?.trim()) params.set('q', q.trim())
  for (const tag of tags) params.append('tags', tag)
  params.set('page', String(page))
  params.set('size', String(size))
  return apiFetch<ProjectFeed>(`/api/projects?${params.toString()}`, { signal })
}

export function createProject(payload: ProjectPayload): Promise<Project> {
  return apiFetch<Project>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getProject(id: string): Promise<Project> {
  return apiFetch<Project>(`/api/projects/${id}`)
}

export function refreshProjectGitHubStats(id: string): Promise<Project> {
  return apiFetch<Project>(`/api/projects/${id}/github/refresh`, { method: 'POST' })
}

export function getProjectSupportStatus(id: string): Promise<GitHubSupportStatus> {
  return apiFetch<GitHubSupportStatus>(`/api/projects/${id}/github/support-status`)
}

export function setProjectStarred(id: string, starred: boolean): Promise<GitHubStarStatus> {
  return apiFetch<GitHubStarStatus>(`/api/projects/${id}/github/star`, {
    method: starred ? 'PUT' : 'DELETE',
  })
}

export function setProjectWatching(id: string, watching: boolean): Promise<GitHubWatchStatus> {
  return apiFetch<GitHubWatchStatus>(`/api/projects/${id}/github/watch`, {
    method: watching ? 'PUT' : 'DELETE',
  })
}

export function getMyAnalytics(days = 14): Promise<MemberAnalytics> {
  return apiFetch<MemberAnalytics>(`/api/me/analytics?days=${days}`)
}

export function updateProject(id: string, payload: ProjectPayload): Promise<Project> {
  return apiFetch<Project>(`/api/projects/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  })
}

export function deleteProject(id: string): Promise<void> {
  return apiFetch<void>(`/api/projects/${id}`, { method: 'DELETE' })
}

export function uploadProjectImage(
  projectId: string,
  image: PendingProjectImage,
  signal?: AbortSignal,
): Promise<ProjectImage> {
  const form = new FormData()
  if (image.file) {
    form.append('image', image.file, image.fileName ?? 'image')
  } else {
    form.append('image', {
      uri: image.uri,
      name: image.fileName ?? 'image.jpg',
      type: image.mimeType ?? 'image/jpeg',
    } as unknown as Blob)
  }
  return apiFetch<ProjectImage>(`/api/projects/${projectId}/images`, {
    method: 'POST',
    body: form,
    signal,
  })
}

export function deleteProjectImage(projectId: string, imageId: string): Promise<void> {
  return apiFetch<void>(`/api/projects/${projectId}/images/${imageId}`, { method: 'DELETE' })
}

export type ProjectActivityType = 'VISIT' | 'GITHUB_CLICK'

// Visits are recorded at most once per project per day from this browser session;
// the backend also deduplicates per viewer, project and UTC day.
const recordedVisits = new Set<string>()

/**
 * Record an on-platform activity event. This is best-effort and never throws so
 * it can be fired alongside opening a project or following an outbound link.
 */
export async function recordProjectActivity(projectId: string, type: ProjectActivityType): Promise<void> {
  if (type === 'VISIT') {
    const key = `${projectId}:${new Date().toISOString().slice(0, 10)}`
    if (recordedVisits.has(key)) return
    recordedVisits.add(key)
  }
  const authorization = await authHeaders()
  try {
    await fetch(`${API_BASE_URL}/api/projects/${projectId}/activity`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...authorization },
      body: JSON.stringify({ type }),
    })
  } catch {
    // Activity tracking is best effort.
  }
}

export type MobileLoginPollResult = {
  status: 'pending' | 'completed' | 'failed' | 'expired'
  token?: string | null
  user?: User | null
  message?: string | null
}

async function postWithoutAuth<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(`Unable to reach Elevate at ${API_BASE_URL}`, 0)
  }
  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      message = errorMessage(await res.json(), message)
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, res.status)
  }
  return res.json() as Promise<T>
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Native mobile sign-in: opens the backend's browser-assisted GitHub flow and
 * polls until the backend completes the attempt, then stores the bearer token.
 * Web keeps using the cookie-based browser redirect flow.
 */
export async function signInWithGitHubMobile(): Promise<User> {
  if (Platform.OS === 'web') {
    window.location.assign(GITHUB_LOGIN_URL)
    throw new Error('Web sign-in redirects to GitHub.')
  }
  const start = await postWithoutAuth<{
    loginId: string
    loginUrl: string
    expiresInSeconds: number
  }>('/api/auth/mobile/start')
  let browserFailed = false
  void openExternalBrowser(start.loginUrl).catch(() => {
    browserFailed = true
  })
  const deadline = Date.now() + Math.max(30, start.expiresInSeconds) * 1000
  try {
    while (Date.now() < deadline) {
      await delay(1200)
      if (browserFailed) {
        throw new Error('Unable to open the browser for GitHub sign-in.')
      }
      const result = await postWithoutAuth<MobileLoginPollResult>('/api/auth/mobile/poll', {
        loginId: start.loginId,
      })
      if (result.status === 'completed') {
        if (!result.token || !result.user) {
          throw new Error('Sign-in completed but no session was returned.')
        }
        await saveAuthToken(result.token)
        return result.user
      }
      if (result.status === 'failed') {
        throw new Error(result.message || 'GitHub sign-in failed.')
      }
      if (result.status === 'expired') {
        throw new Error('The sign-in link expired. Please try again.')
      }
    }
    throw new Error('Timed out waiting for GitHub sign-in. Please try again.')
  } finally {
    await closeExternalBrowser()
  }
}

export async function logout(): Promise<void> {
  const authorization = await authHeaders()
  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      headers: authorization,
    })
    if (!res.ok) {
      throw new ApiError(`Sign out failed (${res.status})`, res.status)
    }
  } finally {
    await saveAuthToken(null)
  }
}
