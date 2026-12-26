import { test, expect } from '../fixtures/test'
import { SEED_USERS, seedProjectByTitle } from '../data/seed'
import {
  openExploreTab,
  openProjectDetail,
  searchFeed,
} from '../support/session'
import { expectDetailGitHubStats } from '../support/stats'

test.describe('concurrent interactions', () => {
  test('two members star the same project concurrently without lost updates', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const repoKey = `${project.repo.owner}/${project.repo.name}`

    const carol = await app.open('carol')
    const dave = await app.open('dave')

    for (const session of [carol, dave]) {
      await openExploreTab(session.page)
      await searchFeed(session.page, 'Campus Course Planner')
    }
    const carolModal = await openProjectDetail(carol.page, 'Campus Course Planner', {
      signedIn: true,
    })
    const daveModal = await openProjectDetail(dave.page, 'Campus Course Planner', {
      signedIn: true,
    })

    await expect(carolModal.getByTestId('star-toggle')).toContainText('Star on GitHub')
    await expect(daveModal.getByTestId('star-toggle')).toContainText('Star on GitHub')

    const carolResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    const daveResponse = dave.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await Promise.all([
      carolModal.getByTestId('star-toggle').click(),
      daveModal.getByTestId('star-toggle').click(),
    ])
    expect((await carolResponse).status()).toBe(200)
    expect((await daveResponse).status()).toBe(200)

    await expect(carolModal.getByTestId('star-toggle')).toContainText('Starred — click to unstar')
    await expect(daveModal.getByTestId('star-toggle')).toContainText('Starred — click to unstar')

    const repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(14)
    expect(repoState.support.stars['carol-e2e']).toBe(true)
    expect(repoState.support.stars['dave-e2e']).toBe(true)

    const starEvents = await fakeGithub.getEvents({ repo: repoKey, type: 'star' })
    expect(starEvents).toHaveLength(2)
    expect(starEvents.map((event) => event.login).sort()).toEqual(['carol-e2e', 'dave-e2e'])
    expect(starEvents.every((event) => event.changed)).toBe(true)

    // Refresh through one member's UI so the cache picks up both stars.
    const refreshResponse = dave.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await daveModal.getByTestId('refresh-github-stats').click()
    expect((await refreshResponse).status()).toBe(200)
    await expectDetailGitHubStats(daveModal, { stars: 14, forks: 3, watchers: 5 })

    await expect.poll(async () => (await database.getGitHubCache(repoKey))?.stars, { timeout: 10_000 }).toBe(14)
    expect((await app.api(carol).getSupportStatus(project.id)).starred).toBe(true)
    expect((await app.api(dave).getSupportStatus(project.id)).starred).toBe(true)

    // Both detail views recorded a visit; they belong to different users so both count.
    await expect
      .poll(async () => (await database.getActivityCounts(project.id)).visits, { timeout: 10_000 })
      .toBe(2)
    const rows = await database.getActivityRows(project.id)
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.actor_user_id).sort()).toEqual(
      [SEED_USERS.carol.id, SEED_USERS.dave.id].sort(),
    )

    const bob = await app.open('bob')
    const analytics = await app.api(bob).getAnalytics(14)
    expect(analytics).toMatchObject({
      totalVisits: 2,
      totalGithubClicks: 0,
      totalStars: 14,
      totalForks: 3,
      totalWatchers: 5,
    })
    expect(analytics.projects[0]).toMatchObject({ stars: 14, visits: 2, githubClicks: 0 })
  })

  test('concurrent duplicate activity requests collapse to one row per user and type', async ({
    app,
    database,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const carol = await app.open('carol')
    const dave = await app.open('dave')
    const carolApi = app.api(carol)
    const daveApi = app.api(dave)

    // Carol sends six concurrent VISIT requests and six concurrent GITHUB_CLICK requests.
    const carolVisits = await Promise.all(
      Array.from({ length: 6 }, () => carolApi.recordActivity(project.id, 'VISIT')),
    )
    expect(carolVisits.every((summary) => summary.visits === 1)).toBe(true)
    const carolClicks = await Promise.all(
      Array.from({ length: 6 }, () => carolApi.recordActivity(project.id, 'GITHUB_CLICK')),
    )
    expect(carolClicks.every((summary) => summary.githubClicks === 1)).toBe(true)

    let rows = await database.getActivityRows(project.id)
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.actor_user_id === SEED_USERS.carol.id)).toBe(true)

    // Dave sends his own concurrent events; they count separately from Carol's.
    const daveVisits = await Promise.all(
      Array.from({ length: 6 }, () => daveApi.recordActivity(project.id, 'VISIT')),
    )
    expect(daveVisits.every((summary) => summary.visits === 2)).toBe(true)
    const daveClicks = await Promise.all(
      Array.from({ length: 6 }, () => daveApi.recordActivity(project.id, 'GITHUB_CLICK')),
    )
    expect(daveClicks.every((summary) => summary.githubClicks === 2)).toBe(true)

    await expect
      .poll(async () => (await database.getActivityCounts(project.id)).visits, { timeout: 10_000 })
      .toBe(2)
    await expect
      .poll(async () => (await database.getActivityCounts(project.id)).githubClicks, { timeout: 10_000 })
      .toBe(2)

    rows = await database.getActivityRows(project.id)
    expect(rows).toHaveLength(4)
    expect(rows.filter((row) => row.activity_type === 'VISIT')).toHaveLength(2)
    expect(rows.filter((row) => row.activity_type === 'GITHUB_CLICK')).toHaveLength(2)
    expect(rows.filter((row) => row.actor_user_id === SEED_USERS.carol.id)).toHaveLength(2)
    expect(rows.filter((row) => row.actor_user_id === SEED_USERS.dave.id)).toHaveLength(2)

    const projectApi = await carolApi.getProject(project.id)
    expect(projectApi.activity).toEqual({ visits: 2, githubClicks: 2 })

    const bob = await app.open('bob')
    const analytics = await app.api(bob).getAnalytics(14)
    expect(analytics.totalVisits).toBe(2)
    expect(analytics.totalGithubClicks).toBe(2)
    const today = new Date().toISOString().slice(0, 10)
    expect(analytics.daily.find((day) => day.date === today)).toMatchObject({
      visits: 2,
      githubClicks: 2,
    })
  })

  test('concurrent project creation by different users stays isolated', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const alice = await app.open('alice')
    const dave = await app.open('dave')
    const aliceApi = app.api(alice)
    const daveApi = app.api(dave)

    const [aliceProject, daveProject] = await Promise.all([
      aliceApi.createProject({
        title: 'Concurrent Alice App',
        description: 'Created concurrently by Alice.',
        githubUrl: 'https://github.com/elevate-e2e/concurrent-alice',
        tags: ['react'],
      }),
      daveApi.createProject({
        title: 'Concurrent Dave App',
        description: 'Created concurrently by Dave.',
        githubUrl: 'https://github.com/elevate-e2e/concurrent-dave',
        tags: ['rust'],
      }),
    ])

    expect(aliceProject.owner.githubLogin).toBe('alice-e2e')
    expect(daveProject.owner.githubLogin).toBe('dave-e2e')
    expect(aliceProject.title).toBe('Concurrent Alice App')
    expect(daveProject.title).toBe('Concurrent Dave App')

    const aliceRow = await database.getProjectById(aliceProject.id)
    const daveRow = await database.getProjectById(daveProject.id)
    expect(aliceRow?.user_id).toBe(SEED_USERS.alice.id)
    expect(daveRow?.user_id).toBe(SEED_USERS.dave.id)
    expect(await database.countProjectsForUser(SEED_USERS.alice.id)).toBe(1)
    expect(await database.countProjectsForUser(SEED_USERS.dave.id)).toBe(3)

    const feed = await aliceApi.searchProjects({ q: 'Concurrent' })
    expect(feed.total).toBe(2)
    expect(feed.items.map((item) => item.title).sort()).toEqual([
      'Concurrent Alice App',
      'Concurrent Dave App',
    ])

    for (const repo of ['concurrent-alice', 'concurrent-dave']) {
      const calls = await fakeGithub.getCalls({ repo: `elevate-e2e/${repo}` })
      expect(calls.some((call) => call.path === `/repos/elevate-e2e/${repo}`)).toBe(true)
    }
  })
})
