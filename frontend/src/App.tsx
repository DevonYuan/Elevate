import { useCallback, useEffect, useState } from 'react'
import { createProject, deleteProject, getMe, getProfile, logout, updateProject } from './api'
import ProjectCard from './components/ProjectCard'
import ProjectForm from './components/ProjectForm'
import type { ProjectPayload, UserProfile } from './types'
import './App.css'

type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; login: string }

function App() {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getMe()
      .then((user) => {
        if (!cancelled) setSession({ status: 'signed-in', login: user.githubLogin })
      })
      .catch(() => {
        if (!cancelled) setSession({ status: 'signed-out' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  const login = session.status === 'signed-in' ? session.login : null

  const refreshProfile = useCallback(async (githubLogin: string) => {
    try {
      const data = await getProfile(githubLogin)
      setProfile(data)
      setProfileError(null)
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Unable to load your profile.')
    }
  }, [])

  useEffect(() => {
    if (!login) return
    let cancelled = false
    getProfile(login)
      .then((data) => {
        if (!cancelled) {
          setProfile(data)
          setProfileError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfileError(err instanceof Error ? err.message : 'Unable to load your profile.')
        }
      })
    return () => {
      cancelled = true
    }
  }, [login])

  async function handleSignOut() {
    try {
      await logout()
    } catch {
      // Session may already be gone; reset local state either way.
    }
    setSession({ status: 'signed-out' })
    setProfile(null)
    setShowForm(false)
    setEditingId(null)
    setActionError(null)
  }

  async function handleCreate(payload: ProjectPayload) {
    await createProject(payload)
    setShowForm(false)
    if (login) await refreshProfile(login)
  }

  async function handleUpdate(id: string, payload: ProjectPayload) {
    await updateProject(id, payload)
    setEditingId(null)
    if (login) await refreshProfile(login)
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Delete this project? This cannot be undone.')) return
    setDeletingId(id)
    setActionError(null)
    try {
      await deleteProject(id)
      if (login) await refreshProfile(login)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete project.')
    } finally {
      setDeletingId(null)
    }
  }

  if (session.status === 'loading') {
    return (
      <main className="landing">
        <p className="muted">Loading…</p>
      </main>
    )
  }

  if (session.status === 'signed-out') {
    return (
      <main className="landing">
        <div className="brand">✳ Elevate</div>
        <h1>
          A community of students,
          <br />
          <em>supporting one another.</em>
        </h1>
        <p className="landing-copy">
          Share what you build, discover what others are creating, and help student projects reach more
          people.
        </p>
        <a className="button" href="/oauth2/authorization/github-app">
          Sign in with GitHub
        </a>
      </main>
    )
  }

  const projects = profile?.projects ?? []
  const canCreate = profile ? profile.premium || projects.length < 1 : false

  return (
    <div className="page">
      <header className="topbar">
        <span className="brand small">✳ Elevate</span>
        <div className="topbar-right">
          {profile && (
            <div className="user-chip">
              {profile.avatarUrl && (
                <img className="avatar" src={profile.avatarUrl} alt="" width={36} height={36} />
              )}
              <div className="user-chip-text">
                <span className="user-name">{profile.displayName ?? profile.githubLogin}</span>
                <a href={profile.profileUrl} target="_blank" rel="noreferrer" className="muted">
                  @{profile.githubLogin}
                </a>
              </div>
            </div>
          )}
          <button type="button" className="button secondary" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </header>

      <main className="dashboard">
        <div className="dashboard-head">
          <div>
            <h2>Your projects</h2>
            <p className="muted">Share something you built and let the community find it.</p>
          </div>
          {profile && canCreate && !showForm && (
            <button
              type="button"
              className="button"
              onClick={() => {
                setShowForm(true)
                setEditingId(null)
              }}
            >
              Share a project
            </button>
          )}
        </div>

        {profileError && <p className="form-error">{profileError}</p>}
        {actionError && <p className="form-error">{actionError}</p>}
        {!profile && !profileError && <p className="muted">Loading your profile…</p>}

        {profile && (
          <>
            {projects.length === 0 && !showForm && (
              <div className="empty-state">
                <p>You haven&apos;t shared any projects yet.</p>
                <p className="muted">Add your GitHub repo or Instagram post so others can discover it.</p>
              </div>
            )}

            {projects.map((project) =>
              editingId === project.id ? (
                <ProjectForm
                  key={project.id}
                  initial={project}
                  submitLabel="Save changes"
                  onSubmit={(payload) => handleUpdate(project.id, payload)}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <ProjectCard
                  key={project.id}
                  project={project}
                  deleting={deletingId === project.id}
                  onEdit={() => {
                    setEditingId(project.id)
                    setShowForm(false)
                  }}
                  onDelete={() => handleDelete(project.id)}
                />
              ),
            )}

            {showForm && (
              <ProjectForm
                submitLabel="Share project"
                onSubmit={handleCreate}
                onCancel={() => setShowForm(false)}
              />
            )}

            {!canCreate && !showForm && (
              <p className="limit-note">
                Free accounts can share 1 project. Premium accounts will be able to share more soon.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default App
