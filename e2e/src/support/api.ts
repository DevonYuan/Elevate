import { expect, type APIResponse, type BrowserContext, type Page } from '@playwright/test'
import { config } from '../config'

export type ApiActivitySummary = { visits: number; githubClicks: number }

export type ApiProject = {
  id: string
  title: string
  description: string
  githubUrl: string
  tags: Array<{ name: string; label: string; facet: string }>
  activity: ApiActivitySummary
  githubStats: { repository: string; stars: number; forks: number; watchers: number } | null
  owner: { id: string; githubLogin: string; displayName: string | null }
}

export type ApiProjectFeed = {
  items: ApiProject[]
  page: number
  size: number
  total: number
  hasMore: boolean
}

export type ApiUserProfile = {
  id: string
  githubId: number
  githubLogin: string
  displayName: string | null
  premium: boolean
  projects: ApiProject[]
}

export type ApiMemberAnalytics = {
  userId: string
  totalVisits: number
  totalGithubClicks: number
  totalStars: number
  totalForks: number
  totalWatchers: number
  days: number
  daily: Array<{ date: string; visits: number; githubClicks: number }>
  projects: Array<{
    id: string
    title: string
    githubUrl: string
    visits: number
    githubClicks: number
    stars: number | null
    forks: number | null
    watchers: number | null
  }>
}

export type ApiSupportStatus = { starred: boolean | null; watching: boolean | null }

function backendUrl(path: string): string {
  return `${config.backendUrl}${path}`
}

async function expectJson<T>(response: APIResponse, label: string): Promise<T> {
  const text = await response.text()
  if (!response.ok()) {
    throw new Error(`${label} failed (${response.status()}): ${text}`)
  }
  return (text ? JSON.parse(text) : undefined) as T
}

/** API helpers bound to a browser context's authenticated session cookies. */
export class SessionApi {
  private readonly context: BrowserContext

  constructor(context: BrowserContext) {
    this.context = context
  }

  async me(): Promise<{ githubLogin: string; id: string } | null> {
    const response = await this.context.request.get(backendUrl('/api/auth/me'))
    if (response.status() === 401) return null
    return expectJson(response, 'GET /api/auth/me')
  }

  async getAnalytics(days = 14): Promise<ApiMemberAnalytics> {
    const response = await this.context.request.get(backendUrl(`/api/me/analytics?days=${days}`))
    return expectJson(response, 'GET /api/me/analytics')
  }

  async getProfile(githubLogin: string): Promise<ApiUserProfile> {
    const response = await this.context.request.get(backendUrl(`/api/users/${encodeURIComponent(githubLogin)}`))
    return expectJson(response, `GET /api/users/${githubLogin}`)
  }

  async getProject(id: string): Promise<ApiProject> {
    const response = await this.context.request.get(backendUrl(`/api/projects/${id}`))
    return expectJson(response, `GET /api/projects/${id}`)
  }

  async searchProjects(params: { q?: string; tags?: string[]; page?: number; size?: number } = {}): Promise<ApiProjectFeed> {
    const search = new URLSearchParams()
    if (params.q) search.set('q', params.q)
    for (const tag of params.tags ?? []) search.append('tags', tag)
    search.set('page', String(params.page ?? 0))
    search.set('size', String(params.size ?? 20))
    const response = await this.context.request.get(backendUrl(`/api/projects?${search.toString()}`))
    return expectJson(response, 'GET /api/projects')
  }

  async getSupportStatus(projectId: string): Promise<ApiSupportStatus> {
    const response = await this.context.request.get(backendUrl(`/api/projects/${projectId}/github/support-status`))
    return expectJson(response, 'GET support-status')
  }

  async createProject(payload: { title: string; description: string; githubUrl: string; tags: string[] }): Promise<ApiProject> {
    const response = await this.context.request.post(backendUrl('/api/projects'), { data: payload })
    return expectJson(response, 'POST /api/projects')
  }

  async star(projectId: string): Promise<{ starred: boolean | null }> {
    const response = await this.context.request.put(backendUrl(`/api/projects/${projectId}/github/star`))
    return expectJson(response, 'PUT github/star')
  }

  async unstar(projectId: string): Promise<{ starred: boolean | null }> {
    const response = await this.context.request.delete(backendUrl(`/api/projects/${projectId}/github/star`))
    return expectJson(response, 'DELETE github/star')
  }

  async watch(projectId: string): Promise<{ watching: boolean | null }> {
    const response = await this.context.request.put(backendUrl(`/api/projects/${projectId}/github/watch`))
    return expectJson(response, 'PUT github/watch')
  }

  async unwatch(projectId: string): Promise<{ watching: boolean | null }> {
    const response = await this.context.request.delete(backendUrl(`/api/projects/${projectId}/github/watch`))
    return expectJson(response, 'DELETE github/watch')
  }

  async refreshGitHubStats(projectId: string): Promise<ApiProject> {
    const response = await this.context.request.post(backendUrl(`/api/projects/${projectId}/github/refresh`))
    return expectJson(response, 'POST github/refresh')
  }

  async recordActivity(projectId: string, type: 'VISIT' | 'GITHUB_CLICK'): Promise<ApiActivitySummary> {
    const response = await this.context.request.post(backendUrl(`/api/projects/${projectId}/activity`), {
      data: { type },
    })
    return expectJson(response, 'POST activity')
  }

  async getFollowedCategories(): Promise<Array<{ name: string; label: string; facet: string }>> {
    const response = await this.context.request.get(backendUrl('/api/me/categories'))
    return expectJson(response, 'GET /api/me/categories')
  }

  async replaceFollowedCategories(tags: string[]): Promise<Array<{ name: string; label: string }>> {
    const response = await this.context.request.put(backendUrl('/api/me/categories'), {
      data: { tags },
    })
    return expectJson(response, 'PUT /api/me/categories')
  }
}

/** Wait until the backend reports the expected activity counts for a project. */
export async function waitForActivityCounts(
  api: SessionApi,
  projectId: string,
  expected: ApiActivitySummary,
  timeoutMs = 10_000,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const project = await api.getProject(projectId)
        return project.activity
      },
      { timeout: timeoutMs, intervals: [250, 500, 1000] },
    )
    .toEqual(expected)
}

export function pageSessionApi(page: Page): SessionApi {
  return new SessionApi(page.context())
}
