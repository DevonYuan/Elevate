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
  fetchedAt: string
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
  owner: ProjectOwner
  createdAt: string
  updatedAt: string
}

export type UserProfile = User & {
  projects: Project[]
  supportGiven: number
  supportReceived: number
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
