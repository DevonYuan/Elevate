import { config } from '../config'
import { test, expect } from '../fixtures/test'

test.describe('mobile browser-assisted sign-in', () => {
  test('browser login polling issues a revocable bearer session for API calls', async ({
    request,
    browser,
  }) => {
    const backend = config.backendUrl

    const startResponse = await request.post(`${backend}/api/auth/mobile/start`)
    expect(startResponse.status()).toBe(200)
    const start = (await startResponse.json()) as {
      loginId: string
      loginUrl: string
      expiresInSeconds: number
    }
    expect(start.loginId).toBeTruthy()
    expect(start.loginUrl).toContain(`/api/auth/mobile/authorize?loginId=${start.loginId}`)
    expect(start.expiresInSeconds).toBeGreaterThan(0)

    const pendingPoll = await request.post(`${backend}/api/auth/mobile/poll`, {
      data: { loginId: start.loginId },
    })
    expect(pendingPoll.status()).toBe(200)
    expect((await pendingPoll.json()).status).toBe('pending')

    // Simulate the phone's browser: the fake GitHub identity cookie makes the
    // OAuth round trip complete as carol-e2e, then the backend redirects to the
    // completion page.
    const browserContext = await browser.newContext()
    try {
      await browserContext.addCookies([
        { name: 'elevate_e2e_user', value: 'carol-e2e', url: config.fakeGithubUrl },
      ])
      const page = await browserContext.newPage()
      await page.goto(start.loginUrl)
      await expect(page.getByRole('heading', { name: 'Signed in' })).toBeVisible({
        timeout: 15_000,
      })
    } finally {
      await browserContext.close()
    }

    const completedPoll = await request.post(`${backend}/api/auth/mobile/poll`, {
      data: { loginId: start.loginId },
    })
    expect(completedPoll.status()).toBe(200)
    const result = (await completedPoll.json()) as {
      status: string
      token: string
      user: { githubLogin: string }
    }
    expect(result.status).toBe('completed')
    expect(result.user.githubLogin).toBe('carol-e2e')
    expect(result.token).toBeTruthy()

    const me = await request.get(`${backend}/api/auth/me`, {
      headers: { Authorization: `Bearer ${result.token}` },
    })
    expect(me.status()).toBe(200)
    expect((await me.json()).githubLogin).toBe('carol-e2e')

    const analytics = await request.get(`${backend}/api/me/analytics?days=14`, {
      headers: { Authorization: `Bearer ${result.token}` },
    })
    expect(analytics.status()).toBe(200)

    const logout = await request.post(`${backend}/api/auth/logout`, {
      headers: { Authorization: `Bearer ${result.token}` },
    })
    expect(logout.status()).toBe(204)

    const meAfterLogout = await request.get(`${backend}/api/auth/me`, {
      headers: { Authorization: `Bearer ${result.token}` },
    })
    expect(meAfterLogout.status()).toBe(401)

    // Completed attempts are single-use.
    const expiredPoll = await request.post(`${backend}/api/auth/mobile/poll`, {
      data: { loginId: start.loginId },
    })
    expect((await expiredPoll.json()).status).toBe('expired')
  })
})
