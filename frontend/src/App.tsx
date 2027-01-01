import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react'
import {
  Alert,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import {
  GITHUB_LOGIN_URL,
  createProject,
  deleteProject,
  deleteProjectImage,
  getFollowedCategories,
  getMe,
  getProfile,
  logout,
  setFollowedCategories,
  updateProject,
  uploadProjectImage,
} from './api'
import AnalyticsPanel from './components/AnalyticsPanel'
import Button from './components/Button'
import CategoryPickerModal from './components/CategoryPickerModal'
import DetailPanel from './components/DetailPanel'
import Dialog from './components/Dialog'
import ExploreFeed from './components/ExploreFeed'
import MyProjectsPage from './components/MyProjectsPage'
import ProjectDetailModal from './components/ProjectDetailModal'
import ProjectForm from './components/ProjectForm'
import { ThemeProvider, fontMono, useTheme, type ThemeMode } from './theme'
import { webAttr } from './web'
import type { Project, ProjectImageChanges, ProjectPayload, Tag, UserProfile } from './types'

type SessionState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'signed-in'; login: string }

type MainPage = 'discover' | 'projects' | 'insights'

type FormState = { mode: 'create' } | { mode: 'edit'; project: Project }

const PAGE_LABELS: Record<MainPage, string> = {
  discover: 'Discover',
  projects: 'My projects',
  insights: 'Insights',
}

const CATEGORY_STORAGE_KEY = 'elevate-followed-categories'

const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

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

function readLocalCategories(): Tag[] {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(CATEGORY_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const tags: Tag[] = []
    for (const item of parsed) {
      if (item && typeof item === 'object') {
        const candidate = item as { name?: unknown; label?: unknown; facet?: unknown }
        if (typeof candidate.name === 'string' && candidate.name.length > 0) {
          tags.push({
            name: candidate.name,
            label: typeof candidate.label === 'string' ? candidate.label : candidate.name,
            facet: typeof candidate.facet === 'string' ? candidate.facet : 'general',
            description: null,
            source: 'local',
          })
        }
      }
    }
    return tags
  } catch {
    return []
  }
}

function saveLocalCategories(tags: Tag[]) {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      CATEGORY_STORAGE_KEY,
      JSON.stringify(tags.map((tag) => ({ name: tag.name, label: tag.label, facet: tag.facet }))),
    )
  } catch {
    // Ignore storage access failures.
  }
}

function SignInGate({ title, copy, onSignIn }: { title: string; copy: string; onSignIn: () => void }) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  return (
    <View style={styles.gate}>
      <Text style={styles.gateTitle}>{title}</Text>
      <Text style={styles.gateCopy}>{copy}</Text>
      <Button label="Sign in with GitHub" onPress={onSignIn} />
    </View>
  )
}

