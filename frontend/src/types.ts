export type User = {
  id: string
  githubId: number
  githubLogin: string
  displayName: string | null
  profileUrl: string
  avatarUrl: string | null
  premium: boolean
  createdAt: string
}

export type ProjectOwner = {
  id: string
  githubLogin: string
  displayName: string | null
  avatarUrl: string | null
  profileUrl: string
}

export type Tag = {
  name: string
  label: string
  facet: string
  description: string | null
  source: string
}

export type ProjectImage = {
  id: string
  url: string
  contentType: string
  fileSize: number
}

export type ProjectActivity = {
  visits: number
  githubClicks: number
}

export type GitHubRepositoryStats = {
  repository: string
  stars: number
  forks: number
  watchers: number
  fetchedAt: string
}

export type GitHubStarStatus = {
  starred: boolean | null
}

export type GitHubWatchStatus = {
  watching: boolean | null
}

export type GitHubSupportStatus = {
  starred: boolean | null
  watching: boolean | null
}

export type Project = {
  id: string
  title: string
  description: string
  githubUrl: string
  tags: Tag[]
  images: ProjectImage[]
  activity: ProjectActivity
  githubStats: GitHubRepositoryStats | null
  /** GitHub stars gained in the current UTC month (trending metric). */
  starsThisMonth: number
  owner: ProjectOwner
  createdAt: string
  updatedAt: string
}

export type WeeklyProjectDay = {
  date: string
  label: string
  count: number
}

export type WeeklyProjectStats = {
  weekStart: string
  newProjects: number
  days: WeeklyProjectDay[]
}

export type UserProfile = User & {
  projects: Project[]
}

export type ProjectOfTheMonth = {
  month: string
  project: Project | null
  /** GitHub stars gained by the winning project in the current month. */
  starsReceived: number
}

export type DailyActivity = {
  date: string
  visits: number
  githubClicks: number
}

export type ProjectAnalytics = {
  id: string
  title: string
  githubUrl: string
  visits: number
  githubClicks: number
  stars: number | null
  forks: number | null
  watchers: number | null
}

export type MemberAnalytics = {
  userId: string
  totalVisits: number
  totalGithubClicks: number
  totalStars: number
  totalForks: number
  totalWatchers: number
  days: number
  daily: DailyActivity[]
  projects: ProjectAnalytics[]
}

export type ProjectFeed = {
  items: Project[]
  page: number
  size: number
  total: number
  hasMore: boolean
}

export type ProjectPayload = {
  title: string
  description: string
  githubUrl: string
  tags: string[]
}

export type PendingProjectImage = {
  uri: string
  fileName: string | null
  mimeType: string | null
  fileSize: number | null
  file?: File
}

export type ProjectImageChanges = {
  uploads: PendingProjectImage[]
  removals: string[]
}
