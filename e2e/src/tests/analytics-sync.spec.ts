import { test, expect } from '../fixtures/test'
import { SEED_USERS, seedProjectByTitle } from '../data/seed'
import {
  closeProjectDetail,
  openAnalyticsTab,
  openExploreTab,
  openProjectDetail,
  openYourProjectsTab,
  readNumber,
  searchFeed,
} from '../support/session'
import { expectCardActivity, expectCardGitHubStats, expectDetailGitHubStats } from '../support/stats'

test.describe('analytics synchronization', () => {
  test('frontend analytics match backend and database state across users', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const repoKey = `${project.repo.owner}/${project.repo.name}`

    const carol = await app.open('carol')
    const carolApi = app.api(carol)

    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Campus Course Planner')
    const modal = await openProjectDetail(carol.page, 'Campus Course Planner', { signedIn: true })

    // Opening the detail modal records a VISIT for Carol.
    await expect
      .poll(async () => (await carolApi.getProject(project.id)).activity.visits, { timeout: 10_000 })
      .toBe(1)

    // Clicking the GitHub link records a GITHUB_CLICK.
    const clickResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/activity`) &&
        response.request().method() === 'POST',
    )
    await modal.getByRole('link', { name: 'GitHub repository ↗' }).click()
    expect((await clickResponse).status()).toBe(200)
    await expect
      .poll(async () => (await carolApi.getProject(project.id)).activity.githubClicks, {
        timeout: 10_000,
      })
      .toBe(1)

    // Carol supports the project (star + watch) and refreshes GitHub stats.
    const starResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await modal.getByTestId('star-toggle').click()
    expect((await starResponse).status()).toBe(200)
    await expect(modal.getByTestId('star-toggle')).toContainText('Starred — click to unstar')

    const watchResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/watch`) &&
        response.request().method() === 'PUT',
    )
    await modal.getByTestId('watch-toggle').click()
    expect((await watchResponse).status()).toBe(200)
    await expect(modal.getByTestId('watch-toggle')).toContainText('Watching — click to unwatch')

    const refreshResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await modal.getByTestId('refresh-github-stats').click()
    expect((await refreshResponse).status()).toBe(200)
    await expectDetailGitHubStats(modal, { stars: 13, forks: 3, watchers: 6 })
    await closeProjectDetail(modal)

    await expect.poll(async () => (await database.getGitHubCache(repoKey))?.stars, { timeout: 10_000 }).toBe(13)
    const cacheBefore = await database.getGitHubCache(repoKey)
    expect(cacheBefore?.forks).toBe(3)
    expect(cacheBefore?.watchers).toBe(6)

    const bob = await app.open('bob')
    const bobApi = app.api(bob)

    // Bob's dashboard card statistics reflect measured activity and synced GitHub stats.
    await expectCardActivity(bob.page, project.id, { visits: 1, githubClicks: 1 })
    await expectCardGitHubStats(bob.page, project.id, { stars: 13, forks: 3, watchers: 6 })

    await openAnalyticsTab(bob.page)

    const uiTotals = {
      visits: await readNumber(bob.page.getByTestId('analytics-total-visits')),
      githubClicks: await readNumber(bob.page.getByTestId('analytics-total-githubClicks')),
      stars: await readNumber(bob.page.getByTestId('analytics-total-stars')),
      forks: await readNumber(bob.page.getByTestId('analytics-total-forks')),
      watchers: await readNumber(bob.page.getByTestId('analytics-total-watchers')),
    }

    await expect(bob.page.getByTestId(`analytics-project-${project.id}-activity`)).toHaveText(
      '1 visit · 1 GitHub click',
    )
    await expect(bob.page.getByTestId(`analytics-project-${project.id}-github`)).toHaveText(
      '13 stars · 3 forks · 6 watchers on GitHub',
    )

    const analytics = await bobApi.getAnalytics(14)
    expect(uiTotals).toEqual({
      visits: analytics.totalVisits,
      githubClicks: analytics.totalGithubClicks,
      stars: analytics.totalStars,
      forks: analytics.totalForks,
      watchers: analytics.totalWatchers,
    })
    expect(analytics).toMatchObject({
      totalVisits: 1,
      totalGithubClicks: 1,
      totalStars: 13,
      totalForks: 3,
      totalWatchers: 6,
    })
    expect(analytics.projects).toHaveLength(1)
    expect(analytics.projects[0]).toMatchObject({
      id: project.id,
      title: 'Campus Course Planner',
      visits: 1,
      githubClicks: 1,
      stars: 13,
      forks: 3,
      watchers: 6,
    })

    const today = new Date().toISOString().slice(0, 10)
    expect(analytics.daily.find((day) => day.date === today)).toMatchObject({
      visits: 1,
      githubClicks: 1,
    })

    // Database matches the API and the UI.
    const activityRows = await database.getActivityRows(project.id)
    expect(activityRows).toHaveLength(2)
    expect(activityRows.map((row) => row.activity_type).sort()).toEqual(['GITHUB_CLICK', 'VISIT'])
    expect(activityRows.every((row) => row.actor_user_id === SEED_USERS.carol.id)).toBe(true)
    const counts = await database.getActivityCounts(project.id)
    expect(counts).toEqual({ visits: 1, githubClicks: 1 })
    const cacheRow = await database.getGitHubCache(repoKey)
    expect({ stars: cacheRow?.stars, forks: cacheRow?.forks, watchers: cacheRow?.watchers }).toEqual({
      stars: 13,
      forks: 3,
      watchers: 6,
    })

    // The owner viewing their own project must not inflate their own visits.
    const selfVisit = await bobApi.recordActivity(project.id, 'VISIT')
    expect(selfVisit.visits).toBe(1)
    expect((await database.getActivityCounts(project.id)).visits).toBe(1)
    expect((await bobApi.getProject(project.id)).activity).toEqual({ visits: 1, githubClicks: 1 })

    // Analytics resynchronization after the external GitHub stats change.
    await fakeGithub.setRepo(project.repo.owner, project.repo.name, { stars: 99, forks: 11, watchers: 22 })

    await openYourProjectsTab(bob.page)
    const detailAgain = await openProjectDetail(bob.page, 'Campus Course Planner', { signedIn: true })
    const syncResponse = bob.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await detailAgain.getByTestId('refresh-github-stats').click()
    expect((await syncResponse).status()).toBe(200)
    await expectDetailGitHubStats(detailAgain, { stars: 99, forks: 11, watchers: 22 })
    await closeProjectDetail(detailAgain)

    await expect.poll(async () => (await database.getGitHubCache(repoKey))?.stars, { timeout: 10_000 }).toBe(99)
    const syncedCache = await database.getGitHubCache(repoKey)
    expect(syncedCache?.forks).toBe(11)
    expect(syncedCache?.watchers).toBe(22)

    await openAnalyticsTab(bob.page)
    await expect(bob.page.getByTestId('analytics-total-stars')).toHaveText('99')
    await expect(bob.page.getByTestId('analytics-total-forks')).toHaveText('11')
    await expect(bob.page.getByTestId('analytics-total-watchers')).toHaveText('22')

    const syncedAnalytics = await bobApi.getAnalytics(14)
    expect(syncedAnalytics).toMatchObject({
      totalVisits: 1,
      totalGithubClicks: 1,
      totalStars: 99,
      totalForks: 11,
      totalWatchers: 22,
    })
    expect(syncedAnalytics.projects[0]).toMatchObject({
      stars: 99,
      forks: 11,
      watchers: 22,
    })
  })

  test('duplicate visits and GitHub clicks are deduplicated across page loads', async ({
    app,
    database,
  }) => {
    const project = seedProjectByTitle('Campus Course Planner')
    const carol = await app.open('carol')
    const carolApi = app.api(carol)

    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Campus Course Planner')
    const modal = await openProjectDetail(carol.page, 'Campus Course Planner', { signedIn: true })

    await expect
      .poll(async () => (await carolApi.getProject(project.id)).activity.visits, { timeout: 10_000 })
      .toBe(1)

    // Click the GitHub link twice on the same day.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const clickResponse = carol.page.waitForResponse(
        (response) =>
          response.url().endsWith(`/api/projects/${project.id}/activity`) &&
          response.request().method() === 'POST',
      )
      await modal.getByRole('link', { name: 'GitHub repository ↗' }).click()
      expect((await clickResponse).status()).toBe(200)
    }
    await expect
      .poll(async () => (await carolApi.getProject(project.id)).activity.githubClicks, {
        timeout: 10_000,
      })
      .toBe(1)

    // Reload the app (clearing the client-side visit cache) and open the modal again:
    // the backend still deduplicates the visit for the same user/project/day.
    await carol.page.reload({ waitUntil: 'domcontentloaded' })
    await expect(carol.page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 })
    await expect(carol.page.getByText('@carol-e2e', { exact: true }).first()).toBeVisible()
    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Campus Course Planner')
    const visitPost = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/activity`) &&
        response.request().method() === 'POST',
    )
    const modalAgain = await openProjectDetail(carol.page, 'Campus Course Planner', {
      signedIn: true,
    })
    expect((await visitPost).status()).toBe(200)
    await closeProjectDetail(modalAgain)

    const activity = (await carolApi.getProject(project.id)).activity
    expect(activity).toEqual({ visits: 1, githubClicks: 1 })

    const rows = await database.getActivityRows(project.id)
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.activity_type).sort()).toEqual(['GITHUB_CLICK', 'VISIT'])
    expect(rows.every((row) => row.actor_user_id === SEED_USERS.carol.id)).toBe(true)

    const bob = await app.open('bob')
    const analytics = await app.api(bob).getAnalytics(14)
    expect(analytics.totalVisits).toBe(1)
    expect(analytics.totalGithubClicks).toBe(1)
    expect(analytics.projects[0]).toMatchObject({ visits: 1, githubClicks: 1 })
  })
})
