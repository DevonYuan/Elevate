import { config } from '../config'
import { test, expect } from '../fixtures/test'
import { SEED_USERS, seedProjectByTitle } from '../data/seed'
import {
  closeProjectDetail,
  openExploreTab,
  openProjectDetail,
  openYourProjectsTab,
  searchFeed,
} from '../support/session'

const backend = config.backendUrl
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])

test.describe('authorization failures', () => {
  test('unauthenticated requests to protected endpoints are rejected', async ({
    app,
    request,
    database,
  }) => {
    const bobProject = seedProjectByTitle('Campus Course Planner')
    const projectBody = {
      title: 'Unauthorized Change',
      description: 'Should never be applied.',
      githubUrl: 'https://github.com/elevate-e2e/unauthorized-change',
      tags: ['react'],
    }

    expect((await request.get(`${backend}/api/auth/me`)).status()).toBe(401)
    expect((await request.get(`${backend}/api/me/analytics?days=14`)).status()).toBe(401)
    expect((await request.post(`${backend}/api/projects`, { data: projectBody })).status()).toBe(401)
    expect(
      (await request.put(`${backend}/api/projects/${bobProject.id}`, { data: projectBody })).status(),
    ).toBe(401)
    expect((await request.delete(`${backend}/api/projects/${bobProject.id}`)).status()).toBe(401)
    expect(
      (
        await request.post(`${backend}/api/projects/${bobProject.id}/images`, {
          multipart: {
            image: { name: 'shot.png', mimeType: 'image/png', buffer: PNG_BYTES },
          },
        })
      ).status(),
    ).toBe(401)
    expect(
      (await request.post(`${backend}/api/projects/${bobProject.id}/github/refresh`)).status(),
    ).toBe(401)
    expect(
      (await request.put(`${backend}/api/projects/${bobProject.id}/github/star`)).status(),
    ).toBe(401)
    expect(
      (await request.delete(`${backend}/api/projects/${bobProject.id}/github/star`)).status(),
    ).toBe(401)
    expect(
      (await request.put(`${backend}/api/projects/${bobProject.id}/github/watch`)).status(),
    ).toBe(401)
    expect(
      (await request.delete(`${backend}/api/projects/${bobProject.id}/github/watch`)).status(),
    ).toBe(401)
    expect(
      (await request.get(`${backend}/api/projects/${bobProject.id}/github/support-status`)).status(),
    ).toBe(401)

    // Public read endpoints remain accessible.
    expect((await request.get(`${backend}/api/projects`)).status()).toBe(200)
    expect((await request.get(`${backend}/api/projects/${bobProject.id}`)).status()).toBe(200)
    expect((await request.get(`${backend}/api/users/bob-e2e`)).status()).toBe(200)
    expect((await request.get(`${backend}/api/tags?q=react`)).status()).toBe(200)

    // Anonymous UI does not expose support or creation controls.
    const anon = await app.open()
    await expect(anon.page.getByRole('button', { name: 'Post project' })).toHaveCount(0)
    const modal = await openProjectDetail(anon.page, 'Campus Course Planner')
    await expect(modal.getByTestId('star-toggle')).toHaveCount(0)
    await expect(modal.getByTestId('watch-toggle')).toHaveCount(0)
    await expect(modal.getByTestId('refresh-github-stats')).toHaveCount(0)
    await closeProjectDetail(modal)

    // The seeded project was untouched.
    const row = await database.getProjectById(bobProject.id)
    expect(row?.title).toBe('Campus Course Planner')
  })

  test('a signed-in member cannot modify or delete another member project', async ({
    app,
    database,
  }) => {
    const bobProject = seedProjectByTitle('Campus Course Planner')
    const alice = await app.open('alice')
    const aliceContext = alice.context

    const updateResponse = await aliceContext.request.put(
      `${backend}/api/projects/${bobProject.id}`,
      {
        data: {
          title: 'Hijacked Title',
          description: 'Hijacked description',
          githubUrl: 'https://github.com/elevate-e2e/hijacked',
          tags: ['react'],
        },
      },
    )
    expect(updateResponse.status()).toBe(403)

    const deleteResponse = await aliceContext.request.delete(
      `${backend}/api/projects/${bobProject.id}`,
    )
    expect(deleteResponse.status()).toBe(403)

    const imageResponse = await aliceContext.request.post(
      `${backend}/api/projects/${bobProject.id}/images`,
      {
        multipart: {
          image: { name: 'shot.png', mimeType: 'image/png', buffer: PNG_BYTES },
        },
      },
    )
    expect(imageResponse.status()).toBe(403)

    const missingId = '00000000-0000-4000-8000-00000000ffff'
    const missingUpdate = await aliceContext.request.put(`${backend}/api/projects/${missingId}`, {
      data: {
        title: 'Missing',
        description: 'Missing',
        githubUrl: 'https://github.com/elevate-e2e/missing',
        tags: ['react'],
      },
    })
    expect(missingUpdate.status()).toBe(404)
    expect((await aliceContext.request.delete(`${backend}/api/projects/${missingId}`)).status()).toBe(
      404,
    )

    // Backend state and database are unchanged.
    const project = await app.api(alice).getProject(bobProject.id)
    expect(project.title).toBe('Campus Course Planner')
    expect(project.description).toBe(bobProject.description)
    const row = await database.getProjectById(bobProject.id)
    expect(row?.title).toBe('Campus Course Planner')
    expect(row?.user_id).toBe(SEED_USERS.bob.id)
    expect(await database.getProjectsByOwnerLogin('bob-e2e')).toHaveLength(1)
    const imageRows = await database.query('SELECT id FROM project_images WHERE project_id = $1', [
      bobProject.id,
    ])
    expect(imageRows).toHaveLength(0)

    // Alice's own dashboard never lists Bob's project.
    await openYourProjectsTab(alice.page)
    await expect(alice.page.getByText("You haven't shared any projects yet.")).toBeVisible()
    await expect(
      alice.page.getByRole('button', { name: 'View details for Campus Course Planner' }),
    ).toHaveCount(0)
  })

  test('free accounts are limited to one project while premium accounts can share more', async ({
    app,
    database,
  }) => {
    const alice = await app.open('alice')
    const aliceApi = app.api(alice)

    const created = await aliceApi.createProject({
      title: 'Only Slot',
      description: 'Alice can only share a single project as a free member.',
      githubUrl: 'https://github.com/elevate-e2e/only-slot',
      tags: ['react'],
    })
    expect(created.owner.githubLogin).toBe('alice-e2e')

    await alice.page.reload({ waitUntil: 'domcontentloaded' })
    await expect(alice.page.getByRole('button', { name: 'Sign out' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(alice.page.getByText('@alice-e2e', { exact: true }).first()).toBeVisible()
    await openYourProjectsTab(alice.page)
    await expect(
      alice.page.getByRole('button', { name: 'View details for Only Slot' }).first(),
    ).toBeVisible()
    await expect(alice.page.getByText(/Free accounts can share 1 project/)).toBeVisible()
    await expect(alice.page.getByRole('button', { name: 'Post project', exact: true })).toHaveCount(0)

    const secondResponse = await alice.context.request.post(`${backend}/api/projects`, {
      data: {
        title: 'Second Slot',
        description: 'Should be rejected by the free project limit.',
        githubUrl: 'https://github.com/elevate-e2e/second-slot',
        tags: ['react'],
      },
    })
    expect(secondResponse.status()).toBe(403)
    expect(await secondResponse.text()).toContain('Free accounts can share at most 1 project')
    expect(await database.countProjectsForUser(SEED_USERS.alice.id)).toBe(1)

    // Dave is a premium member and already owns two seeded projects.
    const dave = await app.open('dave')
    const daveCreated = await app.api(dave).createProject({
      title: 'Premium Third Project',
      description: 'Premium members can share more than one project.',
      githubUrl: 'https://github.com/elevate-e2e/premium-third',
      tags: ['rust'],
    })
    expect(daveCreated.owner.githubLogin).toBe('dave-e2e')
    expect(await database.countProjectsForUser(SEED_USERS.dave.id)).toBe(3)
  })

  test('GitHub authorization and permission failures surface as errors without state changes', async ({
    app,
    fakeGithub,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const repoKey = `${project.repo.owner}/${project.repo.name}`
    const carol = await app.open('carol')

    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Campus Course Planner')
    const modal = await openProjectDetail(carol.page, 'Campus Course Planner', { signedIn: true })
    const starToggle = modal.getByTestId('star-toggle')
    const watchToggle = modal.getByTestId('watch-toggle')
    await expect(starToggle).toContainText('Star on GitHub')

    // Mocked GitHub returns 401 for the star mutation -> backend maps to 401.
    await fakeGithub.injectFailure({
      action: 'star',
      status: 401,
      login: 'carol-e2e',
      repo: repoKey,
      count: 1,
    })
    let starPut = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await starToggle.click()
    expect((await starPut).status()).toBe(401)
    await expect(
      modal.getByText('GitHub authorization is unavailable. Please sign in again.'),
    ).toBeVisible()

    // Mocked GitHub returns 403 for the star mutation.
    await fakeGithub.injectFailure({
      action: 'star',
      status: 403,
      login: 'carol-e2e',
      repo: repoKey,
      count: 1,
    })
    starPut = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await starToggle.click()
    expect((await starPut).status()).toBe(403)
    await expect(modal.getByText(/GitHub did not allow the star update/)).toBeVisible()

    // Mocked GitHub returns 403 for the watch mutation.
    await fakeGithub.injectFailure({
      action: 'watch',
      status: 403,
      login: 'carol-e2e',
      repo: repoKey,
      count: 1,
    })
    const watchPut = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/watch`) &&
        response.request().method() === 'PUT',
    )
    await watchToggle.click()
    expect((await watchPut).status()).toBe(403)
    await expect(modal.getByText(/GitHub did not allow the watch update/)).toBeVisible()

    let repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(12)
    expect(repoState.repo.watchers).toBe(5)
    expect(repoState.support.stars['carol-e2e']).toBeUndefined()
    expect(repoState.support.watches['carol-e2e']).toBeUndefined()
    expect(await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey })).toHaveLength(0)

    // Clearing the injected failures allows a normal star to succeed.
    await fakeGithub.clearFailures()
    const successPut = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await starToggle.click()
    expect((await successPut).status()).toBe(200)
    await expect(starToggle).toContainText('Starred — click to unstar')
    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(13)
    expect(repoState.support.stars['carol-e2e']).toBe(true)

    // Expiring the member's GitHub token produces a 401 on the next support action.
    await fakeGithub.expireTokens('carol-e2e')
    const expiredUnstar = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'DELETE',
    )
    await starToggle.click()
    expect((await expiredUnstar).status()).toBe(401)
    await expect(
      modal.getByText('GitHub authorization is unavailable. Please sign in again.'),
    ).toBeVisible()

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(13)
    expect(repoState.support.stars['carol-e2e']).toBe(true)
    const events = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'star', changed: true })
  })

  test('personal analytics only include projects owned by the signed-in member', async ({
    app,
    database,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const alice = await app.open('alice')
    const bob = await app.open('bob')
    const carol = await app.open('carol')
    const dave = await app.open('dave')

    await app.api(carol).recordActivity(project.id, 'VISIT')
    await app.api(carol).recordActivity(project.id, 'GITHUB_CLICK')

    const bobAnalytics = await app.api(bob).getAnalytics(14)
    expect(bobAnalytics.projects).toHaveLength(1)
    expect(bobAnalytics).toMatchObject({
      totalVisits: 1,
      totalGithubClicks: 1,
      totalStars: 12,
      totalForks: 3,
      totalWatchers: 5,
    })
    expect(bobAnalytics.projects[0]).toMatchObject({
      id: project.id,
      title: 'Campus Course Planner',
      visits: 1,
      githubClicks: 1,
      stars: 12,
      forks: 3,
      watchers: 5,
    })
    const today = new Date().toISOString().slice(0, 10)
    expect(bobAnalytics.daily).toHaveLength(14)
    expect(bobAnalytics.daily.find((day) => day.date === today)).toMatchObject({
      visits: 1,
      githubClicks: 1,
    })

    // Alice owns no projects; Bob's activity must not leak into her analytics.
    const aliceAnalytics = await app.api(alice).getAnalytics(14)
    expect(aliceAnalytics.projects).toHaveLength(0)
    expect(aliceAnalytics).toMatchObject({
      totalVisits: 0,
      totalGithubClicks: 0,
      totalStars: 0,
      totalForks: 0,
      totalWatchers: 0,
    })

    // Carol's analytics only cover the project she owns.
    const carolAnalytics = await app.api(carol).getAnalytics(14)
    expect(carolAnalytics.projects.map((item) => item.title)).toEqual(['ML Study Buddy'])
    expect(carolAnalytics).toMatchObject({
      totalVisits: 0,
      totalGithubClicks: 0,
      totalStars: 40,
      totalForks: 8,
      totalWatchers: 10,
    })

    // Premium member Dave aggregates both of his seeded projects.
    const daveAnalytics = await app.api(dave).getAnalytics(14)
    expect(daveAnalytics.projects.map((item) => item.title).sort()).toEqual([
      'Habit Tracker',
      'Rust Ray Tracer',
    ])
    expect(daveAnalytics).toMatchObject({
      totalVisits: 0,
      totalGithubClicks: 0,
      totalStars: 32,
      totalForks: 7,
      totalWatchers: 6,
    })

    const rows = await database.getActivityRows(project.id)
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.actor_user_id === SEED_USERS.carol.id)).toBe(true)
    expect(await database.getProjectsByOwnerLogin('alice-e2e')).toHaveLength(0)
    expect(await database.getProjectsByOwnerLogin('carol-e2e')).toHaveLength(1)
    expect(await database.getProjectsByOwnerLogin('dave-e2e')).toHaveLength(2)
  })
})
