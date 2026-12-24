import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Animated,
  Image,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import {
  GITHUB_LOGIN_URL,
  createProject,
  deleteProject,
  deleteProjectImage,
  getMe,
  getProfile,
  logout,
  updateProject,
  uploadProjectImage,
} from './api'
import BrandMark from './components/BrandMark'
import Button from './components/Button'
import AnalyticsPanel from './components/AnalyticsPanel'
import ExploreFeed from './components/ExploreFeed'
import LandingHero from './components/LandingHero'
import ProjectCard from './components/ProjectCard'
import ProjectDetailModal from './components/ProjectDetailModal'
import ProjectForm from './components/ProjectForm'
import FadeContent from './components/reactbits/FadeContent'
import { colors, fonts, layout } from './theme'
import type { Project, ProjectImageChanges, ProjectPayload, UserProfile } from './types'
import type { ScrollViewInstance } from 'react-native'

const FONTS_LINK =
  'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&display=swap'

type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; login: string }

type MainView = 'projects' | 'explore' | 'analytics'

function openSignIn() {
  if (Platform.OS === 'web') {
    window.location.assign(GITHUB_LOGIN_URL)
  } else {
    void Linking.openURL(GITHUB_LOGIN_URL).catch(() => {
      // Ignore failures launching the browser.
    })
  }
}

function confirmDelete(): Promise<boolean> {
  const message = 'Delete this project? This cannot be undone.'
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(message))
  }
  return new Promise((resolve) => {
    Alert.alert('Delete project', message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
    ])
  })
}

