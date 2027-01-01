import { test, expect } from '../fixtures/test'
import { SEED_USERS } from '../data/seed'
import {
  fillProjectForm,
  openCreateProjectForm,
  openYourProjectsTab,
  submitProjectForm,
} from '../support/session'
import { expectCardActivity, expectCardGitHubStats } from '../support/stats'

test.describe('project creation', () => {
  test('free user creates a project through the UI and stats agree across UI, API and database', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const alice = await app.open('alice')
    const api = app.api(alice)
    const repo = { owner: 'elevate-e2e', name: 'alice-portfolio' }
    const repoFullName = `${repo.owner}/${repo.name}`

    await fakeGithub.setRepo(repo.owner, repo.name, { stars: 4, forks: 2, watchers: 1 })

    await openYourProjectsTab(alice.page)
    await expect(alice.page.getByText("You haven't shared any projects yet.")).toBeVisible()
    await openCreateProjectForm(alice.page)
    await fillProjectForm(alice.page, {
      title: 'Portfolio Site',
      description: 'A personal portfolio showcasing my student projects.',
      githubUrl: `https://github.com/${repoFullName}`,
      tagLabels: ['React', 'TypeScript'],
    })
    await submitProjectForm(alice.page, 'Post project')

    await expect(
      alice.page.getByRole('button', { name: 'View details for Portfolio Site' }).first(),
    ).toBeVisible()
    await expect(alice.page.getByLabel('Project title')).toHaveCount(0)

    // Free accounts only get one project, so the create button is replaced by the limit note.
    await expect(alice.page.getByRole('button', { name: 'Post project', exact: true })).toHaveCount(0)
    await expect(alice.page.getByText(/Free accounts can share 1 project/)).toBeVisible()

    const projectRow = await database.getProjectByTitle('Portfolio Site')
    expect(projectRow).not.toBeNull()
    expect(projectRow?.user_id).toBe(SEED_USERS.alice.id)
    expect(projectRow?.description).toBe('A personal portfolio showcasing my student projects.')
    expect(projectRow?.github_url).toBe('https://github.com/elevate-e2e/alice-portfolio')
    expect(await database.getProjectTagNames(projectRow!.id)).toEqual(['react', 'typescript'])
    expect(await database.countProjectsForUser(SEED_USERS.alice.id)).toBe(1)

    const apiProject = await api.getProject(projectRow!.id)
    expect(apiProject.title).toBe('Portfolio Site')
    expect(apiProject.owner.githubLogin).toBe('alice-e2e')
    expect(apiProject.tags.map((tag) => tag.name).sort()).toEqual(['react', 'typescript'])
    expect(apiProject.githubStats).toMatchObject({ stars: 4, forks: 2, watchers: 1 })
    expect(apiProject.activity).toEqual({ visits: 0, githubClicks: 0 })

    const feed = await api.searchProjects({ q: 'Portfolio Site' })
    expect(feed.total).toBe(1)
    expect(feed.items.map((item) => item.id)).toEqual([projectRow!.id])

    const profile = await api.getProfile('alice-e2e')
    expect(profile.projects.map((project) => project.id)).toEqual([projectRow!.id])

    const cacheRow = await database.getGitHubCache(repoFullName)
    expect(cacheRow).not.toBeNull()
    expect(cacheRow?.stars).toBe(4)
    expect(cacheRow?.forks).toBe(2)
    expect(cacheRow?.watchers).toBe(1)

    // Frontend card statistics match backend and database values.
    await expectCardActivity(alice.page, projectRow!.id, { visits: 0, githubClicks: 0 })
    await expectCardGitHubStats(alice.page, projectRow!.id, { stars: 4, forks: 2, watchers: 1 })

    // The backend validated the repository through the fake GitHub API only.
    const calls = await fakeGithub.getCalls({ repo: repoFullName })
    expect(calls.some((call) => call.path === `/repos/${repoFullName}`)).toBe(true)
    const repoState = await fakeGithub.getRepo(repo.owner, repo.name)
    expect(repoState.repo.stars).toBe(4)
    expect(await fakeGithub.getEvents()).toHaveLength(0)
  })

  test('rejects repositories that the mocked GitHub API reports as missing', async ({
    app,
    fakeGithub,
    database,
  }) => {
    const alice = await app.open('alice')
    const missingRepo = 'elevate-e2e/missing-repo'
    await fakeGithub.setRepo('elevate-e2e', 'missing-repo', { available: false })

    await openCreateProjectForm(alice.page)
    await fillProjectForm(alice.page, {
      title: 'Ghost Project',
      description: 'Points at a repository that does not exist.',
      githubUrl: `https://github.com/${missingRepo}`,
      tagLabels: ['React'],
    })
    await submitProjectForm(alice.page, 'Post project')

    await expect(
      alice.page.getByText(/GitHub repository not found or not public: elevate-e2e\/missing-repo/),
    ).toBeVisible()
    // The form stays open and nothing was persisted.
    await expect(alice.page.getByLabel('Project title')).toBeVisible()
    expect(await database.getProjectsByOwnerLogin('alice-e2e')).toHaveLength(0)
    const calls = await fakeGithub.getCalls({ repo: missingRepo })
    expect(calls.some((call) => call.path === `/repos/${missingRepo}`)).toBe(true)

    // Correcting the repository URL succeeds without re-entering the other fields.
    await alice.page.getByLabel('GitHub repository URL').fill('https://github.com/elevate-e2e/alice-valid')
    await submitProjectForm(alice.page, 'Post project')

    await expect(alice.page.getByRole('button', { name: 'View details for Ghost Project' }).first()).toBeVisible()
    const row = await database.getProjectByTitle('Ghost Project')
    expect(row).not.toBeNull()
    expect(row?.github_url).toBe('https://github.com/elevate-e2e/alice-valid')
    expect(await database.getProjectTagNames(row!.id)).toEqual(['react'])
    expect(await database.getGitHubCache('elevate-e2e/alice-valid')).not.toBeNull()
    expect(await database.countProjectsForUser(SEED_USERS.alice.id)).toBe(1)
  })
})
