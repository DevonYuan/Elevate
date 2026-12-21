import { useEffect, useState } from 'react'
import './App.css'

type User = {
  id: string
  githubId: number
  githubLogin: string
  displayName: string | null
  profileUrl: string
  avatarUrl: string | null
  createdAt: string
}

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; user: User }

function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/me', { credentials: 'include' })
      .then(async (res) => {
        if (cancelled) return
        if (res.ok) {
          const user: User = await res.json()
          setAuth({ status: 'signed-in', user })
        } else {
          setAuth({ status: 'signed-out' })
        }
      })
      .catch(() => {
        if (!cancelled) setAuth({ status: 'signed-out' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSignOut() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    setAuth({ status: 'signed-out' })
  }

  return (
    <main className="app">
      <h1>Elevate</h1>
      <p className="tagline">Share your projects. Grow your traction together.</p>

      {auth.status === 'loading' && <p className="muted">Checking session…</p>}

      {auth.status === 'signed-out' && (
        <a className="button" href="/oauth2/authorization/github-app">
          Sign in with GitHub
        </a>
      )}

      {auth.status === 'signed-in' && (
        <section className="profile">
          {auth.user.avatarUrl && (
            <img
              className="avatar"
              src={auth.user.avatarUrl}
              alt={`${auth.user.githubLogin}'s avatar`}
            />
          )}
          <div>
            <p className="name">{auth.user.displayName ?? auth.user.githubLogin}</p>
            <a
              className="muted"
              href={auth.user.profileUrl}
              target="_blank"
              rel="noreferrer"
            >
              @{auth.user.githubLogin}
            </a>
          </div>
          <button type="button" className="button secondary" onClick={handleSignOut}>
            Sign out
          </button>
        </section>
      )}
    </main>
  )
}

export default App