function AppShell() {
  const { colors, isDark, mode, setMode } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { width } = useWindowDimensions()
  const compact = width <= 1100
  const mobile = width <= 850
  const tiny = width <= 600

  const [session, setSession] = useState<SessionState>({ status: 'loading' })
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [page, setPage] = useState<MainPage>('discover')
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)
  const [modalProject, setModalProject] = useState<Project | null>(null)
  const [formState, setFormState] = useState<FormState | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<Tag | null>(null)
  const [followedCategories, setFollowedCategoriesState] = useState<Tag[]>(readLocalCategories)
  const [showCategoryPicker, setShowCategoryPicker] = useState(false)
  const [categorySaving, setCategorySaving] = useState(false)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const categorySaveVersion = useRef(0)
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null)

  const login = session.status === 'signed-in' ? session.login : null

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

  // Followed categories: stored on the account for signed-in members and in
  // local storage for anonymous visitors.
  useEffect(() => {
    let cancelled = false
    const local = readLocalCategories()
    if (!login) {
      setFollowedCategoriesState(local)
      return
    }
    getFollowedCategories()
      .then((server) => {
        if (cancelled) return
        if (server.length > 0) {
          setFollowedCategoriesState(server)
          saveLocalCategories(server)
          return
        }
        if (local.length > 0) {
          setFollowedCategories(local.map((tag) => tag.name))
            .then((saved) => {
              if (!cancelled) {
                setFollowedCategoriesState(saved)
                saveLocalCategories(saved)
              }
            })
            .catch(() => {
              if (!cancelled) setFollowedCategoriesState(local)
            })
          return
        }
        setFollowedCategoriesState([])
      })
      .catch(() => {
        if (!cancelled) setFollowedCategoriesState(local)
      })
    return () => {
      cancelled = true
    }
  }, [login])

  useEffect(() => {
    if (categoryFilter && !followedCategories.some((tag) => tag.name === categoryFilter.name)) {
      setCategoryFilter(null)
    }
  }, [followedCategories, categoryFilter])

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  async function handleSignOut() {
    try {
      await logout()
    } catch {
      // Session may already be gone; reset local state either way.
    }
    setSession({ status: 'signed-out' })
    setProfile(null)
    setFormState(null)
    setPage('discover')
    setSelectedProject(null)
    setModalProject(null)
    setActionError(null)
    setCategoryFilter(null)
    setShowCategoryPicker(false)
  }

  function handleFollowedChange(next: Tag[]) {
    setFollowedCategoriesState(next)
    saveLocalCategories(next)
    if (!login) return
    const version = ++categorySaveVersion.current
    setCategorySaving(true)
    setCategoryError(null)
    setFollowedCategories(next.map((tag) => tag.name))
      .then((saved) => {
        if (categorySaveVersion.current !== version) return
        setFollowedCategoriesState(saved)
        saveLocalCategories(saved)
      })
      .catch((err) => {
        if (categorySaveVersion.current !== version) return
        setCategoryError(
          err instanceof Error ? err.message : 'Unable to save your followed categories.',
        )
      })
      .finally(() => {
        if (categorySaveVersion.current === version) setCategorySaving(false)
      })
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
    setFormState(null)
    setPage('projects')
    setSelectedProject(project)
    if (login) await refreshProfile(login)
  }

  async function handleUpdate(
    id: string,
    payload: ProjectPayload,
    imageChanges: ProjectImageChanges,
  ) {
    setActionError(null)
    await updateProject(id, payload)
    await applyImageChanges(id, imageChanges)
    setFormState(null)
    if (login) await refreshProfile(login)
  }

  async function handleDelete(id: string) {
    if (!(await confirmDelete())) return
    setDeletingId(id)
    setActionError(null)
    try {
      await deleteProject(id)
      if (selectedProject?.id === id) setSelectedProject(null)
      if (modalProject?.id === id) setModalProject(null)
      if (login) await refreshProfile(login)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete project.')
    } finally {
      setDeletingId(null)
    }
  }

  function openProject(project: Project) {
    setSelectedProject(project)
    setModalProject(project)
  }

  function handlePostProject() {
    if (session.status !== 'signed-in') {
      openSignIn()
      return
    }
    setFormState({ mode: 'create' })
  }

  function handlePageChange(next: MainPage) {
    setPage(next)
    if (next === 'projects' && login) void refreshProfile(login)
  }

  const projects = profile?.projects ?? []
  const canCreate = profile ? profile.premium || projects.length < 1 : false
  const signedIn = session.status === 'signed-in'

  const sidebarWidth = mobile ? 140 : compact ? 155 : 190
  const detailsWidth = compact ? 210 : 255

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.app}>
          <View {...webAttr('topbar')} style={[styles.topbar, tiny && styles.topbarTiny]}>
            <Text style={[styles.wordmark, !mobile && { width: compact ? 125 : 162 }]}>Elevate</Text>
            {!mobile && (
              <Text style={styles.crumb} numberOfLines={1}>
                Workspace / <Text style={styles.crumbActive}>{PAGE_LABELS[page]}</Text>
              </Text>
            )}

            <View style={[styles.search, tiny && styles.searchTiny]}>
              {!tiny && <Text style={styles.searchIcon}>⌕</Text>}
              <TextInput
                ref={searchInputRef}
                accessibilityLabel="Search projects"
                value={query}
                onChangeText={setQuery}
                placeholder="Search projects"
                placeholderTextColor={colors.placeholder}
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.searchInput}
              />
              {!tiny && <Text style={styles.searchKbd}>⌘K</Text>}
            </View>

            <View style={styles.themeControl} accessibilityRole="radiogroup">
              {THEME_OPTIONS.map((option) => {
                const active = mode === option.value
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setMode(option.value)}
                    style={[styles.themeButton, active && styles.themeButtonActive]}
                  >
                    <Text style={[styles.themeLabel, active && styles.themeLabelActive]}>
                      {option.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            {session.status === 'loading' && <Text style={styles.muted}>Loading…</Text>}

            {session.status === 'signed-out' && (
              <Button
                label="Sign in with GitHub"
                onPress={openSignIn}
                style={styles.topbarButton}
              />
            )}

            {session.status === 'signed-in' && (
              <View style={styles.account}>
                {!tiny && (
                  <View style={styles.userChip}>
                    <Text style={styles.userLogin} numberOfLines={1}>
                      @{session.login}
                    </Text>
                    {profile?.avatarUrl ? (
                      <Image
                        source={{ uri: profile.avatarUrl }}
                        style={styles.avatar}
                        accessibilityLabel="GitHub avatar"
                      />
                    ) : (
                      <View style={styles.avatarPlaceholder}>
                        <Text style={styles.avatarInitial}>
                          {(profile?.displayName ?? session.login).trim().charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>
                )}
                <Button
                  label="Sign out"
                  variant="secondary"
                  onPress={() => void handleSignOut()}
                  style={styles.signOutButton}
                />
              </View>
            )}
          </View>

          <View style={styles.shell}>
            {!tiny && (
              <View {...webAttr('sidebar')} style={[styles.sidebar, { width: sidebarWidth }]}>
                <ScrollView
                  style={styles.sidebarScroll}
                  contentContainerStyle={[
                    styles.sidebarContent,
                    width <= 850 && styles.sidebarContentNarrow,
                  ]}
                >
                  <Text style={styles.sidebarLabel}>WORKSPACE</Text>
                  {(
                    [
                      { value: 'discover', label: 'Discover' },
                      { value: 'projects', label: 'My projects' },
                      { value: 'insights', label: 'Insights' },
                    ] as { value: MainPage; label: string }[]
                  ).map((item) => {
                    const active = page === item.value
                    return (
                      <Pressable
                        key={item.value}
                        {...webAttr('nav-item')}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => handlePageChange(item.value)}
                        style={[styles.navItem, active && styles.navItemActive]}
                      >
                        <Text style={[styles.navLabel, active && styles.navLabelActive]}>
                          {item.label}
                        </Text>
                      </Pressable>
                    )
                  })}

                  <Text style={[styles.sidebarLabel, styles.categoryLabel]}>CATEGORIES</Text>
                  <Pressable
                    {...webAttr('filter-item')}
                    accessibilityRole="button"
                    accessibilityState={{ selected: categoryFilter === null }}
                    onPress={() => setCategoryFilter(null)}
                    style={[styles.filterItem, categoryFilter === null && styles.filterItemActive]}
                  >
                    <Text
                      style={[
                        styles.filterLabel,
                        categoryFilter === null && styles.filterLabelActive,
                      ]}
                      numberOfLines={1}
                    >
                      All projects
                    </Text>
                  </Pressable>
                  {followedCategories.map((tag) => {
                    const active = categoryFilter?.name === tag.name
                    return (
                      <Pressable
                        key={tag.name}
                        {...webAttr('filter-item')}
                        accessibilityRole="button"
                        accessibilityLabel={tag.label}
                        accessibilityState={{ selected: active }}
                        onPress={() => setCategoryFilter(tag)}
                        style={[styles.filterItem, active && styles.filterItemActive]}
                      >
                        <Text
                          style={[styles.filterLabel, active && styles.filterLabelActive]}
                          numberOfLines={1}
                        >
                          {tag.label}
                        </Text>
                      </Pressable>
                    )
                  })}
                  <Pressable
                    {...webAttr('filter-item')}
                    accessibilityRole="button"
                    accessibilityLabel="Add categories"
                    onPress={() => setShowCategoryPicker(true)}
                    style={styles.addCategories}
                  >
                    <Text style={styles.addCategoriesText} numberOfLines={1}>
                      + Add categories
                    </Text>
                  </Pressable>
                </ScrollView>
              </View>
            )}

            <View style={styles.mainColumn}>
              <ScrollView
                style={styles.mainScroll}
                contentContainerStyle={[
                  styles.mainContent,
                  tiny ? styles.mainContentTiny : compact ? styles.mainContentCompact : null,
                ]}
                keyboardShouldPersistTaps="handled"
              >
                {page === 'discover' && (
                  <ExploreFeed
                    query={query}
                    category={categoryFilter}
                    showPostButton={signedIn && canCreate}
                    onPostProject={handlePostProject}
                    onOpenCategories={() => setShowCategoryPicker(true)}
                    selectedProjectId={selectedProject?.id ?? null}
                    onSelectProject={setSelectedProject}
                    onOpenProject={openProject}
                  />
                )}

                {page === 'projects' && (
                  <MyProjectsPage
                    signedIn={signedIn}
                    profile={profile}
                    profileError={profileError}
                    actionError={actionError}
                    query={query}
                    canCreate={canCreate}
                    deletingId={deletingId}
                    showPostButton={signedIn && canCreate}
                    onPostProject={handlePostProject}
                    onOpenProject={openProject}
                    onEditProject={(project) => setFormState({ mode: 'edit', project })}
                    onDeleteProject={(id) => void handleDelete(id)}
                    onSignIn={openSignIn}
                  />
                )}

                {page === 'insights' && (
                  <View>
                    <View style={styles.pageHeadingRow}>
                      <Text style={styles.pageHeading} accessibilityRole="header">
                        Insights<Text style={styles.pageHeadingDot}>.</Text>
                      </Text>
                    </View>
                    {signedIn ? (
                      <AnalyticsPanel />
                    ) : (
                      <SignInGate
                        title="Sign in to see your insights"
                        copy="Visits, GitHub clicks and GitHub stars for your own projects appear here."
                        onSignIn={openSignIn}
                      />
                    )}
                  </View>
                )}
              </ScrollView>
            </View>

            {!mobile && (
              <View {...webAttr('details')} style={[styles.details, { width: detailsWidth }]}>
                <ScrollView
                  style={styles.detailsScroll}
                  contentContainerStyle={[
                    styles.detailsContent,
                    compact && styles.detailsContentCompact,
                  ]}
                >
                  <DetailPanel
                    project={selectedProject}
                    signedIn={signedIn}
                    onOpenProject={openProject}
                    onSignIn={openSignIn}
                  />
                </ScrollView>
              </View>
            )}
          </View>
        </View>
      </SafeAreaView>

      <ProjectDetailModal
        project={modalProject}
        onClose={() => setModalProject(null)}
        signedIn={signedIn}
      />

      <Dialog
        visible={formState !== null}
        onClose={() => setFormState(null)}
        maxWidth={560}
        backdropLabel="Close project form"
      >
        {formState && (
          <ScrollView
            style={styles.formScroll}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.formScrollContent}
          >
            <ProjectForm
              key={formState.mode === 'edit' ? formState.project.id : 'create'}
              initial={formState.mode === 'edit' ? formState.project : undefined}
              submitLabel={formState.mode === 'edit' ? 'Save changes' : 'Post project'}
              onSubmit={async (payload, imageChanges) => {
                if (formState.mode === 'edit') {
                  await handleUpdate(formState.project.id, payload, imageChanges)
                } else {
                  await handleCreate(payload, imageChanges)
                }
              }}
              onCancel={() => setFormState(null)}
            />
          </ScrollView>
        )}
      </Dialog>

      <CategoryPickerModal
        visible={showCategoryPicker}
        onClose={() => setShowCategoryPicker(false)}
        followed={followedCategories}
        onChange={handleFollowedChange}
        saving={categorySaving}
        error={categoryError}
      />
    </SafeAreaProvider>
  )
}

function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    app: {
      flex: 1,
      backgroundColor: colors.bg,
    },
    topbar: {
      height: 59,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 22,
      paddingHorizontal: 25,
      backgroundColor: colors.rail,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      zIndex: 5,
    },
    topbarTiny: {
      height: 'auto',
      minHeight: 55,
      flexWrap: 'wrap',
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 8,
    },
    wordmark: {
      fontSize: 19,
      letterSpacing: -0.8,
      fontWeight: '600',
      color: colors.fg,
      flexShrink: 0,
    },
    crumb: {
      fontFamily: fontMono,
      fontSize: 12,
      color: colors.muted,
    },
    crumbActive: {
      color: colors.fg,
      fontWeight: '500',
    },
    search: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      marginLeft: 'auto',
      maxWidth: 285,
      minWidth: 0,
      flex: 1,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.line,
      paddingVertical: 6,
      paddingHorizontal: 9,
      borderRadius: 6,
    },
    searchTiny: {
      flexBasis: '100%',
      maxWidth: '100%',
      marginLeft: 0,
    },
    searchIcon: {
      fontSize: 16,
      color: colors.muted,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      borderWidth: 0,
      backgroundColor: 'transparent',
      color: colors.fg,
      fontSize: 13,
      padding: 0,
    },
    searchKbd: {
      fontFamily: fontMono,
      fontSize: 11,
      color: colors.muted,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 3,
      paddingVertical: 2,
      paddingHorizontal: 4,
    },
    themeControl: {
      flexDirection: 'row',
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 7,
      backgroundColor: colors.bg,
      padding: 2,
      gap: 2,
      marginLeft: 0,
    },
    themeButton: {
      borderWidth: 1,
      borderColor: 'transparent',
      borderRadius: 4,
      paddingVertical: 4,
      paddingHorizontal: 8,
    },
    themeButtonActive: {
      backgroundColor: colors.subtle,
      borderColor: colors.line,
    },
    themeLabel: {
      fontSize: 12.5,
      color: colors.muted,
    },
    themeLabelActive: {
      color: colors.fg,
      fontWeight: '500',
    },
    account: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flexShrink: 1,
    },
    userChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      flexShrink: 1,
    },
    userLogin: {
      fontSize: 12,
      color: colors.muted,
      maxWidth: 130,
    },
    avatar: {
      width: 29,
      height: 29,
      borderRadius: 15,
      backgroundColor: colors.subtle,
    },
    avatarPlaceholder: {
      width: 29,
      height: 29,
      borderRadius: 15,
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarInitial: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.fg,
    },
    topbarButton: {
      alignSelf: 'center',
    },
    signOutButton: {
      alignSelf: 'center',
      paddingVertical: 5,
      paddingHorizontal: 9,
    },
    muted: {
      color: colors.muted,
      fontSize: 12,
    },
    gate: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      backgroundColor: colors.surface,
      padding: 24,
      gap: 10,
      alignItems: 'flex-start',
      maxWidth: 480,
    },
    gateTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: colors.fg,
    },
    gateCopy: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.muted,
    },
    shell: {
      flex: 1,
      flexDirection: 'row',
      minHeight: 0,
    },
    sidebar: {
      backgroundColor: colors.rail,
      borderRightWidth: 1,
      borderRightColor: colors.line,
    },
    sidebarScroll: {
      flex: 1,
    },
    sidebarContent: {
      paddingVertical: 23,
      paddingHorizontal: 12,
      paddingBottom: 30,
    },
    sidebarContentNarrow: {
      paddingVertical: 20,
      paddingHorizontal: 8,
    },
    sidebarLabel: {
      fontFamily: fontMono,
      fontSize: 10,
      lineHeight: 16,
      letterSpacing: 1,
      color: colors.muted,
      paddingHorizontal: 10,
      paddingBottom: 8,
    },
    categoryLabel: {
      marginTop: 23,
    },
    navItem: {
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'left',
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: 'transparent',
      borderRadius: 6,
      backgroundColor: 'transparent',
      minHeight: 36,
      marginBottom: 2,
    },
    navItemActive: {
      borderColor: colors.line,
      backgroundColor: colors.subtle,
    },
    navLabel: {
      fontSize: 13.5,
      color: colors.muted,
      alignSelf: 'flex-start',
    },
    navLabelActive: {
      color: colors.fg,
      fontWeight: '500',
    },
    filterItem: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: 'transparent',
      borderRadius: 6,
      backgroundColor: 'transparent',
      minHeight: 36,
      marginBottom: 2,
    },
    filterItemActive: {
      borderColor: colors.line,
      backgroundColor: colors.subtle,
    },
    filterLabel: {
      fontSize: 13.5,
      color: colors.muted,
      alignSelf: 'flex-start',
    },
    filterLabelActive: {
      color: colors.fg,
      fontWeight: '500',
    },
    addCategories: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginTop: 4,
    },
    addCategoriesText: {
      fontSize: 12,
      color: colors.muted,
    },
    mainColumn: {
      flex: 1,
      minWidth: 0,
      backgroundColor: colors.bg,
    },
    mainScroll: {
      flex: 1,
    },
    mainContent: {
      paddingTop: 29,
      paddingHorizontal: 28,
      paddingBottom: 36,
    },
    mainContentCompact: {
      paddingTop: 23,
      paddingHorizontal: 18,
      paddingBottom: 32,
    },
    mainContentTiny: {
      paddingTop: 17,
      paddingHorizontal: 12,
      paddingBottom: 28,
    },
    pageHeadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 12,
      marginBottom: 19,
    },
    pageHeading: {
      fontSize: 33,
      lineHeight: 36,
      fontWeight: '600',
      letterSpacing: -1.5,
      color: colors.fg,
    },
    pageHeadingDot: {
      color: colors.muted,
    },
    details: {
      backgroundColor: colors.rail,
      borderLeftWidth: 1,
      borderLeftColor: colors.line,
    },
    detailsScroll: {
      flex: 1,
    },
    detailsContent: {
      paddingVertical: 20,
      paddingHorizontal: 17,
    },
    detailsContentCompact: {
      paddingVertical: 18,
      paddingHorizontal: 12,
    },
    formScroll: {
      flexShrink: 1,
    },
    formScrollContent: {
      flexGrow: 0,
    },
  })
}

export default App
