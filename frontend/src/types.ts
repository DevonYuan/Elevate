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

export type Project = {
  id: string
  title: string
  description: string
  githubUrl: string | null
  instagramUrl: string | null
  tags: Tag[]
  owner: ProjectOwner
  createdAt: string
  updatedAt: string
}

export type UserProfile = User & {
  projects: Project[]
}

export type ProjectPayload = {
  title: string
  description: string
  githubUrl: string | null
  instagramUrl: string | null
  tags: string[]
}
