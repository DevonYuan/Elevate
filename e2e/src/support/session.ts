import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { config, isLoopbackHost } from '../config'
import { SEED_USERS, type SeedUserKey } from '../data/seed'
import { attachDiagnostics, type SessionDiagnostics } from './diagnostics'

export const E2E_USER_COOKIE = 'elevate_e2e_user'

export type BrowserSession = {
  context: BrowserContext
  page: Page
  login: SeedUserKey | null
  diagnostics: SessionDiagnostics
}

const NON_LOCAL_URL = /^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/i

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Opens an isolated browser context (own cookies/session) against the exported
 * frontend. External network traffic is intercepted so tests can never leave
 * localhost or touch real GitHub.
 */
export async function openSession(
  browser: Browser,
  options: { login?: SeedUserKey } = {},
): Promise<BrowserSession> {
  const context = await browser.newContext({
    baseURL: config.frontendUrl,
    viewport: { width: 1440, height: 1000 },
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'light',
  })

  const blockedExternalRequests: string[] = []
  await context.route(NON_LOCAL_URL, async (route) => {
    const request = route.request()
    const url = request.url()
    const host = new URL(url).hostname
    if (isLoopbackHost(host)) {
      await route.continue()
      return
    }
    blockedExternalRequests.push(url)
    if (request.resourceType() === 'document') {
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html><body><h1>External navigation blocked by the E2E framework</h1></body></html>',
      })
    } else {
      await route.fulfill({ status: 204, body: '' })
    }
  })

  const page = await context.newPage()
  const diagnostics = attachDiagnostics(context, page, options.login ?? null, blockedExternalRequests)

  context.on('page', (popup) => {
    if (popup !== page) {
      void popup.close().catch(() => {})
    }
  })

  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(
    page.getByRole('button', { name: 'Sign in with GitHub' }).or(page.getByRole('button', { name: 'Sign out' })),
  ).toBeVisible({ timeout: 30_000 })

  if (options.login) {
    await signIn(page, options.login)
  }

  return { context, page, login: options.login ?? null, diagnostics }
}

export async function signIn(page: Page, login: SeedUserKey): Promise<void> {
  const user = SEED_USERS[login]
  await page.context().addCookies([
    { name: E2E_USER_COOKIE, value: user.githubLogin, url: config.fakeGithubUrl },
  ])
  await page.getByRole('button', { name: 'Sign in with GitHub' }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(`@${user.githubLogin}`, { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  })
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in with GitHub' })).toBeVisible()
}

export async function openExploreTab(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Discover', exact: true }).click()
  await expect(page.getByRole('tab', { name: 'Explore', exact: true })).toBeVisible()
  await expect(page.getByLabel('Search projects')).toBeVisible()
}

export async function openYourProjectsTab(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'My projects', exact: true }).click()
  await expect(
    page.getByText('Share something you built and let the community find it.'),
  ).toBeVisible()
}

export async function openAnalyticsTab(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Insights', exact: true }).click()
  await expect(page.getByText('Your analytics', { exact: true })).toBeVisible()
  await expect(page.getByTestId('analytics-total-visits')).toBeVisible({ timeout: 15_000 })
}

export async function searchFeed(page: Page, query: string): Promise<void> {
  await page.getByLabel('Search projects').fill(query)
}

export async function clearFeedFilters(page: Page): Promise<void> {
  await page.getByLabel('Search projects').fill('')
  const allProjects = page.getByRole('button', { name: 'All projects', exact: true })
  if ((await allProjects.count()) > 0) await allProjects.click()
}

/**
 * Opens the searchable category picker, follows a category and filters the feed by it.
 * Requires a signed-in session: followed categories are stored on the member's account.
 */
