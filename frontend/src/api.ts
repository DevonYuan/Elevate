import { Platform } from 'react-native'
import type {
  GitHubStarStatus,
  GitHubSupportStatus,
  GitHubWatchStatus,
  MemberAnalytics,
  PendingProjectImage,
  Project,
  ProjectFeed,
  ProjectImage,
  ProjectOfTheMonth,
  ProjectPayload,
  Tag,
  User,
  UserProfile,
  WeeklyProjectStats,
} from './types'

// Android emulators reach the host machine through 10.0.2.2. Everything else
// (web, iOS simulator, local devices) defaults to localhost. Override with
// EXPO_PUBLIC_API_URL when the backend lives elsewhere.
const defaultApiBaseUrl = Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080'

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? defaultApiBaseUrl).replace(/\/+$/, '')

export const GITHUB_LOGIN_URL = `${API_BASE_URL}/oauth2/authorization/github`

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })

  if (res.status === 204) {
    return undefined as T
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = await res.json()
      if (typeof body.detail === 'string') message = body.detail
      else if (typeof body.message === 'string') message = body.message
      else if (typeof body.title === 'string') message = body.title
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, res.status)
  }

  return res.json() as Promise<T>
}

export function getMe(): Promise<User> {
  return apiFetch<User>('/api/auth/me')
}

export function getProfile(githubLogin: string): Promise<UserProfile> {
  return apiFetch<UserProfile>(`/api/users/${encodeURIComponent(githubLogin)}`)
}

export function getProjectOfTheMonth(signal?: AbortSignal): Promise<ProjectOfTheMonth> {
  return apiFetch<ProjectOfTheMonth>('/api/projects/project-of-the-month', { signal })
}

export function searchTags(query: string, signal?: AbortSignal): Promise<Tag[]> {
  const params = new URLSearchParams({ q: query, limit: '20' })
  return apiFetch<Tag[]>(`/api/tags?${params.toString()}`, { signal })
}

export type ProjectFeedSort = 'recent' | 'trending' | 'updated'

type ProjectFeedQuery = {
  q?: string
  tags?: string[]
  sort?: ProjectFeedSort
  page?: number
  size?: number
}

export function searchProjects(
  { q, tags = [], sort = 'recent', page = 0, size = 10 }: ProjectFeedQuery = {},
  signal?: AbortSignal,
): Promise<ProjectFeed> {
  const params = new URLSearchParams()
  if (q?.trim()) params.set('q', q.trim())
  for (const tag of tags) params.append('tags', tag)
  if (sort !== 'recent') params.set('sort', sort)
  params.set('page', String(page))
  params.set('size', String(size))
  return apiFetch<ProjectFeed>(`/api/projects?${params.toString()}`, { signal })
}

export function getWeeklyStats(signal?: AbortSignal): Promise<WeeklyProjectStats> {
  return apiFetch<WeeklyProjectStats>('/api/projects/stats/weekly', { signal })
}

export function getFollowedCategories(signal?: AbortSignal): Promise<Tag[]> {
  return apiFetch<Tag[]>('/api/me/categories', { signal })
}

export function setFollowedCategories(tags: string[]): Promise<Tag[]> {
  return apiFetch<Tag[]>('/api/me/categories', {
    method: 'PUT',
    body: JSON.stringify({ tags }),
  })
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
export function recordProjectActivity(projectId: string, type: ProjectActivityType): Promise<void> {
  if (type === 'VISIT') {
    const key = `${projectId}:${new Date().toISOString().slice(0, 10)}`
    if (recordedVisits.has(key)) return Promise.resolve()
    recordedVisits.add(key)
  }
  return fetch(`${API_BASE_URL}/api/projects/${projectId}/activity`, {
    method: 'POST',
    credentials: 'include',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type }),
  })
    .then(() => undefined)
    .catch(() => undefined)
}

export async function logout(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/auth/logout`, { method: 'POST', credentials: 'include' })
  if (!res.ok) {
    throw new ApiError(`Sign out failed (${res.status})`, res.status)
  }
}
