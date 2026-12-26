import { config } from '../config'

export type FakeRepo = {
  key: string
  owner: string
  name: string
  fullName: string
  nodeId: string
  available: boolean
  stars: number
  forks: number
  watchers: number
  revision: number
}

export type FakeRepoSupport = {
  stars: Record<string, boolean>
  watches: Record<string, boolean>
}

export type FakeGitHubEvent = {
  id: number
  at: string
  type: 'star' | 'unstar' | 'watch' | 'unwatch'
  login: string
  repo: string
  changed: boolean
}

export type FakeGitHubCall = {
  at: string
  method: string
  path: string
  login: string | null
  repoKey?: string
}

export type FakeGitHubFailure = {
  action: string
  status: number
  login: string | null
  repoKey: string | null
  remaining: number
}

export type FakeGitHubState = {
  users: Array<{ githubId: number; login: string; name: string; avatarUrl: string | null; profileUrl: string }>
  repos: FakeRepo[]
  stars: Record<string, boolean>
  watches: Record<string, string>
  failures: FakeGitHubFailure[]
  expiredLogins: string[]
  events: FakeGitHubEvent[]
  callsCount: number
}

export type FailureAction =
  | 'star'
  | 'unstar'
  | 'watch'
  | 'unwatch'
  | 'star-status'
  | 'watch-status'
  | 'repo-get'
  | 'token'
  | 'userinfo'

/** Client for the fake GitHub control API (see src/fake-github/server.mjs). */
export class FakeGithubClient {
  private readonly baseUrl: string

  constructor(baseUrl: string = config.fakeGithubUrl) {
    this.baseUrl = baseUrl
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`Fake GitHub control request ${method} ${path} failed (${response.status}): ${text}`)
    }
    return (text ? JSON.parse(text) : undefined) as T
  }

  async reset(): Promise<FakeGitHubState> {
    const result = await this.call<{ state: FakeGitHubState }>('POST', '/__control/reset')
    return result.state
  }

  async getState(): Promise<FakeGitHubState> {
    return this.call<FakeGitHubState>('GET', '/__control/state')
  }

  async setRepo(
    owner: string,
    repo: string,
    settings: { available?: boolean; stars?: number; forks?: number; watchers?: number },
  ): Promise<FakeRepo> {
    const result = await this.call<{ repo: FakeRepo }>(
      'PUT',
      `/__control/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      settings,
    )
    return result.repo
  }

  async getRepo(owner: string, repo: string): Promise<{ repo: FakeRepo; support: FakeRepoSupport }> {
    return this.call<{ repo: FakeRepo; support: FakeRepoSupport }>(
      'GET',
      `/__control/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    )
  }

  async setSupport(options: {
    login: string
    repo: string
    starred?: boolean
    watching?: boolean
  }): Promise<{ repo: FakeRepo; support: FakeRepoSupport }> {
    return this.call<{ repo: FakeRepo; support: FakeRepoSupport }>('PUT', '/__control/support', options)
  }

  async getEvents(filter: { login?: string; repo?: string; type?: string } = {}): Promise<FakeGitHubEvent[]> {
    const params = new URLSearchParams()
    if (filter.login) params.set('login', filter.login)
    if (filter.repo) params.set('repo', filter.repo)
    if (filter.type) params.set('type', filter.type)
    const query = params.toString()
    const result = await this.call<{ events: FakeGitHubEvent[] }>('GET', `/__control/events${query ? `?${query}` : ''}`)
    return result.events
  }

  async getCalls(filter: { login?: string; repo?: string } = {}): Promise<FakeGitHubCall[]> {
    const params = new URLSearchParams()
    if (filter.login) params.set('login', filter.login)
    if (filter.repo) params.set('repo', filter.repo)
    const query = params.toString()
    const result = await this.call<{ calls: FakeGitHubCall[] }>('GET', `/__control/calls${query ? `?${query}` : ''}`)
    return result.calls
  }

  async injectFailure(options: {
    action: FailureAction
    status: number
    login?: string
    repo?: string
    count?: number
  }): Promise<FakeGitHubFailure[]> {
    const result = await this.call<{ failures: FakeGitHubFailure[] }>('POST', '/__control/failures', options)
    return result.failures
  }

  async clearFailures(): Promise<void> {
    await this.call('DELETE', '/__control/failures')
  }

  async expireTokens(login?: string): Promise<string[]> {
    const result = await this.call<{ expiredLogins: string[] }>(
      'POST',
      '/__control/tokens/expire',
      login ? { login } : {},
    )
    return result.expiredLogins
  }
}
