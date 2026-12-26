import { test, expect } from '../fixtures/test'
import { seedProjectByTitle } from '../data/seed'
import {
  openExploreTab,
  openProjectDetail,
  searchFeed,
} from '../support/session'
import { expectDetailGitHubStats } from '../support/stats'

test.describe('support actions (stars and watches)', () => {
  test('a member stars and watches a project, syncs stats, then removes support', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const carol = await app.open('carol')
    const api = app.api(carol)
    const project = seedProjectByTitle('Campus Course Planner')
    const repoKey = `${project.repo.owner}/${project.repo.name}`

    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Campus Course Planner')
    const modal = await openProjectDetail(carol.page, 'Campus Course Planner', { signedIn: true })

    await expectDetailGitHubStats(modal, { stars: 12, forks: 3, watchers: 5 })
    await expect(modal.getByTestId('star-toggle')).toContainText('Star on GitHub')
    await expect(modal.getByTestId('watch-toggle')).toContainText('Watch on GitHub')
    expect(await api.getSupportStatus(project.id)).toEqual({ starred: false, watching: false })

    // Star on GitHub through the UI.
    const starResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'PUT',
    )
    await modal.getByTestId('star-toggle').click()
    expect((await starResponse).status()).toBe(200)
    await expect(modal.getByTestId('star-toggle')).toContainText('Starred — click to unstar')

    let repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(13)
    expect(repoState.support.stars['carol-e2e']).toBe(true)
    expect(await api.getSupportStatus(project.id)).toEqual({ starred: true, watching: false })

    // Refreshing pulls the updated GitHub counts into the cache.
    const refreshResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await modal.getByTestId('refresh-github-stats').click()
    expect((await refreshResponse).status()).toBe(200)
    await expectDetailGitHubStats(modal, { stars: 13, forks: 3, watchers: 5 })
    await expect
      .poll(async () => (await database.getGitHubCache(repoKey))?.stars, { timeout: 10_000 })
      .toBe(13)
    expect((await database.getGitHubCache(repoKey))?.forks).toBe(3)
    expect((await database.getGitHubCache(repoKey))?.watchers).toBe(5)
    expect((await api.getProject(project.id)).githubStats).toMatchObject({
      stars: 13,
      forks: 3,
      watchers: 5,
    })

    // Watch on GitHub.
    const watchResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/watch`) &&
        response.request().method() === 'PUT',
    )
    await modal.getByTestId('watch-toggle').click()
    expect((await watchResponse).status()).toBe(200)
    await expect(modal.getByTestId('watch-toggle')).toContainText('Watching — click to unwatch')

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.watchers).toBe(6)
    expect(repoState.support.watches['carol-e2e']).toBe(true)
    expect(await api.getSupportStatus(project.id)).toEqual({ starred: true, watching: true })

    const watchRefreshResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await modal.getByTestId('refresh-github-stats').click()
    expect((await watchRefreshResponse).status()).toBe(200)
    await expectDetailGitHubStats(modal, { stars: 13, forks: 3, watchers: 6 })
    await expect
      .poll(async () => (await database.getGitHubCache(repoKey))?.watchers, { timeout: 10_000 })
      .toBe(6)

    // Remove support: unstar and unwatch.
    const unstarResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/star`) &&
        response.request().method() === 'DELETE',
    )
    await modal.getByTestId('star-toggle').click()
    expect((await unstarResponse).status()).toBe(200)
    await expect(modal.getByTestId('star-toggle')).toContainText('Star on GitHub')

    const unwatchResponse = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/watch`) &&
        response.request().method() === 'DELETE',
    )
    await modal.getByTestId('watch-toggle').click()
    expect((await unwatchResponse).status()).toBe(200)
    await expect(modal.getByTestId('watch-toggle')).toContainText('Watch on GitHub')

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(12)
    expect(repoState.repo.watchers).toBe(5)
    expect(repoState.support.stars['carol-e2e']).toBe(false)
    expect(repoState.support.watches['carol-e2e']).toBe(false)
    expect(await api.getSupportStatus(project.id)).toEqual({ starred: false, watching: false })

    const finalRefresh = carol.page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/projects/${project.id}/github/refresh`) &&
        response.request().method() === 'POST',
    )
    await modal.getByTestId('refresh-github-stats').click()
    expect((await finalRefresh).status()).toBe(200)
    await expectDetailGitHubStats(modal, { stars: 12, forks: 3, watchers: 5 })
    await expect
      .poll(async () => (await database.getGitHubCache(repoKey))?.stars, { timeout: 10_000 })
      .toBe(12)
    await expect
      .poll(async () => (await database.getGitHubCache(repoKey))?.watchers, { timeout: 10_000 })
      .toBe(5)

    const events = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey })
    expect(events.map((event) => event.type)).toEqual(['star', 'watch', 'unstar', 'unwatch'])
    expect(events.every((event) => event.changed)).toBe(true)
    const calls = await fakeGithub.getCalls({ repo: repoKey })
    expect(calls.some((call) => call.path === `/repos/${repoKey}`)).toBe(true)
  })

  test('duplicate star/watch actions are idempotent', async ({ app, fakeGithub, database }) => {
    const carol = await app.open('carol')
    const api = app.api(carol)
    const project = seedProjectByTitle('Campus Course Planner')
    const repoKey = `${project.repo.owner}/${project.repo.name}`

    // Concurrent duplicate stars: both requests succeed, but the repo only gains one star.
    const stars = await Promise.all([api.star(project.id), api.star(project.id)])
    expect(stars).toEqual([{ starred: true }, { starred: true }])

    let repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(13)
    expect(repoState.support.stars['carol-e2e']).toBe(true)
    const starEvents = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey, type: 'star' })
    expect(starEvents).toHaveLength(2)
    expect(starEvents.map((event) => event.changed).sort()).toEqual([false, true])

    // Concurrent duplicate unstars: no double decrement.
    const unstars = await Promise.all([api.unstar(project.id), api.unstar(project.id)])
    expect(unstars).toEqual([{ starred: false }, { starred: false }])

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.stars).toBe(12)
    expect(repoState.support.stars['carol-e2e']).toBe(false)
    const unstarEvents = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey, type: 'unstar' })
    expect(unstarEvents).toHaveLength(2)
    expect(unstarEvents.map((event) => event.changed).sort()).toEqual([false, true])

    // Concurrent duplicate watches: watcher count changes once.
    const watches = await Promise.all([api.watch(project.id), api.watch(project.id)])
    expect(watches).toEqual([{ watching: true }, { watching: true }])

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.watchers).toBe(6)
    expect(repoState.support.watches['carol-e2e']).toBe(true)
    const watchEvents = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey, type: 'watch' })
    expect(watchEvents).toHaveLength(2)
    expect(watchEvents.map((event) => event.changed).sort()).toEqual([false, true])

    // Concurrent duplicate unwatches: watcher count changes once back.
    const unwatches = await Promise.all([api.unwatch(project.id), api.unwatch(project.id)])
    expect(unwatches).toEqual([{ watching: false }, { watching: false }])

    repoState = await fakeGithub.getRepo(project.repo.owner, project.repo.name)
    expect(repoState.repo.watchers).toBe(5)
    expect(repoState.support.watches['carol-e2e']).toBe(false)
    const unwatchEvents = await fakeGithub.getEvents({ login: 'carol-e2e', repo: repoKey, type: 'unwatch' })
    expect(unwatchEvents).toHaveLength(2)
    expect(unwatchEvents.map((event) => event.changed).sort()).toEqual([false, true])

    expect(await api.getSupportStatus(project.id)).toEqual({ starred: false, watching: false })
    const refreshed = await api.refreshGitHubStats(project.id)
    expect(refreshed.githubStats).toMatchObject({ stars: 12, forks: 3, watchers: 5 })
    const cacheRow = await database.getGitHubCache(repoKey)
    expect(cacheRow?.stars).toBe(12)
    expect(cacheRow?.forks).toBe(3)
    expect(cacheRow?.watchers).toBe(5)
  })
})
