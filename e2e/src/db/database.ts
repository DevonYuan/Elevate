import pg from 'pg'
import type { QueryResultRow } from 'pg'
import { config } from '../config'
import { SEED_PROJECTS, SEED_USERS, type SeedUserKey } from '../data/seed'

const { Pool } = pg

export type UserRow = {
  id: string
  github_id: string
  github_login: string
  display_name: string | null
  profile_url: string
  avatar_url: string | null
  is_premium: boolean
}

export type ProjectRow = {
  id: string
  user_id: string
  title: string
  description: string
  github_url: string
  created_at: Date
  updated_at: Date
}

export type ActivityRow = {
  id: string
  project_id: string
  actor_user_id: string | null
  activity_type: 'VISIT' | 'GITHUB_CLICK'
  dedupe_key: string
  occurred_at: Date
}

export type GithubCacheRow = {
  repository_full_name: string
  stars: number | null
  forks: number | null
  watchers: number | null
  etag: string | null
  fetched_at: Date
}

export type ActivityCounts = { visits: number; githubClicks: number }

/**
 * Thin database helper around the dedicated E2E PostgreSQL database.
 *
 * It resets/seeds deterministic fixtures via SQL (not through application
 * endpoints), so production code carries no test-only seeding API.
 */
export class Database {
  private readonly pool: pg.Pool

  constructor(connectionString: string = config.database.postgresUrl) {
    this.pool = new Pool({ connectionString, max: 4 })
  }

  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query<T>(sql, params)
    return result.rows
  }

  async close(): Promise<void> {
    await this.pool.end()
  }

  async waitUntilReady(timeoutMs = 30_000): Promise<void> {
    const deadline = Date.now() + timeoutMs
    let lastError: unknown
    while (Date.now() < deadline) {
      try {
        await this.pool.query('SELECT 1')
        return
      } catch (error) {
        lastError = error
        await new Promise((resolve) => setTimeout(resolve, 500))
      }
    }
    throw new Error(`Database at ${config.database.host}:${config.database.port} was not ready: ${String(lastError)}`)
  }

  /**
   * Removes all user/project/activity/cache rows and re-applies the deterministic
   * seed fixture. The Flyway tag library is left intact.
   */
  async resetAndSeed(): Promise<void> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(
        'TRUNCATE TABLE github_repository_monthly_stars, project_activity, project_images, project_tags, projects, github_repository_cache, users RESTART IDENTITY CASCADE',
      )
      for (const user of Object.values(SEED_USERS)) {
        await client.query(
          `INSERT INTO users
             (id, github_id, github_login, display_name, profile_url, avatar_url, is_premium, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())`,
          [
            user.id,
            user.githubId,
            user.githubLogin,
            user.displayName,
            user.profileUrl,
            user.avatarUrl,
            user.premium,
          ],
        )
      }
      for (const project of SEED_PROJECTS) {
        const owner = SEED_USERS[project.owner]
        await client.query(
          `INSERT INTO projects (id, user_id, title, description, github_url, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
          [project.id, owner.id, project.title, project.description, project.githubUrl],
        )
        for (const tag of project.tags) {
          const result = await client.query(
            'INSERT INTO project_tags (project_id, tag_id) SELECT $1, id FROM tags WHERE name = $2',
            [project.id, tag],
          )
          if (result.rowCount !== 1) {
            throw new Error(`Seed tag "${tag}" was not found in the Flyway tag library`)
          }
        }
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async getUserByLogin(githubLogin: string): Promise<UserRow | null> {
    const rows = await this.query<UserRow>('SELECT * FROM users WHERE lower(github_login) = lower($1)', [githubLogin])
    return rows[0] ?? null
  }

  async getUserByGithubId(githubId: number): Promise<UserRow | null> {
    const rows = await this.query<UserRow>('SELECT * FROM users WHERE github_id = $1', [githubId])
    return rows[0] ?? null
  }

  async getSeedUserId(key: SeedUserKey): Promise<string> {
    return SEED_USERS[key].id
  }

  async getProjectByTitle(title: string): Promise<ProjectRow | null> {
    const rows = await this.query<ProjectRow>('SELECT * FROM projects WHERE title = $1', [title])
    return rows[0] ?? null
  }

  async getProjectById(id: string): Promise<ProjectRow | null> {
    const rows = await this.query<ProjectRow>('SELECT * FROM projects WHERE id = $1', [id])
    return rows[0] ?? null
  }

  async getProjectsByOwnerLogin(githubLogin: string): Promise<ProjectRow[]> {
    return this.query<ProjectRow>(
      `SELECT p.* FROM projects p JOIN users u ON u.id = p.user_id WHERE lower(u.github_login) = lower($1) ORDER BY p.created_at DESC`,
      [githubLogin],
    )
  }

  async countProjectsForUser(userId: string): Promise<number> {
    const rows = await this.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM projects WHERE user_id = $1', [
      userId,
    ])
    return Number(rows[0]?.count ?? 0)
  }

  async getProjectTagNames(projectId: string): Promise<string[]> {
    const rows = await this.query<{ name: string }>(
      `SELECT t.name FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = $1 ORDER BY t.name`,
      [projectId],
    )
    return rows.map((row) => row.name)
  }

  async getActivityRows(projectId: string): Promise<ActivityRow[]> {
    return this.query<ActivityRow>('SELECT * FROM project_activity WHERE project_id = $1 ORDER BY occurred_at ASC', [
      projectId,
    ])
  }

  async getActivityCounts(projectId: string): Promise<ActivityCounts> {
    const rows = await this.query<{ activity_type: 'VISIT' | 'GITHUB_CLICK'; count: string }>(
      'SELECT activity_type, COUNT(*)::text AS count FROM project_activity WHERE project_id = $1 GROUP BY activity_type',
      [projectId],
    )
    const counts: ActivityCounts = { visits: 0, githubClicks: 0 }
    for (const row of rows) {
      if (row.activity_type === 'VISIT') counts.visits = Number(row.count)
      if (row.activity_type === 'GITHUB_CLICK') counts.githubClicks = Number(row.count)
    }
    return counts
  }

  async getGitHubCache(repositoryFullName: string): Promise<GithubCacheRow | null> {
    const rows = await this.query<GithubCacheRow>(
      'SELECT * FROM github_repository_cache WHERE repository_full_name = $1',
      [repositoryFullName.toLowerCase()],
    )
    return rows[0] ?? null
  }

  async getFollowedCategories(userId: string): Promise<string[]> {
    const rows = await this.query<{ tag_name: string }>(
      'SELECT tag_name FROM user_followed_categories WHERE user_id = $1 ORDER BY position ASC, tag_name ASC',
      [userId],
    )
    return rows.map((row) => row.tag_name)
  }
}
