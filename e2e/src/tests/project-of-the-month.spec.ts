import { config } from '../config'
import { test, expect } from '../fixtures/test'
import { SEED_PROJECTS, seedProjectByTitle } from '../data/seed'
import type { BrowserSession } from '../support/session'
import { closeProjectDetail, openExploreTab } from '../support/session'

function currentMonth(): string {
  const now = new Date()
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`
}

async function refreshProject(session: BrowserSession, projectId: string): Promise<void> {
  const response = await session.context.request.post(
    `${config.backendUrl}/api/projects/${projectId}/github/refresh`,
  )
  expect(response.status()).toBe(200)
}

async function fetchProjectOfTheMonth(request: {
  get: (url: string) => Promise<{ json: () => Promise<unknown> }>
}): Promise<{ month: string; starsReceived: number; project: { title: string; githubStats: { stars: number } } | null }> {
  const response = await request.get(`${config.backendUrl}/api/projects/project-of-the-month`)
  return (await response.json()) as {
    month: string
    starsReceived: number
    project: { title: string; githubStats: { stars: number } } | null
  }
}

test.describe('project of the month', () => {
  test('visitors see the project with the most stars gained this month, not the highest total', async ({
    app,
    request,
    fakeGithub,
    database,
  }) => {
    const month = currentMonth()

    // The first project feed read observes the seeded star totals as the month's baseline.
    const baseline = await request.get(`${config.backendUrl}/api/projects?size=50`)
    expect(baseline.status()).toBe(200)
    expect(await fetchProjectOfTheMonth(request)).toMatchObject({
      month,
      project: null,
      starsReceived: 0,
    })

    const anonBefore = await app.open()
    await expect(anonBefore.page.getByTestId('project-of-the-month')).toHaveCount(0)

    // Each project gains stars this month. Habit Tracker gains the most (+6)
    // even though its total (13) is lower than ML Study Buddy (41) and Rust (27).
    await fakeGithub.setRepo('elevate-e2e', 'habit-tracker', { stars: 13 })
    await fakeGithub.setRepo('elevate-e2e', 'rust-ray-tracer', { stars: 27 })
    await fakeGithub.setRepo('elevate-e2e', 'course-planner', { stars: 13 })
    await fakeGithub.setRepo('elevate-e2e', 'ml-study-buddy', { stars: 41 })

    const carol = await app.open('carol')
    for (const project of SEED_PROJECTS) {
      await refreshProject(carol, project.id)
    }

    const payload = await fetchProjectOfTheMonth(request)
    expect(payload.month).toBe(month)
    expect(payload.starsReceived).toBe(6)
    expect(payload.project?.title).toBe('Habit Tracker')
    expect(payload.project?.githubStats.stars).toBe(13)

    const rows = await database.query<{
      repository_full_name: string
      stars_received: number
    }>(
      `SELECT repository_full_name, stars_received
         FROM github_repository_monthly_stars
        WHERE month = $1
        ORDER BY stars_received DESC, repository_full_name ASC`,
      [month],
    )
    expect(rows.map((row) => [row.repository_full_name, row.stars_received])).toEqual([
      ['elevate-e2e/habit-tracker', 6],
      ['elevate-e2e/rust-ray-tracer', 2],
      ['elevate-e2e/course-planner', 1],
      ['elevate-e2e/ml-study-buddy', 1],
    ])

    // Signed-in members and anonymous visitors both see the featured project.
    await carol.page.reload({ waitUntil: 'domcontentloaded' })
    await expect(carol.page.getByRole('button', { name: 'Sign out' })).toBeVisible()
    await openExploreTab(carol.page)
    await expect(carol.page.getByTestId('project-of-the-month-title')).toHaveText('Habit Tracker')
    await expect(carol.page.getByTestId('project-of-the-month-stars')).toHaveText(
      '6 stars this month',
    )

    const anon = await app.open()
    await expect(anon.page.getByTestId('project-of-the-month-title')).toHaveText('Habit Tracker')
    await expect(anon.page.getByTestId('project-of-the-month-stars')).toHaveText(
      '6 stars this month',
    )
    await anon.page.getByRole('button', { name: 'View Habit Tracker project' }).click()
    const modal = anon.page.getByTestId('project-detail-modal')
    await expect(modal).toBeVisible()
    await expect(
      modal.getByText(seedProjectByTitle('Habit Tracker').description, { exact: true }),
    ).toBeVisible()
    await closeProjectDetail(modal)
  })

  test('the monthly leader updates as more stars arrive and decreases do not add stars', async ({
    app,
    request,
    fakeGithub,
  }) => {
    const baseline = await request.get(`${config.backendUrl}/api/projects?size=50`)
    expect(baseline.status()).toBe(200)

    const habitProject = seedProjectByTitle('Habit Tracker')
    const courseProject = seedProjectByTitle('Campus Course Planner')
    const carol = await app.open('carol')

    await fakeGithub.setRepo('elevate-e2e', 'habit-tracker', { stars: 10 }) // +3
    await fakeGithub.setRepo('elevate-e2e', 'course-planner', { stars: 18 }) // +6
    await refreshProject(carol, habitProject.id)
    await refreshProject(carol, courseProject.id)

    let payload = await fetchProjectOfTheMonth(request)
    expect(payload.project?.title).toBe('Campus Course Planner')
    expect(payload.starsReceived).toBe(6)

    // Habit Tracker gains 6 more this month (3 + 6 = 9) and overtakes Campus.
    await fakeGithub.setRepo('elevate-e2e', 'habit-tracker', { stars: 16 })
    await refreshProject(carol, habitProject.id)
    payload = await fetchProjectOfTheMonth(request)
    expect(payload.project?.title).toBe('Habit Tracker')
    expect(payload.starsReceived).toBe(9)

    // Losing a star reduces that month's net gain (6 -> 5) and does not overtake the leader.
    await fakeGithub.setRepo('elevate-e2e', 'course-planner', { stars: 17 })
    await refreshProject(carol, courseProject.id)
    payload = await fetchProjectOfTheMonth(request)
    expect(payload.project?.title).toBe('Habit Tracker')
    expect(payload.starsReceived).toBe(9)

    const anon = await app.open()
    await expect(anon.page.getByTestId('project-of-the-month-title')).toHaveText('Habit Tracker')
    await expect(anon.page.getByTestId('project-of-the-month-stars')).toHaveText(
      '9 stars this month',
    )
  })
})
