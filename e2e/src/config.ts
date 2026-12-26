import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const value = Number.parseInt(raw, 10)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`)
  }
  return value
}

export function isLoopbackHost(host: string): boolean {
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, '')
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:1'
  )
}

export type DatabaseSettings = {
  /** JDBC URL passed to the Spring Boot E2E profile. */
  jdbcUrl: string
  /** libpq-style URL used by the `pg` client. */
  postgresUrl: string
  host: string
  port: number
  database: string
  username: string
  password: string
  /** True when the database is the docker-compose instance managed by this framework. */
  managed: boolean
}

const DEFAULT_DATABASE_URL = 'postgresql://elevate:elevate_e2e_secret@localhost:55432/elevate_e2e'

function resolveDatabase(): DatabaseSettings {
  const raw = (process.env.E2E_DATABASE_URL ?? DEFAULT_DATABASE_URL).trim()
  const managed = !process.env.E2E_DATABASE_URL
  const withoutJdbc = raw.startsWith('jdbc:') ? raw.slice('jdbc:'.length) : raw
  let parsed: URL
  try {
    parsed = new URL(withoutJdbc)
  } catch {
    throw new Error(
      `E2E_DATABASE_URL must be a postgres URL (postgresql://user:pass@host:port/db), got "${raw}"`,
    )
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(`E2E_DATABASE_URL must use the postgresql:// scheme, got "${parsed.protocol}"`)
  }
  const host = parsed.hostname
  if (!isLoopbackHost(host)) {
    throw new Error(
      `E2E framework refuses to use a non-local database host "${host}". ` +
        'E2E tests must never touch production or shared user data.',
    )
  }
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''))
  if (!/e2e|test/i.test(database)) {
    throw new Error(
      `E2E framework refuses to use database "${database}" because its name does not look like a ` +
        'dedicated test database (must contain "e2e" or "test").',
    )
  }
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 5432
  const jdbcHost = host.startsWith('[') || !host.includes(':') ? host : `[${host}]`
  return {
    jdbcUrl: `jdbc:postgresql://${jdbcHost}:${port}/${encodeURIComponent(database)}`,
    postgresUrl: withoutJdbc,
    host,
    port,
    database,
    username: decodeURIComponent(parsed.username || 'elevate'),
    password: decodeURIComponent(parsed.password || 'elevate_e2e_secret'),
    managed,
  }
}

const backendPort = intEnv('E2E_BACKEND_PORT', 18080)
const frontendPort = intEnv('E2E_FRONTEND_PORT', 18081)
const fakeGithubPort = intEnv('E2E_FAKE_GITHUB_PORT', 19090)
const e2eRoot = path.resolve(currentDir, '..')
const repoRoot = path.resolve(e2eRoot, '..')
const backendDir = path.join(repoRoot, 'backend')
const frontendDir = path.join(repoRoot, 'frontend')

export const config = {
  repoRoot,
  e2eRoot,
  backendDir,
  frontendDir,
  artifactsDir: path.join(e2eRoot, 'artifacts'),
  runtimeDir: path.join(e2eRoot, '.runtime'),
  playwrightReportDir: path.join(e2eRoot, 'artifacts', 'playwright-report'),
  testResultsDir: path.join(e2eRoot, 'artifacts', 'test-results'),
  frontendDistDir: process.env.E2E_FRONTEND_DIST
    ? path.resolve(process.env.E2E_FRONTEND_DIST)
    : path.join(frontendDir, 'dist-e2e'),
  backendJarPath: process.env.E2E_BACKEND_JAR
    ? path.resolve(process.env.E2E_BACKEND_JAR)
    : path.join(backendDir, 'target', 'backend-0.0.1-SNAPSHOT.jar'),
  skipBackendBuild: process.env.E2E_SKIP_BACKEND_BUILD === '1',
  skipFrontendBuild: process.env.E2E_SKIP_FRONTEND_BUILD === '1',
  keepStack: process.env.E2E_KEEP_STACK === '1',
  backendPort,
  frontendPort,
  fakeGithubPort,
  backendUrl: `http://localhost:${backendPort}`,
  frontendUrl: `http://localhost:${frontendPort}`,
  frontendCallbackUrl: `http://localhost:${frontendPort}/`,
  fakeGithubUrl: `http://127.0.0.1:${fakeGithubPort}`,
  database: resolveDatabase(),
  backendLogPath: path.join(e2eRoot, 'artifacts', 'backend.log'),
  fakeGithubLogPath: path.join(e2eRoot, 'artifacts', 'fake-github.log'),
  frontendServerLogPath: path.join(e2eRoot, 'artifacts', 'frontend-server.log'),
  backendBuildLogPath: path.join(e2eRoot, 'artifacts', 'backend-build.log'),
  frontendBuildLogPath: path.join(e2eRoot, 'artifacts', 'frontend-build.log'),
  stackStatePath: path.join(e2eRoot, '.runtime', 'stack.json'),
  fakeGithubConfigPath: path.join(e2eRoot, '.runtime', 'fake-github-config.json'),
  isCI: Boolean(process.env.CI),
} as const

export type E2EConfig = typeof config
