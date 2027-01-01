import { config } from '../config'
import { test, expect } from '../fixtures/test'
import { SEED_PROJECTS, seedProjectByTitle } from '../data/seed'
import type { Database } from '../db/database'
import type { BrowserSession } from '../support/session'
import { closeProjectDetail, openExploreTab } from '../support/session'

function monthOffset(offset: number): string {
  const now = new Date()
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

async function refreshProject(session: BrowserSession, projectId: string): Promise<void> {
  const response = await session.context.request.post(
    `${config.backendUrl}/api/projects/${projectId}/github/refresh`,
  )
  expect(response.status()).toBe(200)
}

async function upsertMonthlyStars(
  database: Database,
  repositoryFullName: string,
  month: string,
  starsReceived: number,
): Promise<void> {
  await database.query(
    `INSERT INTO github_repository_monthly_stars
       (id, repository_full_name, month, stars_received, last_observed_stars, updated_at)
     VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW())
     ON CONFLICT (repository_full_name, month)
     DO UPDATE SET stars_received = EXCLUDED.stars_received, updated_at = NOW()`,
    [repositoryFullName, month, starsReceived, starsReceived],
  )
}

async function fetchProjectOfTheMonth(request: {
  get: (url: string) => Promise<{ json: () => Promise<unknown> }>
}): Promise<{
  month: string
  starsReceived: number
  project: { title: string; githubStats: { stars: number } } | null
}> {
  const response = await request.get(`${config.backendUrl}/api/projects/project-of-the-month`)
  return (await response.json()) as {
    month: string
    starsReceived: number
    project: { title: string; githubStats: { stars: number } } | null
  }
}

test.describe('project of the month and trending', () => {
  test('the featured project is the one with the most stars gained in the previous month', async ({
    app,
    request,
    database,
  }) => {
    const previousMonth = monthOffset(-1)
    const currentMonth = monthOffset(0)

    // Previous month's leaderboard: Habit Tracker gained the most (+6) even though
    // its total (7) is lower than ML Study Buddy (40) and Rust Ray Tracer (25).
    await upsertMonthlyStars(database, 'elevate-e2e/habit-tracker', previousMonth, 6)
    await upsertMonthlyStars(database, 'elevate-e2e/rust-ray-tracer', previousMonth, 2)
    await upsertMonthlyStars(database, 'elevate-e2e/course-planner', previousMonth, 1)
    await upsertMonthlyStars(database, 'elevate-e2e/ml-study-buddy', previousMonth, 1)
    // Current month gains are ignored: the feature always uses the previous month.
    await upsertMonthlyStars(database, 'elevate-e2e/ml-study-buddy', currentMonth, 99)

    const payload = await fetchProjectOfTheMonth(request)
    expect(payload.month).toBe(previousMonth)
    expect(payload.starsReceived).toBe(6)
    expect(payload.project?.title).toBe('Habit Tracker')
    expect(payload.project?.githubStats.stars).toBe(7)

    const anon = await app.open()
    await expect(anon.page.getByTestId('project-of-the-month-title')).toHaveText('Habit Tracker')
    await expect(anon.page.getByTestId('project-of-the-month-stars')).toContainText(
      `6 stars in ${monthLabel(previousMonth)}`,
    )
    await anon.page.getByRole('button', { name: 'View Habit Tracker project' }).click()
    const modal = anon.page.getByTestId('project-detail-modal')
    await expect(modal).toBeVisible()
    await expect(
      modal.getByText(seedProjectByTitle('Habit Tracker').description, { exact: true }),
    ).toBeVisible()
    await closeProjectDetail(modal)
  })

  test('trending orders projects by GitHub stars gained in the current month', async ({
    app,
    request,
    fakeGithub,
  }) => {
    // The first public feed read observes the seeded star totals as this month's baseline.
    const baseline = await request.get(`${config.backendUrl}/api/projects?size=50`)
    expect(baseline.status()).toBe(200)

    const carol = await app.open('carol')

    await fakeGithub.setRepo('elevate-e2e', 'habit-tracker', { stars: 13 }) // +6
    await fakeGithub.setRepo('elevate-e2e', 'rust-ray-tracer', { stars: 27 }) // +2
    await fakeGithub.setRepo('elevate-e2e', 'course-planner', { stars: 13 }) // +1
    await fakeGithub.setRepo('elevate-e2e', 'ml-study-buddy', { stars: 41 }) // +1
    for (const project of SEED_PROJECTS) {
      await refreshProject(carol, project.id)
    }

    // Current-month gains never qualify for the previous month's featured project.
    expect(await fetchProjectOfTheMonth(request)).toMatchObject({
      month: monthOffset(-1),
      project: null,
      starsReceived: 0,
    })

    const trendingResponse = await request.get(
      `${config.backendUrl}/api/projects?sort=trending&size=50`,
    )
    expect(trendingResponse.status()).toBe(200)
    const trending = (await trendingResponse.json()) as {
      items: Array<{ title: string; starsThisMonth: number }>
      total: number
    }
    expect(trending.items.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        'Habit Tracker',
        'Rust Ray Tracer',
        'Campus Course Planner',
        'ML Study Buddy',
      ]),
    )
    expect(trending.items[0]).toMatchObject({ title: 'Habit Tracker', starsThisMonth: 6 })
    const byTitle = Object.fromEntries(trending.items.map((item) => [item.title, item.starsThisMonth]))
    expect(byTitle).toMatchObject({
      'Habit Tracker': 6,
      'Rust Ray Tracer': 2,
      'Campus Course Planner': 1,
      'ML Study Buddy': 1,
    })

    await carol.page.getByRole('tab', { name: 'Trending', exact: true }).click()
    await expect(carol.page.getByText('+6 this month')).toBeVisible()
    await expect(carol.page.getByText('+2 this month')).toBeVisible()

    await openExploreTab(carol.page)
    await expect(carol.page.getByTestId('project-of-the-month-empty')).toBeVisible()
  })
})
