import { config } from '../config'
import { test, expect } from '../fixtures/test'
import { seedProjectByTitle } from '../data/seed'
import {
  closeProjectDetail,
  openProjectDetail,
  openYourProjectsTab,
  signIn,
  signOut,
} from '../support/session'

test.describe('multi-user session isolation', () => {
  test('separate browser contexts keep independent authenticated sessions', async ({ app }) => {
    const alice = await app.open('alice')
    const bob = await app.open('bob')
    const aliceApi = app.api(alice)
    const bobApi = app.api(bob)

    await expect(alice.page.getByText('@alice-e2e', { exact: true }).first()).toBeVisible()
    await expect(bob.page.getByText('@bob-e2e', { exact: true }).first()).toBeVisible()

    expect((await aliceApi.me())?.githubLogin).toBe('alice-e2e')
    expect((await bobApi.me())?.githubLogin).toBe('bob-e2e')

    // Alice has no seeded projects; Bob owns "Campus Course Planner" only.
    await openYourProjectsTab(alice.page)
    await openYourProjectsTab(bob.page)
    await expect(alice.page.getByText("You haven't shared any projects yet.")).toBeVisible()
    await expect(
      alice.page.getByRole('button', { name: 'View details for Campus Course Planner' }),
    ).toHaveCount(0)
    await expect(
      bob.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
    await expect(bob.page.getByRole('button', { name: 'View details for ML Study Buddy' })).toHaveCount(0)

    const aliceProfile = await aliceApi.getProfile('alice-e2e')
    const bobProfile = await bobApi.getProfile('bob-e2e')
    expect(aliceProfile.projects).toHaveLength(0)
    expect(bobProfile.projects.map((project) => project.title)).toEqual(['Campus Course Planner'])

    // Signing out of one context must not affect the other.
    await signOut(alice.page)
    await expect(alice.page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible()
    expect(await aliceApi.me()).toBeNull()

    await expect(bob.page.getByText('@bob-e2e', { exact: true }).first()).toBeVisible()
    expect((await bobApi.me())?.githubLogin).toBe('bob-e2e')
  })

  test('anonymous visitors can browse public data but not authenticated endpoints', async ({
    app,
    database,
  }) => {
    const anon = await app.open()
    const anonApi = app.api(anon)
    const bobProject = seedProjectByTitle('Campus Course Planner')

    await expect(anon.page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible()
    await expect(anon.page.getByRole('button', { name: 'Sign out' })).toHaveCount(0)
    expect(await anonApi.me()).toBeNull()

    // Protected endpoints reject anonymous callers.
    const analyticsResponse = await anon.page.request.get(
      `${config.backendUrl}/api/me/analytics?days=14`,
    )
    expect(analyticsResponse.status()).toBe(401)
    const createResponse = await anon.page.request.post(`${config.backendUrl}/api/projects`, {
      data: {
        title: 'Anonymous Attempt',
        description: 'Should not be created',
        githubUrl: 'https://github.com/elevate-e2e/anonymous-attempt',
        tags: ['react'],
      },
    })
    expect(createResponse.status()).toBe(401)

    // Public discovery works without authentication.
    await expect(anon.page.getByText(/^4 projects$/)).toBeVisible()
    await expect(
      anon.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
    const profile = await anonApi.getProfile('bob-e2e')
    expect(profile.projects.map((project) => project.id)).toContain(bobProject.id)

    // Anonymous detail view cannot see signed-in support controls, but visits are recorded
    // against the anonymous viewer.
    const modal = await openProjectDetail(anon.page, 'Campus Course Planner')
    await expect(modal.getByTestId('star-toggle')).toHaveCount(0)
    await expect(modal.getByTestId('watch-toggle')).toHaveCount(0)
    await expect(modal.getByTestId('refresh-github-stats')).toHaveCount(0)
    await closeProjectDetail(modal)

    await expect
      .poll(async () => (await database.getActivityCounts(bobProject.id)).visits, { timeout: 10_000 })
      .toBe(1)
    const rows = await database.getActivityRows(bobProject.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].actor_user_id).toBeNull()
    expect(rows[0].activity_type).toBe('VISIT')
  })

  test('signing in as a different user in the same context replaces the identity', async ({ app }) => {
    const session = await app.open('alice')
    const api = app.api(session)

    expect((await api.me())?.githubLogin).toBe('alice-e2e')
    await expect(session.page.getByText('@alice-e2e', { exact: true }).first()).toBeVisible()

    await signOut(session.page)
    await signIn(session.page, 'bob')

    expect((await api.me())?.githubLogin).toBe('bob-e2e')
    await expect(session.page.getByText('@bob-e2e', { exact: true }).first()).toBeVisible()
    await openYourProjectsTab(session.page)
    await expect(
      session.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
  })
})
