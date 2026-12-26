import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'

export type LoggedProcess = {
  name: string
  pid: number
  logPath: string
  child: ChildProcess
}

/** Spawn a detached, file-logged child process (used for long-running stack services). */
export function spawnLogged(
  name: string,
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; logPath: string },
): LoggedProcess {
  fs.mkdirSync(options.logPath.replace(/\/[^/]+$/, ''), { recursive: true })
  const logFd = fs.openSync(options.logPath, 'a')
  fs.writeSync(logFd, `\n[${new Date().toISOString()}] $ ${command} ${args.join(' ')}\n`)
  const child = spawn(command, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    detached: true,
    stdio: ['ignore', logFd, logFd],
  })
  if (child.pid === undefined) {
    fs.closeSync(logFd)
    throw new Error(`Failed to spawn ${name} (${command})`)
  }
  child.unref()
  fs.closeSync(logFd)
  return { name, pid: child.pid, logPath: options.logPath, child }
}

/** Run a one-shot command, writing its output to a log file. */
export function runCommand(
  name: string,
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; logPath: string },
): Promise<void> {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(options.logPath.replace(/\/[^/]+$/, ''), { recursive: true })
    fs.writeFileSync(options.logPath, `[${new Date().toISOString()}] $ ${command} ${args.join(' ')}\n`)
    const out = fs.createWriteStream(options.logPath, { flags: 'a' })
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout?.on('data', (chunk: Buffer) => out.write(chunk))
    child.stderr?.on('data', (chunk: Buffer) => out.write(chunk))
    child.on('error', (error) => {
      out.end()
      reject(new Error(`${name} failed to start: ${error.message}`))
    })
    child.on('close', (code) => {
      out.end(() => {
        if (code === 0) {
          resolve()
          return
        }
        reject(
          new Error(
            `${name} exited with code ${code}. Output is in ${options.logPath}:\n${tailLog(options.logPath, 60)}`,
          ),
        )
      })
    })
  })
}

export function tailLog(logPath: string, lines = 80): string {
  try {
    const content = fs.readFileSync(logPath, 'utf8')
    const all = content.split('\n')
    return all.slice(Math.max(0, all.length - lines)).join('\n')
  } catch {
    return '(no log available)'
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function killProcessGroup(pid: number, graceMs = 1500): Promise<void> {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      return
    }
  }
  const deadline = Date.now() + graceMs
  while (Date.now() < deadline) {
    if (!isProcessAlive(pid)) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // already gone
    }
  }
}

function canBind(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.once('listening', () => server.close(() => resolve(true)))
    server.listen({ port, host, exclusive: true })
  })
}

export async function ensurePortFree(port: number, label: string): Promise<void> {
  const checks = [canBind(port, '127.0.0.1')]
  if (process.platform !== 'win32') checks.push(canBind(port, '::1'))
  const results = await Promise.all(checks)
  if (results.some((free) => !free)) {
    throw new Error(
      `Port ${port} (${label}) is already in use. Stop the process using it or override the port with an E2E env var.`,
    )
  }
}

export function commandExists(command: string): boolean {
  const result = spawnSync(process.platform === 'win32' ? 'where' : 'which', [command], {
    stdio: 'ignore',
  })
  return result.status === 0
}

export function execCheck(command: string, args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const result = spawnSync(command, args, { encoding: 'utf8' })
  return {
    ok: result.status === 0,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

export async function waitForHttp(
  url: string,
  options: {
    timeoutMs?: number
    label?: string
    isReady?: (response: Response, body: string) => boolean
    processPid?: number
    processLogPath?: string
  } = {},
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 60_000
  const label = options.label ?? url
  const deadline = Date.now() + timeoutMs
  let lastError: unknown
  while (Date.now() < deadline) {
    if (options.processPid !== undefined && !isProcessAlive(options.processPid)) {
      const logTail = options.processLogPath ? tailLog(options.processLogPath, 80) : ''
      throw new Error(
        `${label} process exited before becoming ready.${logTail ? `\n--- log tail ---\n${logTail}` : ''}`,
      )
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
      const body = await response.text()
      const ready = options.isReady ? options.isReady(response, body) : response.ok
      if (ready) return body
      lastError = new Error(`HTTP ${response.status}: ${body.slice(0, 200)}`)
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  const logTail = options.processLogPath ? tailLog(options.processLogPath, 80) : ''
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for ${label}: ${String(lastError)}${logTail ? `\n--- log tail ---\n${logTail}` : ''}`,
  )
}
