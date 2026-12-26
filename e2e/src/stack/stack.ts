import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config'
import { Database } from '../db/database'
import { buildFakeGithubSeedConfig } from '../data/seed'
import {
  commandExists,
  ensurePortFree,
  execCheck,
  isProcessAlive,
  killProcessGroup,
  runCommand,
  spawnLogged,
  tailLog,
  waitForHttp,
} from './process'

export type StackState = {
  startedAt: string
  managedDatabase: boolean
  databaseUrl: string
  pids: {
    fakeGithub?: number
    backend?: number
    frontend?: number
  }
  ports: {
    backend: number
    frontend: number
    fakeGithub: number
    database: number
  }
}

const composeFile = path.join(config.e2eRoot, 'compose.yaml')
const dockerLogPath = path.join(config.artifactsDir, 'docker.log')

function log(message: string): void {
  console.log(`[e2e] ${message}`)
}

export function readStackState(): StackState | null {
  try {
    return JSON.parse(fs.readFileSync(config.stackStatePath, 'utf8')) as StackState
  } catch {
    return null
  }
}

function writeStackState(state: StackState): void {
  fs.mkdirSync(config.runtimeDir, { recursive: true })
  fs.writeFileSync(config.stackStatePath, JSON.stringify(state, null, 2))
}

function removeStackState(): void {
  fs.rmSync(config.stackStatePath, { force: true })
}

function clearArtifacts(): void {
  fs.mkdirSync(config.artifactsDir, { recursive: true })
  fs.mkdirSync(config.runtimeDir, { recursive: true })
  for (const file of [
    config.backendLogPath,
    config.fakeGithubLogPath,
    config.frontendServerLogPath,
    config.backendBuildLogPath,
    config.frontendBuildLogPath,
    dockerLogPath,
  ]) {
    fs.writeFileSync(file, '')
  }
}

