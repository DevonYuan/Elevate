import { config } from '../config'

export type SeedUserKey = 'alice' | 'bob' | 'carol' | 'dave'

export type SeedUser = {
  key: SeedUserKey
  id: string
  githubId: number
  githubLogin: string
  displayName: string
  profileUrl: string
  avatarUrl: string
  premium: boolean
}

export type SeedProject = {
  id: string
  owner: SeedUserKey
  title: string
  description: string
  githubUrl: string
  repo: { owner: string; name: string }
  tags: string[]
  stats: { stars: number; forks: number; watchers: number }
}

function buildUser(
  key: SeedUserKey,
  id: string,
  githubId: number,
  githubLogin: string,
  displayName: string,
  premium = false,
): SeedUser {
  return {
    key,
    id,
    githubId,
    githubLogin,
    displayName,
    profileUrl: `https://github.com/${githubLogin}`,
    avatarUrl: `${config.fakeGithubUrl}/avatars/${githubLogin}.svg`,
    premium,
  }
}

export const SEED_USERS: Record<SeedUserKey, SeedUser> = {
  alice: buildUser('alice', '00000000-0000-4000-8000-000000000001', 9000001, 'alice-e2e', 'Alice Nguyen'),
  bob: buildUser('bob', '00000000-0000-4000-8000-000000000002', 9000002, 'bob-e2e', 'Bob Patel'),
  carol: buildUser('carol', '00000000-0000-4000-8000-000000000003', 9000003, 'carol-e2e', 'Carol Diaz'),
  dave: buildUser('dave', '00000000-0000-4000-8000-000000000004', 9000004, 'dave-e2e', 'Dave Kim', true),
}

export const SEED_USER_LIST: SeedUser[] = Object.values(SEED_USERS)

export const SEED_PROJECTS: SeedProject[] = [
  {
    id: '00000000-0000-4000-8000-000000001001',
    owner: 'bob',
    title: 'Campus Course Planner',
    description: 'Plan semesters, track prerequisites and share schedules with classmates.',
    githubUrl: 'https://github.com/elevate-e2e/course-planner',
    repo: { owner: 'elevate-e2e', name: 'course-planner' },
    tags: ['react', 'typescript', 'web-development'],
    stats: { stars: 12, forks: 3, watchers: 5 },
  },
  {
    id: '00000000-0000-4000-8000-000000001002',
    owner: 'carol',
    title: 'ML Study Buddy',
    description: 'Spaced-repetition flashcards and quiz generation for machine learning students.',
    githubUrl: 'https://github.com/elevate-e2e/ml-study-buddy',
    repo: { owner: 'elevate-e2e', name: 'ml-study-buddy' },
    tags: ['python', 'machine-learning'],
    stats: { stars: 40, forks: 8, watchers: 10 },
  },
  {
    id: '00000000-0000-4000-8000-000000001003',
    owner: 'dave',
    title: 'Rust Ray Tracer',
    description: 'A tiny physically based renderer written from scratch in Rust.',
    githubUrl: 'https://github.com/elevate-e2e/rust-ray-tracer',
    repo: { owner: 'elevate-e2e', name: 'rust-ray-tracer' },
    tags: ['rust'],
    stats: { stars: 25, forks: 6, watchers: 4 },
  },
  {
    id: '00000000-0000-4000-8000-000000001004',
    owner: 'dave',
    title: 'Habit Tracker',
    description: 'A minimal daily habit tracker with streaks and weekly summaries.',
    githubUrl: 'https://github.com/elevate-e2e/habit-tracker',
    repo: { owner: 'elevate-e2e', name: 'habit-tracker' },
    tags: ['javascript', 'react'],
    stats: { stars: 7, forks: 1, watchers: 2 },
  },
]

export const SEED_PROJECTS_BY_ID: Record<string, SeedProject> = Object.fromEntries(
  SEED_PROJECTS.map((project) => [project.id, project]),
)

export function seedProjectByTitle(title: string): SeedProject {
  const project = SEED_PROJECTS.find((candidate) => candidate.title === title)
  if (!project) throw new Error(`No seeded project titled "${title}"`)
  return project
}

export function findSeedProjectByRepo(fullName: string): SeedProject | undefined {
  const needle = fullName.toLowerCase()
  return SEED_PROJECTS.find((project) => `${project.repo.owner}/${project.repo.name}`.toLowerCase() === needle)
}

export type FakeGithubSeedConfig = {
  users: Array<{
    githubId: number
    login: string
    name: string
    avatarUrl: string
    profileUrl: string
  }>
  repos: Array<{
    owner: string
    repo: string
    stars: number
    forks: number
    watchers: number
    available: boolean
  }>
}

/**
 * Configuration handed to the fake GitHub server so its OAuth identities and
 * repository stats match the seeded database rows.
 */
export function buildFakeGithubSeedConfig(): FakeGithubSeedConfig {
  return {
    users: SEED_USER_LIST.map((user) => ({
      githubId: user.githubId,
      login: user.githubLogin,
      name: user.displayName,
      avatarUrl: user.avatarUrl,
      profileUrl: user.profileUrl,
    })),
    repos: SEED_PROJECTS.map((project) => ({
      owner: project.repo.owner,
      repo: project.repo.name,
      stars: project.stats.stars,
      forks: project.stats.forks,
      watchers: project.stats.watchers,
      available: true,
    })),
  }
}