export async function filterFeedByTag(page: Page, tagLabel: string): Promise<void> {
  await page.getByRole('button', { name: 'Add categories', exact: true }).click()
  const input = page.getByLabel('Search categories')
  await expect(input).toBeVisible()
  await input.fill(tagLabel)
  const option = page
    .getByRole('button', { name: new RegExp(`^${escapeRegExp(tagLabel)},`, 'i') })
    .first()
  await expect(option).toBeVisible()
  await option.click()
  await page.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(input).toBeHidden()
  await page.getByRole('button', { name: tagLabel, exact: true }).click()
}

/**
 * Anonymous visitors cannot follow categories: the picker only offers a GitHub sign-in.
 */
export async function expectCategoriesRequireSignIn(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Add categories', exact: true }).click()
  await expect(page.getByText('Follow categories', { exact: true })).toBeVisible()
  await expect(
    page.getByText(
      'Sign in to follow categories. Your followed categories are saved to your account and appear in the sidebar on every device.',
    ),
  ).toBeVisible()
  await expect(page.getByLabel('Search categories')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'Sign in with GitHub', exact: true }).last(),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close categories', exact: true }).click()
}

export function feedCountText(total: number): RegExp {
  return new RegExp(`^${total} project${total === 1 ? '' : 's'}$`)
}

export async function expectFeedCount(page: Page, total: number): Promise<void> {
  await expect(page.getByText(feedCountText(total))).toBeVisible()
}

export async function openProjectDetail(
  page: Page,
  title: string,
  options: { signedIn?: boolean } = {},
): Promise<Locator> {
  const supportStatusResponse = options.signedIn
    ? page.waitForResponse(
        (response) =>
          response.url().endsWith('/github/support-status') && response.request().method() === 'GET',
        { timeout: 15_000 },
      )
    : null

  // In the stacked gallery layouts only the front card receives clicks, so use
  // the gallery controls to bring the requested project to the front first.
  const nextButton = page.getByRole('button', { name: 'Next project', exact: true })
  if ((await nextButton.count()) > 0 && (await nextButton.isVisible())) {
    const panelTitle = page.getByTestId('detail-panel-title')
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const currentTitle =
        (await panelTitle.count()) > 0 ? (await panelTitle.first().textContent())?.trim() ?? '' : ''
      if (currentTitle === title) break
      if (await nextButton.isDisabled()) break
      await nextButton.click()
    }
  }

  await page.getByRole('button', { name: `View details for ${title}` }).first().click()
  const modal = page.getByTestId('project-detail-modal')
  await expect(modal).toBeVisible()
  if (supportStatusResponse) {
    await supportStatusResponse
  }
  return modal
}

export async function closeProjectDetail(modal: Locator): Promise<void> {
  await modal.getByRole('button', { name: 'Close project details' }).click()
  await expect(modal).toBeHidden()
}

export async function readNumber(locator: Locator): Promise<number> {
  const text = (await locator.textContent())?.trim() ?? ''
  const value = Number(text)
  if (!Number.isFinite(value)) {
    throw new Error(`Expected a number, got "${text}"`)
  }
  return value
}

export type ProjectFormValues = {
  title: string
  description: string
  githubUrl: string
  tagLabels: string[]
}

export async function openCreateProjectForm(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Post project', exact: true }).click()
  await expect(page.getByLabel('Project title')).toBeVisible()
}

export async function fillProjectForm(page: Page, values: ProjectFormValues): Promise<void> {
  await page.getByLabel('Project title').fill(values.title)
  await page.getByLabel('Project description').fill(values.description)
  await page.getByLabel('GitHub repository URL').fill(values.githubUrl)
  for (const tagLabel of values.tagLabels) {
    const tagInput = page.getByLabel(/^Search predefined tags/)
    await tagInput.fill(tagLabel)
    const option = page
      .getByRole('button', { name: new RegExp(`^${escapeRegExp(tagLabel)},`, 'i') })
      .first()
    await expect(option).toBeVisible()
    await option.click()
    await expect(page.getByLabel(/^Search predefined tags/)).toHaveValue('')
  }
}

export async function submitProjectForm(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).click()
}