function App() {
  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [view, setView] = useState<MainView>('projects')
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const closeProjectModal = useCallback(() => setSelectedProject(null), [])
  const scrollRef = useRef<ScrollViewInstance>(null)
  const [scrollY] = useState(() => new Animated.Value(0))
  const [exploreY, setExploreY] = useState(0)

  // Load the editorial typefaces used by the mockups on web and align the
  // page background with the painting frame.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return
    if (!document.getElementById('elevate-fonts')) {
      const link = document.createElement('link')
      link.id = 'elevate-fonts'
      link.rel = 'stylesheet'
      link.href = FONTS_LINK
      document.head.appendChild(link)
    }
    document.documentElement.style.backgroundColor = colors.sand
    document.body.style.backgroundColor = colors.sand
  }, [])

  function handleExplore() {
    scrollRef.current?.scrollTo({ y: Math.max(0, exploreY - 12), animated: true })
  }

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
    setView('projects')
    setSelectedProject(null)
    setActionError(null)
  }

  async function applyImageChanges(projectId: string, changes: ProjectImageChanges) {
    if (changes.removals.length === 0 && changes.uploads.length === 0) return
    try {
      for (const imageId of changes.removals) {
        await deleteProjectImage(projectId, imageId)
      }
      for (const image of changes.uploads) {
        await uploadProjectImage(projectId, image)
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Some image changes failed.')
    }
  }

  async function handleCreate(payload: ProjectPayload, imageChanges: ProjectImageChanges) {
    setActionError(null)
    const project = await createProject(payload)
    await applyImageChanges(project.id, imageChanges)
    setShowForm(false)
    if (login) await refreshProfile(login)
  }

  async function handleUpdate(id: string, payload: ProjectPayload, imageChanges: ProjectImageChanges) {
    setActionError(null)
    await updateProject(id, payload)
    await applyImageChanges(id, imageChanges)
    setEditingId(null)
    if (login) await refreshProfile(login)
  }

  async function handleDelete(id: string) {
    if (!(await confirmDelete())) return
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

  const projects = profile?.projects ?? []
  const canCreate = profile ? profile.premium || projects.length < 1 : false

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style="dark" />
        <Animated.ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: false },
          )}
          scrollEventThrottle={16}
        >
          {session.status === 'loading' && (
            <View style={styles.loading}>
              <Text style={styles.muted}>Loading…</Text>
            </View>
          )}

          {session.status === 'signed-out' && (
            <>
              <LandingHero onSignIn={openSignIn} onExplore={handleExplore} scrollY={scrollY} />
              <View
                style={styles.exploreSection}
                onLayout={(event) => setExploreY(event.nativeEvent.layout.y)}
              >
                <ExploreFeed onSelectProject={setSelectedProject} />
              </View>
            </>
          )}

          {session.status === 'signed-in' && (
            <View style={styles.page}>
              <View style={styles.topbar}>
                <View style={styles.topbarInner}>
                  <View style={styles.topbarLeft}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Elevate home"
                      onPress={() => {
                        setView('projects')
                        if (login) void refreshProfile(login)
                      }}
                      hitSlop={8}
                    >
                      <BrandMark size={26} />
                    </Pressable>
                    <View style={styles.nav}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: view === 'projects' }}
                        onPress={() => {
                          setView('projects')
                          if (login) void refreshProfile(login)
                        }}
                        style={[styles.navItem, view === 'projects' && styles.navItemActive]}
                      >
                        <Text style={[styles.navLabel, view === 'projects' && styles.navLabelActive]}>
                          Your projects
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: view === 'explore' }}
                        onPress={() => setView('explore')}
                        style={[styles.navItem, view === 'explore' && styles.navItemActive]}
                      >
                        <Text style={[styles.navLabel, view === 'explore' && styles.navLabelActive]}>
                          Explore
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: view === 'analytics' }}
                        onPress={() => setView('analytics')}
                        style={[styles.navItem, view === 'analytics' && styles.navItemActive]}
                      >
                        <Text style={[styles.navLabel, view === 'analytics' && styles.navLabelActive]}>
                          Analytics
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                  <View style={styles.topbarRight}>
                    {profile && (
                      <View style={styles.userChip}>
                        {profile.avatarUrl && (
                          <Image
                            source={{ uri: profile.avatarUrl }}
                            style={styles.avatar}
                            accessibilityLabel="GitHub avatar"
                          />
                        )}
                        <View style={styles.userChipText}>
                          <Text style={styles.userName} numberOfLines={1}>
                            {profile.displayName ?? profile.githubLogin}
                          </Text>
                          <Pressable
                            accessibilityRole="link"
                            onPress={() => {
                              void Linking.openURL(profile.profileUrl).catch(() => {})
                            }}
                            hitSlop={8}
                          >
                            <Text style={styles.muted}>@{profile.githubLogin}</Text>
                          </Pressable>
                        </View>
                      </View>
                    )}
                    <Button
                      label="Sign out"
                      variant="secondary"
                      onPress={() => void handleSignOut()}
                      style={styles.topbarButton}
                    />
                  </View>
                </View>
              </View>

              {view === 'projects' ? (
                <View style={styles.container}>
                  <View style={styles.dashboard}>
                    <View style={styles.dashboardHead}>
                    <View style={styles.dashboardHeadText}>
                      <Text style={styles.dashboardTitle}>Your projects</Text>
                      <Text style={styles.subtitle}>
                        Share something you built and let the community find it.
                      </Text>
                    </View>
                    {profile && canCreate && !showForm && (
                      <Button
                        label="Share a project"
                        onPress={() => {
                          setShowForm(true)
                          setEditingId(null)
                        }}
                      />
                    )}
                  </View>

                  {profileError && <Text style={styles.formError}>{profileError}</Text>}
                  {actionError && <Text style={styles.formError}>{actionError}</Text>}
                  {!profile && !profileError && <Text style={styles.muted}>Loading your profile…</Text>}

                  {profile && (
                    <>
                      {projects.length === 0 && !showForm && (
                        <View style={styles.emptyState}>
                          <Text style={styles.emptyText}>You haven&apos;t shared any projects yet.</Text>
                          <Text style={styles.muted}>
                            Add your GitHub repo so others can discover it.
                          </Text>
                        </View>
                      )}

                      {projects.map((project, index) =>
                        editingId === project.id ? (
                          <ProjectForm
                            key={project.id}
                            initial={project}
                            submitLabel="Save changes"
                            onSubmit={(payload, imageChanges) =>
                              handleUpdate(project.id, payload, imageChanges)
                            }
                            onCancel={() => setEditingId(null)}
                          />
                        ) : (
                          <FadeContent key={project.id} delay={Math.min(index * 60, 240)}>
                            <ProjectCard
                              project={project}
                              onPress={() => setSelectedProject(project)}
                              deleting={deletingId === project.id}
                              onEdit={() => {
                                setEditingId(project.id)
                                setShowForm(false)
                              }}
                              onDelete={() => void handleDelete(project.id)}
                            />
                          </FadeContent>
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
                        <Text style={styles.limitNote}>
                          Free accounts can share 1 project. Premium accounts will be able to share
                          more soon.
                        </Text>
                      )}
                    </>
                  )}
                  </View>
                </View>
                ) : view === 'explore' ? (
                  <View style={styles.exploreView}>
                    <ExploreFeed onSelectProject={setSelectedProject} />
                  </View>
                ) : (
                  <View style={styles.container}>
                    <View style={styles.analyticsView}>
                      <AnalyticsPanel />
                    </View>
                  </View>
                )}
              </View>
            )}
        </Animated.ScrollView>
      </SafeAreaView>
      <ProjectDetailModal
        project={selectedProject}
        onClose={closeProjectModal}
        signedIn={session.status === 'signed-in'}
      />
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  container: {
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.gutter,
  },
  exploreSection: {
    width: '100%',
  },
  loading: {
    paddingVertical: 80,
    alignItems: 'center',
  },
  page: {
    paddingBottom: 32,
  },
  topbar: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.paper,
  },
  topbarInner: {
    width: '100%',
    maxWidth: layout.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: layout.gutter,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  topbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 20,
  },
  nav: {
    flexDirection: 'row',
    gap: 4,
  },
  navItem: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  navItemActive: {
    backgroundColor: colors.subtleBackground,
  },
  navLabel: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    color: colors.muted,
  },
  navLabelActive: {
    color: colors.ink,
    fontWeight: '600',
  },
  topbarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexWrap: 'wrap',
    gap: 12,
    flexShrink: 1,
  },
  topbarButton: {
    alignSelf: 'center',
  },
  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  userChipText: {
    flexShrink: 1,
  },
  userName: {
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13.5,
  },
  dashboard: {
    paddingTop: 36,
    paddingBottom: 72,
    gap: 20,
  },
  dashboardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
  },
  dashboardHeadText: {
    flexShrink: 1,
    flexGrow: 1,
  },
  dashboardTitle: {
    fontFamily: fonts.serif,
    fontSize: 44,
    lineHeight: 48,
    fontWeight: '400',
    letterSpacing: -1.1,
    marginBottom: 4,
    color: colors.ink,
  },
  subtitle: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 22,
  },
  exploreView: {
    width: '100%',
  },
  analyticsView: {
    paddingTop: 36,
    paddingBottom: 72,
  },
  emptyState: {
    paddingVertical: 36,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    textAlign: 'center',
  },
  formError: {
    color: colors.danger,
    fontFamily: fonts.sans,
    fontSize: 14,
  },
  limitNote: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13.5,
  },
})

export default App
