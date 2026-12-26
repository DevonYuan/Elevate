import type { BrowserContext, Page } from '@playwright/test'

export type SessionDiagnostics = {
  login: string | null
  consoleErrors: string[]
  consoleWarnings: string[]
  pageErrors: string[]
  failedRequests: Array<{ method: string; url: string; failure: string | null }>
  serverErrors: Array<{ method: string; url: string; status: number }>
  blockedExternalRequests: string[]
}

export type DiagnosticsCollector = {
  sessions: SessionDiagnostics[]
  register(session: SessionDiagnostics): void
}

export function createDiagnosticsCollector(): DiagnosticsCollector {
  return {
    sessions: [],
    register(session: SessionDiagnostics) {
      this.sessions.push(session)
    },
  }
}

function isIgnorableConsoleError(text: string): boolean {
  // Browsers log expected auth probes (unauthenticated /api/auth/me -> 401) and favicon
  // misses; those are not application failures.
  return (
    text.includes('favicon.ico') ||
    (text.includes('401') && text.includes('/api/auth/me'))
  )
}

/**
 * Captures browser-side error information for a session. The E2E test fixture
 * attaches this to failed tests (together with Playwright screenshots/traces).
 */
export function attachDiagnostics(
  context: BrowserContext,
  page: Page,
  login: string | null,
  blockedExternalRequests: string[],
): SessionDiagnostics {
  const diagnostics: SessionDiagnostics = {
    login,
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    serverErrors: [],
    blockedExternalRequests,
  }

  page.on('console', (message) => {
    const text = message.text()
    if (message.type() === 'error' && !isIgnorableConsoleError(text)) {
      diagnostics.consoleErrors.push(text)
    } else if (message.type() === 'warning') {
      diagnostics.consoleWarnings.push(text)
    }
  })

  page.on('pageerror', (error) => {
    diagnostics.pageErrors.push(error.stack ?? error.message)
  })

  context.on('weberror', (webError) => {
    diagnostics.pageErrors.push(webError.error().stack ?? webError.error().message)
  })

  page.on('requestfailed', (request) => {
    const failure = request.failure()
    const url = request.url()
    if (failure?.errorText === 'net::ERR_ABORTED') return
    diagnostics.failedRequests.push({
      method: request.method(),
      url,
      failure: failure?.errorText ?? null,
    })
  })

  page.on('response', (response) => {
    if (response.status() >= 500) {
      diagnostics.serverErrors.push({
        method: response.request().method(),
        url: response.url(),
        status: response.status(),
      })
    }
  })

  return diagnostics
}
