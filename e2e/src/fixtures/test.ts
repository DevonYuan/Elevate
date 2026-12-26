import { test as base, expect } from '@playwright/test'
import fs from 'node:fs'
import { config } from '../config'
import { Database } from '../db/database'
import type { SeedUserKey } from '../data/seed'
import { SessionApi } from '../support/api'
import { createDiagnosticsCollector, type DiagnosticsCollector } from '../support/diagnostics'
import { FakeGithubClient } from '../support/fake-github-client'
import { openSession, type BrowserSession } from '../support/session'

function readTail(filePath: string, lines: number): string {
  try {
    const content = fs.readFileSync(filePath, 'utf8')
    const all = content.split('\n')
    return all.slice(Math.max(0, all.length - lines)).join('\n')
  } catch {
    return '(backend log unavailable)'
  }
}

export type AppFixture = {
  open: (login?: SeedUserKey) => Promise<BrowserSession>
  api: (session: BrowserSession) => SessionApi
}

type WorkerFixtures = {
  database: Database
}

type TestFixtures = {
  fakeGithub: FakeGithubClient
  diagnostics: DiagnosticsCollector
  resetEnvironment: void
  app: AppFixture
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  database: [
    async ({}, use) => {
      const database = new Database()
      await database.waitUntilReady()
      await use(database)
      await database.close()
    },
    { scope: 'worker' },
  ],

  fakeGithub: async ({}, use) => {
    await use(new FakeGithubClient())
  },

  // Resets the dedicated database fixture and fake GitHub state before every test
  // so specs are order-independent and repeatable.
  resetEnvironment: [
    async ({ database, fakeGithub }, use) => {
      await fakeGithub.reset()
      await database.resetAndSeed()
      await use()
    },
    { auto: true },
  ],

  diagnostics: async ({}, use, testInfo) => {
    const collector = createDiagnosticsCollector()
    await use(collector)
    if (testInfo.status !== testInfo.expectedStatus) {
      const backendLogTail = readTail(config.backendLogPath, 250)
      const errorLog = {
        test: testInfo.title,
        titlePath: testInfo.titlePath,
        status: testInfo.status,
        expectedStatus: testInfo.expectedStatus,
        retry: testInfo.retry,
        errors: testInfo.errors.map((error) => error.message ?? String(error)),
        sessions: collector.sessions,
        backendLogTail,
      }
      const file = testInfo.outputPath('error-log.json')
      fs.mkdirSync(file.replace(/\/[^/]+$/, ''), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(errorLog, null, 2))
      await testInfo.attach('error-log', { path: file, contentType: 'application/json' })
      await testInfo.attach('backend-log-tail.txt', {
        body: backendLogTail,
        contentType: 'text/plain',
      })
    }
  },

  // Provides helpers to open isolated authenticated/anonymous browser contexts.
  // Every context is closed after the test and receives an explicit failure
  // screenshot in addition to Playwright's automatic trace/video/screenshot.
  app: async ({ browser, diagnostics, resetEnvironment }, use, testInfo) => {
    void resetEnvironment
    const sessions: BrowserSession[] = []
    const fixture: AppFixture = {
      open: async (login?: SeedUserKey) => {
        const session = await openSession(browser, { login })
        diagnostics.register(session.diagnostics)
        sessions.push(session)
        return session
      },
      api: (session: BrowserSession) => new SessionApi(session.context),
    }

    await use(fixture)

    const failed = testInfo.status !== testInfo.expectedStatus
    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index]
      if (failed) {
        const name = session.login ?? 'anonymous'
        try {
          const screenshotPath = testInfo.outputPath(`failure-${name}-${index}.png`)
          await session.page.screenshot({ path: screenshotPath, fullPage: true })
          await testInfo.attach(`failure-screenshot-${name}-${index}`, {
            path: screenshotPath,
            contentType: 'image/png',
          })
        } catch {
          // Context may already be closed due to a crash; ignore screenshot failure.
        }
      }
      await session.context.close().catch(() => undefined)
    }
  },
})

export { expect }