function assertPrerequisites(): void {
  if (!fs.existsSync(path.join(config.frontendDir, 'node_modules', 'expo'))) {
    throw new Error(
      'Frontend dependencies are missing. Run `npm install` in frontend/ before running E2E tests.',
    )
  }
  if (!fs.existsSync(path.join(config.backendDir, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw'))) {
    throw new Error('Backend Maven wrapper was not found in backend/.')
  }
  if (!config.skipBackendBuild && !process.env.E2E_BACKEND_JAR) {
    if (!commandExists('java')) {
      throw new Error('Java was not found on PATH. Install Java 21+ to run the backend E2E profile.')
    }
  }
}

async function assertPortsFree(): Promise<void> {
  await ensurePortFree(config.backendPort, 'backend')
  await ensurePortFree(config.frontendPort, 'frontend')
  await ensurePortFree(config.fakeGithubPort, 'fake GitHub')
  if (config.database.managed) {
    await ensurePortFree(config.database.port, 'E2E PostgreSQL')
  }
}

async function startDatabase(): Promise<void> {
  if (!config.database.managed) {
    log(`Using externally managed local test database ${config.database.postgresUrl.replace(/:[^:@/]+@/, ':***@')}`)
    const db = new Database()
    try {
      await db.waitUntilReady(60_000)
    } finally {
      await db.close()
    }
    return
  }
  if (!commandExists('docker')) {
    throw new Error(
      'Docker is required to start the dedicated E2E PostgreSQL container. Start Docker, or set ' +
        'E2E_DATABASE_URL to a local dedicated test database (name containing e2e/test).',
    )
  }
  const info = execCheck('docker', ['info'])
  if (!info.ok) {
    throw new Error(
      'Docker daemon is not running. Start Docker Desktop (or another Docker daemon), or set ' +
        'E2E_DATABASE_URL to a local dedicated test database (name containing e2e/test).\n' +
        info.stderr.slice(-1000),
    )
  }
  log('Starting dedicated E2E PostgreSQL container (docker compose)...')
  await runCommand(
    'docker compose up',
    'docker',
    ['compose', '-f', composeFile, 'up', '-d', '--wait'],
    { cwd: config.e2eRoot, logPath: dockerLogPath },
  )
}

async function stopDatabase(): Promise<void> {
  if (!config.database.managed) return
  try {
    execCheck('docker', ['compose', '-f', composeFile, 'down', '-v', '--remove-orphans'])
  } catch {
    // best effort
  }
}

function writeFakeGithubConfig(): void {
  fs.mkdirSync(config.runtimeDir, { recursive: true })
  fs.writeFileSync(
    config.fakeGithubConfigPath,
    JSON.stringify(buildFakeGithubSeedConfig(), null, 2),
  )
}

async function startFakeGithub(): Promise<number> {
  log(`Starting fake GitHub server on ${config.fakeGithubUrl}`)
  const fakeGithubScript = path.join(config.e2eRoot, 'src', 'fake-github', 'server.mjs')
  const proc = spawnLogged(
    'fake-github',
    process.execPath,
    [
      fakeGithubScript,
      '--host',
      '127.0.0.1',
      '--port',
      String(config.fakeGithubPort),
      '--config',
      config.fakeGithubConfigPath,
    ],
    { cwd: config.e2eRoot, logPath: config.fakeGithubLogPath },
  )
  await waitForHttp(`${config.fakeGithubUrl}/health`, {
    timeoutMs: 15_000,
    label: 'fake GitHub',
    processPid: proc.pid,
    processLogPath: config.fakeGithubLogPath,
  })
  return proc.pid
}

async function buildBackend(): Promise<void> {
  if (process.env.E2E_BACKEND_JAR || config.skipBackendBuild) {
    if (!fs.existsSync(config.backendJarPath)) {
      throw new Error(
        `Backend jar not found at ${config.backendJarPath}. Unset E2E_SKIP_BACKEND_BUILD or build it with ` +
          '`./mvnw -Dmaven.test.skip=true package` in backend/.',
      )
    }
    log(`Using existing backend jar ${config.backendJarPath}`)
    return
  }
  log('Building backend jar (./mvnw -Dmaven.test.skip=true package)...')
  const mvnw = process.platform === 'win32' ? 'mvnw.cmd' : './mvnw'
  await runCommand(
    'backend build',
    mvnw,
    ['-q', '-Dmaven.test.skip=true', 'package'],
    { cwd: config.backendDir, logPath: config.backendBuildLogPath },
  )
  if (!fs.existsSync(config.backendJarPath)) {
    throw new Error(`Backend build finished but ${config.backendJarPath} does not exist.`)
  }
}

async function startBackend(): Promise<number> {
  log(`Starting backend with the e2e profile on ${config.backendUrl}`)
  const javaBin = process.env.JAVA_HOME
    ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
    : 'java'
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SPRING_PROFILES_ACTIVE: 'e2e',
    E2E_DATABASE_URL: config.database.jdbcUrl,
    E2E_DATABASE_USER: config.database.username,
    E2E_DATABASE_PASSWORD: config.database.password,
    E2E_BACKEND_PORT: String(config.backendPort),
    E2E_FRONTEND_URL: config.frontendCallbackUrl,
    E2E_GITHUB_API_BASE_URL: config.fakeGithubUrl,
    E2E_GITHUB_AUTHORIZATION_URI: `${config.fakeGithubUrl}/login/oauth/authorize`,
    E2E_GITHUB_TOKEN_URI: `${config.fakeGithubUrl}/login/oauth/access_token`,
    E2E_GITHUB_USER_INFO_URI: `${config.fakeGithubUrl}/user`,
    E2E_GITHUB_REDIRECT_URI: `${config.backendUrl}/login/oauth2/code/github`,
    E2E_GITHUB_CLIENT_ID: 'elevate-e2e-client',
    E2E_GITHUB_CLIENT_SECRET: 'elevate-e2e-client-secret',
    // Defensive overrides: make sure a developer's backend/.env can never leak real
    // credentials into the E2E process. The backend runs from e2eRoot so `./.env`
    // is not imported in the first place.
    GITHUB_API_TOKEN: '',
    GITHUB_WEBHOOK_SECRET: '',
    SUPABASE_URL: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  }
  const proc = spawnLogged(
    'backend',
    javaBin,
    ['-jar', config.backendJarPath, '--spring.profiles.active=e2e'],
    { cwd: config.e2eRoot, env, logPath: config.backendLogPath },
  )
  await waitForHttp(`${config.backendUrl}/actuator/health`, {
    timeoutMs: 120_000,
    label: 'backend health',
    processPid: proc.pid,
    processLogPath: config.backendLogPath,
    isReady: (response, body) => response.ok && body.includes('"status"') && body.includes('UP'),
  })
  return proc.pid
}

async function buildFrontend(): Promise<void> {
  const indexPath = path.join(config.frontendDistDir, 'index.html')
  if (process.env.E2E_FRONTEND_DIST || config.skipFrontendBuild) {
    if (!fs.existsSync(indexPath)) {
      throw new Error(
        `Frontend static build not found at ${indexPath}. Unset E2E_SKIP_FRONTEND_BUILD or build it with ` +
          '`npx expo export --platform web --output-dir dist-e2e` in frontend/.',
      )
    }
    log(`Using existing frontend export ${config.frontendDistDir}`)
    return
  }
  log('Exporting frontend web build (expo export --platform web)...')
  fs.rmSync(config.frontendDistDir, { recursive: true, force: true })
  const expoCmd = path.join(
    config.frontendDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'expo.cmd' : 'expo',
  )
  await runCommand(
    'frontend export',
    expoCmd,
    ['export', '--platform', 'web', '--output-dir', config.frontendDistDir],
    {
      cwd: config.frontendDir,
      logPath: config.frontendBuildLogPath,
      env: {
        ...process.env,
        EXPO_PUBLIC_API_URL: config.backendUrl,
        CI: '1',
        EXPO_NO_TELEMETRY: '1',
      },
    },
  )
  if (!fs.existsSync(indexPath)) {
    throw new Error(`Frontend export finished but ${indexPath} does not exist.`)
  }
}

async function startFrontendServer(): Promise<number> {
  log(`Serving exported frontend on ${config.frontendUrl}`)
  const serverScript = path.join(config.e2eRoot, 'scripts', 'serve-static.mjs')
  const proc = spawnLogged(
    'frontend-static',
    process.execPath,
    [serverScript, '--root', config.frontendDistDir, '--port', String(config.frontendPort)],
    { cwd: config.e2eRoot, logPath: config.frontendServerLogPath },
  )
  await waitForHttp(config.frontendUrl, {
    timeoutMs: 20_000,
    label: 'frontend static server',
    processPid: proc.pid,
    processLogPath: config.frontendServerLogPath,
  })
  return proc.pid
}

async function resetAndSeedDatabase(): Promise<void> {
  const db = new Database()
  try {
    await db.waitUntilReady()
    await db.resetAndSeed()
  } finally {
    await db.close()
  }
}

export async function stopStack(state: StackState | null, options: { keepDatabase?: boolean } = {}): Promise<void> {
  if (!state) {
    await stopDatabase()
    removeStackState()
    return
  }
  const pids = [state.pids.frontend, state.pids.backend, state.pids.fakeGithub].filter(
    (pid): pid is number => typeof pid === 'number',
  )
  for (const pid of pids) {
    if (isProcessAlive(pid)) {
      await killProcessGroup(pid)
    }
  }
  if (!options.keepDatabase) {
    await stopDatabase()
  }
  removeStackState()
}

export async function startStack(): Promise<StackState> {
  clearArtifacts()

  const stale = readStackState()
  if (stale) {
    log('Cleaning up a stale E2E stack from a previous run...')
    await stopStack(stale)
  }

  assertPrerequisites()
  await assertPortsFree()

  const state: StackState = {
    startedAt: new Date().toISOString(),
    managedDatabase: config.database.managed,
    databaseUrl: config.database.postgresUrl,
    pids: {},
    ports: {
      backend: config.backendPort,
      frontend: config.frontendPort,
      fakeGithub: config.fakeGithubPort,
      database: config.database.port,
    },
  }

  try {
    await startDatabase()
    writeFakeGithubConfig()
    state.pids.fakeGithub = await startFakeGithub()
    await buildBackend()
    state.pids.backend = await startBackend()
    await buildFrontend()
    state.pids.frontend = await startFrontendServer()
    await resetAndSeedDatabase()
    writeStackState(state)
    log(
      `Stack ready: backend=${config.backendUrl} frontend=${config.frontendUrl} fakeGithub=${config.fakeGithubUrl} ` +
        `database=${config.database.host}:${config.database.port}/${config.database.database}`,
    )
    return state
  } catch (error) {
    console.error('[e2e] Failed to start the E2E stack.')
    for (const logPath of [config.backendLogPath, config.fakeGithubLogPath, config.frontendServerLogPath]) {
      if (fs.existsSync(logPath) && fs.statSync(logPath).size > 0) {
        console.error(`--- ${path.basename(logPath)} (tail) ---\n${tailLog(logPath, 40)}`)
      }
    }
    await stopStack(state)
    throw error
  }
}
