import { expect, type Locator, type Page } from '@playwright/test'

export type ActivityStats = { visits: number; githubClicks: number }
export type GitHubStats = { stars: number; forks: number; watchers: number }

function parseActivitySummary(text: string | null): ActivityStats | null {
  const match = /(\d+)\s+visits?\s*·\s*(\d+)\s+GitHub clicks?/.exec(text ?? '')
  if (!match) return null
  return { visits: Number(match[1]), githubClicks: Number(match[2]) }
}

function parseGitHubStatsSummary(text: string | null): GitHubStats | null {
  const match = /(\d+)\s+stars?\s*·\s*(\d+)\s+forks?\s*·\s*(\d+)\s+watchers?/.exec(text ?? '')
  if (!match) return null
  return { stars: Number(match[1]), forks: Number(match[2]), watchers: Number(match[3]) }
}

export async function readCardActivity(page: Page, projectId: string): Promise<ActivityStats | null> {
  const locator = page.getByTestId(`project-${projectId}-activity`)
  if ((await locator.count()) === 0) return null
  return parseActivitySummary(await locator.first().textContent())
}

export async function readCardGitHubStats(page: Page, projectId: string): Promise<GitHubStats | null> {
  const locator = page.getByTestId(`project-${projectId}-github-stats`)
  if ((await locator.count()) === 0) return null
  return parseGitHubStatsSummary(await locator.first().textContent())
}

export async function expectCardActivity(
  page: Page,
  projectId: string,
  expected: ActivityStats,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(() => readCardActivity(page, projectId), { timeout, intervals: [200, 400, 800] })
    .toEqual(expected)
}

export async function expectCardGitHubStats(
  page: Page,
  projectId: string,
  expected: GitHubStats,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(() => readCardGitHubStats(page, projectId), { timeout, intervals: [200, 400, 800] })
    .toEqual(expected)
}

export async function readDetailGitHubStats(modal: Locator): Promise<GitHubStats | null> {
  const locator = modal.getByTestId('detail-github-summary')
  if ((await locator.count()) === 0) return null
  return parseGitHubStatsSummary(await locator.first().textContent())
}

export async function expectDetailGitHubStats(
  modal: Locator,
  expected: GitHubStats,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(() => readDetailGitHubStats(modal), { timeout, intervals: [200, 400, 800] })
    .toEqual(expected)
}

export async function readDetailActivity(modal: Locator): Promise<ActivityStats | null> {
  const locator = modal.getByTestId('detail-activity-summary')
  if ((await locator.count()) === 0) return null
  return parseActivitySummary(await locator.first().textContent())
}

export async function expectDetailActivity(
  modal: Locator,
  expected: ActivityStats,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(() => readDetailActivity(modal), { timeout, intervals: [200, 400, 800] })
    .toEqual(expected)
}
