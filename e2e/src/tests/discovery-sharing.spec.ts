import { test, expect } from '../fixtures/test'
import { SEED_PROJECTS, SEED_USERS, seedProjectByTitle } from '../data/seed'
import {
  clearFeedFilters,
  closeProjectDetail,
  expectCategoriesRequireSignIn,
  expectFeedCount,
  filterFeedByTag,
  openExploreTab,
  openProjectDetail,
  searchFeed,
} from '../support/session'
import { expectCardGitHubStats, expectDetailGitHubStats } from '../support/stats'

test.describe('discovery and sharing', () => {
  test('anonymous visitors discover seeded projects via search and tag filters', async ({
    app,
    database,
  }) => {
    const anon = await app.open()
    const api = app.api(anon)
    const bobProject = seedProjectByTitle('Campus Course Planner')

    await expectFeedCount(anon.page, 4)
    for (const project of SEED_PROJECTS) {
      await expect(
        anon.page.getByRole('button', { name: `View details for ${project.title}` }).first(),
      ).toBeVisible()
    }

    // Text search (matches title/description/owner/tag labels).
    await searchFeed(anon.page, 'planner')
    await expectFeedCount(anon.page, 1)
    await expect(
      anon.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
    await expect(anon.page.getByRole('button', { name: 'View details for ML Study Buddy' })).toHaveCount(0)

    await clearFeedFilters(anon.page)
    await expectFeedCount(anon.page, 4)

    // Search by owner login.
    await searchFeed(anon.page, 'carol-e2e')
    await expectFeedCount(anon.page, 1)
    await expect(
      anon.page.getByRole('button', { name: 'View details for ML Study Buddy' }).first(),
    ).toBeVisible()
    await clearFeedFilters(anon.page)
    await expectFeedCount(anon.page, 4)

    // Anonymous visitors cannot follow categories: the sidebar only offers "All projects" and
    // the picker asks them to sign in, because followed categories live on the account.
    await expect(anon.page.getByRole('button', { name: 'React', exact: true })).toHaveCount(0)
    await expectCategoriesRequireSignIn(anon.page)
    await expectFeedCount(anon.page, 4)

    // Backend API agrees with the UI filters.
    expect((await api.searchProjects({ q: 'planner' })).total).toBe(1)
    expect((await api.searchProjects({ q: 'carol-e2e' })).total).toBe(1)
    expect((await api.searchProjects({ tags: ['react'] })).total).toBe(2)
    const intersection = await api.searchProjects({ tags: ['react', 'typescript'] })
    expect(intersection.total).toBe(1)
    expect(intersection.items[0].id).toBe(bobProject.id)

    // Anonymous detail view shows GitHub stats cached from the fake GitHub API.
    const modal = await openProjectDetail(anon.page, 'Campus Course Planner')
    await expect(modal.getByText(bobProject.description, { exact: true })).toBeVisible()
    await expect(modal.getByText('@bob-e2e', { exact: true }).first()).toBeVisible()
    await expectDetailGitHubStats(modal, { stars: 12, forks: 3, watchers: 5 })
    await closeProjectDetail(modal)

    // Card statistics in the feed match the backend/database cache.
    await expectCardGitHubStats(anon.page, bobProject.id, { stars: 12, forks: 3, watchers: 5 })
    const cacheRow = await database.getGitHubCache('elevate-e2e/course-planner')
    expect(cacheRow?.stars).toBe(12)
    expect(cacheRow?.forks).toBe(3)
    expect(cacheRow?.watchers).toBe(5)

    // Opening the detail modal records a visit for the anonymous visitor.
    await expect
      .poll(async () => (await database.getActivityCounts(bobProject.id)).visits, { timeout: 10_000 })
      .toBe(1)
  })

  test('members follow categories and the list is stored on their account', async ({
    app,
    database,
  }) => {
    const carol = await app.open('carol')
    const carolApi = app.api(carol)
    await openExploreTab(carol.page)

    // Tag filter: react matches two seeded projects.
    await filterFeedByTag(carol.page, 'React')
    await expectFeedCount(carol.page, 2)
    await expect(
      carol.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
    await expect(
      carol.page.getByRole('button', { name: 'View details for Habit Tracker' }).first(),
    ).toBeVisible()

    // Adding a second followed category requires projects to match every selected category.
    await filterFeedByTag(carol.page, 'TypeScript')
    await expectFeedCount(carol.page, 1)
    await expect(
      carol.page.getByRole('button', { name: 'View details for Campus Course Planner' }).first(),
    ).toBeVisible()
    await expect(
      carol.page.getByRole('button', { name: 'View details for Habit Tracker' }),
    ).toHaveCount(0)

    await clearFeedFilters(carol.page)
    await expectFeedCount(carol.page, 4)

    // The followed categories are persisted for the member in the database, in follow order.
    await expect
      .poll(async () => database.getFollowedCategories(SEED_USERS.carol.id), { timeout: 10_000 })
      .toEqual(['react', 'typescript'])
    expect((await carolApi.getFollowedCategories()).map((tag) => tag.name)).toEqual([
      'react',
      'typescript',
    ])

    // A later session for the same member restores them from the database.
    const returning = await app.open('carol')
    await openExploreTab(returning.page)
    await expect(returning.page.getByRole('button', { name: 'React', exact: true })).toBeVisible()
    await expect(
      returning.page.getByRole('button', { name: 'TypeScript', exact: true }),
    ).toBeVisible()

    // Other members keep their own (empty) list.
    const alice = await app.open('alice')
    await openExploreTab(alice.page)
    await expect(alice.page.getByRole('button', { name: 'React', exact: true })).toHaveCount(0)
    expect(await database.getFollowedCategories(SEED_USERS.alice.id)).toEqual([])

    // Only categories from the predefined library can be followed.
    const rejected = await app
      .api(carol)
      .replaceFollowedCategories(['not-a-real-category'])
      .catch((error: Error) => error)
    expect(rejected).toBeInstanceOf(Error)
    expect((await carolApi.getFollowedCategories()).map((tag) => tag.name)).toEqual([
      'react',
      'typescript',
    ])
  })

  test('a project shared by one member is discoverable by others', async ({
    app,
    database,
  }) => {
    const alice = await app.open('alice')
    const aliceApi = app.api(alice)
    const created = await aliceApi.createProject({
      title: 'Shared UI Kit',
      description: 'Accessible components for student side projects.',
      githubUrl: 'https://github.com/elevate-e2e/shared-ui-kit',
      tags: ['javascript', 'react'],
    })
    expect(created.owner.githubLogin).toBe('alice-e2e')

    const carol = await app.open('carol')
    const carolApi = app.api(carol)
    await openExploreTab(carol.page)
    await searchFeed(carol.page, 'Shared UI Kit')
    await expectFeedCount(carol.page, 1)
    await expect(
      carol.page.getByRole('button', { name: 'View details for Shared UI Kit' }).first(),
    ).toBeVisible()
    await expect(carol.page.getByText('@alice-e2e', { exact: true }).first()).toBeVisible()

    const modal = await openProjectDetail(carol.page, 'Shared UI Kit', { signedIn: true })
    await expect(modal.getByText('Shared UI Kit', { exact: true })).toBeVisible()
    await closeProjectDetail(modal)

    // Carol's visit is recorded for Alice's project.
    await expect
      .poll(async () => (await carolApi.getProject(created.id)).activity.visits, { timeout: 10_000 })
      .toBe(1)
    const rows = await database.getActivityRows(created.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].actor_user_id).toBe(SEED_USERS.carol.id)
    expect(rows[0].activity_type).toBe('VISIT')

    // Profiles and feeds expose the shared project.
    const aliceProfile = await carolApi.getProfile('alice-e2e')
    expect(aliceProfile.projects.map((project) => project.id)).toEqual([created.id])
    expect((await carolApi.searchProjects({ q: 'Shared UI Kit' })).total).toBe(1)

    // The owner's own view of their project does not inflate visit counts.
    const selfVisit = await aliceApi.recordActivity(created.id, 'VISIT')
    expect(selfVisit.visits).toBe(1)
    expect((await database.getActivityCounts(created.id)).visits).toBe(1)
    expect((await aliceApi.getProject(created.id)).activity.visits).toBe(1)
  })
})
