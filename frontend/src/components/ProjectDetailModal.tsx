import { useEffect, useMemo, useState } from 'react'
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { activityLabels, githubStatsLabels } from '../activity'
import {
  ApiError,
  getProject,
  getProjectSupportStatus,
  recordProjectActivity,
  refreshProjectGitHubStats,
  setProjectStarred,
  setProjectWatching,
} from '../api'
import Button from './Button'
import Dialog from './Dialog'
import { fontMono, useTheme } from '../theme'
import type { Project } from '../types'

type Props = {
  project: Project | null
  onClose: () => void
  signedIn?: boolean
}

function openLink(url: string) {
  void Linking.openURL(url).catch(() => {
    // Ignore failures opening external links.
  })
}

type DetailRefresh = {
  projectId: string
  project: Project
}

type DetailRefreshError = {
  projectId: string
  message: string
}

type SupportStatusState = {
  projectId: string
  starred: boolean | null
  watching: boolean | null
}

type SupportAction = 'star' | 'watch'

type SupportActionError = {
  projectId: string
  message: string
}

function supportErrorMessage(err: ApiError, action: SupportAction): string {
  switch (err.status) {
    case 401:
      return 'GitHub authorization is unavailable. Please sign in again.'
    case 403:
      return action === 'star'
        ? 'GitHub did not allow the star update. Sign out and back in to re-authorize Elevate with the requested GitHub permissions.'
        : 'GitHub did not allow the watch update. Sign out and back in to re-authorize Elevate with the requested GitHub permissions.'
    case 404:
      return 'This GitHub repository could not be found or your GitHub authorization does not have access to it.'
    case 429:
      return 'Too many GitHub updates. Please try again in a minute.'
    default:
      return err.message
  }
}

function ProjectDetailModal({ project, onClose, signedIn = false }: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const projectId = project?.id ?? null
  const [refreshed, setRefreshed] = useState<DetailRefresh | null>(null)
  const [refreshingStats, setRefreshingStats] = useState(false)
  const [statsError, setStatsError] = useState<DetailRefreshError | null>(null)
  const [supportStatus, setSupportStatus] = useState<SupportStatusState | null>(null)
  const [supportPending, setSupportPending] = useState<SupportAction | null>(null)
  const [supportError, setSupportError] = useState<SupportActionError | null>(null)

  useEffect(() => {
    if (projectId) void recordProjectActivity(projectId, 'VISIT')
  }, [projectId])

  // Show the feed data immediately, then refresh it so the modal also picks up
  // newer cached GitHub statistics.
  useEffect(() => {
    if (!project) return
    let cancelled = false
    getProject(project.id)
      .then((fresh) => {
        if (!cancelled) setRefreshed({ projectId: project.id, project: fresh })
      })
      .catch(() => {
        // Keep showing the project passed from the feed if the refresh fails.
      })
    return () => {
      cancelled = true
    }
  }, [project])

  useEffect(() => {
    if (!project || Platform.OS !== 'web' || typeof window === 'undefined') return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [project, onClose])

  // Signed-in viewers see whether they have starred/watched the repository on GitHub.
  useEffect(() => {
    if (!signedIn || !project) return
    let cancelled = false
    getProjectSupportStatus(project.id)
      .then((result) => {
        if (!cancelled) {
          setSupportStatus({
            projectId: project.id,
            starred: result.starred,
            watching: result.watching,
          })
        }
      })
      .catch(() => {
        // Support status is optional; hide it if the lookup fails.
      })
    return () => {
      cancelled = true
    }
  }, [signedIn, project])

  const active = project && refreshed?.projectId === project.id ? refreshed.project : project
  const ownerName = active ? (active.owner.displayName ?? active.owner.githubLogin) : ''
  const ownerInitial = ownerName.trim().charAt(0).toUpperCase() || '?'
  const activity = active ? activityLabels(active.activity) : null
  const githubStats = active ? githubStatsLabels(active.githubStats) : null
  const visibleStatsError = active && statsError?.projectId === active.id ? statsError.message : null
  const visibleSupportError =
    active && supportError?.projectId === active.id ? supportError.message : null
  const viewerStarred = active && supportStatus?.projectId === active.id ? supportStatus.starred : null
  const viewerWatching =
    active && supportStatus?.projectId === active.id ? supportStatus.watching : null

  function applySupportError(
    projectIdValue: string,
    err: unknown,
    action: SupportAction,
    fallback: string,
  ) {
    setSupportError({
      projectId: projectIdValue,
      message:
        err instanceof ApiError
          ? supportErrorMessage(err, action)
          : err instanceof Error
            ? err.message
            : fallback,
    })
  }

  async function handleToggleStar() {
    if (!active || supportPending) return
    const previousStarred = viewerStarred
    const nextStarred = previousStarred !== true
    setSupportPending('star')
    setSupportError(null)
    try {
      const result = await setProjectStarred(active.id, nextStarred)
      if (result.starred === null) {
        throw new Error('GitHub did not confirm the star update. Please try again.')
      }
      setSupportStatus({
        projectId: active.id,
        starred: result.starred,
        watching: viewerWatching,
      })
      if (previousStarred !== null && result.starred !== previousStarred && active.githubStats) {
        const delta = result.starred ? 1 : -1
        setRefreshed({
          projectId: active.id,
          project: {
            ...active,
            githubStats: {
              ...active.githubStats,
              stars: Math.max(0, active.githubStats.stars + delta),
            },
          },
        })
      }
    } catch (err) {
      applySupportError(active.id, err, 'star', 'Unable to update your star.')
    } finally {
      setSupportPending(null)
    }
  }

  async function handleToggleWatch() {
    if (!active || supportPending) return
    const previousWatching = viewerWatching
    const nextWatching = previousWatching !== true
    setSupportPending('watch')
    setSupportError(null)
    try {
      const result = await setProjectWatching(active.id, nextWatching)
      if (result.watching === null) {
        throw new Error('GitHub did not confirm the watch update. Please try again.')
      }
      setSupportStatus({
        projectId: active.id,
        starred: viewerStarred,
        watching: result.watching,
      })
      if (previousWatching !== null && result.watching !== previousWatching && active.githubStats) {
        const delta = result.watching ? 1 : -1
        setRefreshed({
          projectId: active.id,
          project: {
            ...active,
            githubStats: {
              ...active.githubStats,
              watchers: Math.max(0, active.githubStats.watchers + delta),
            },
          },
        })
      }
    } catch (err) {
      applySupportError(active.id, err, 'watch', 'Unable to update your watch.')
    } finally {
      setSupportPending(null)
    }
  }

  async function handleRefreshGitHubStats() {
    if (!active || refreshingStats) return
    setRefreshingStats(true)
    setStatsError(null)
    try {
      const updated = await refreshProjectGitHubStats(active.id)
      setRefreshed({ projectId: active.id, project: updated })
    } catch (err) {
      setStatsError({
        projectId: active.id,
        message: err instanceof Error ? err.message : 'Unable to refresh GitHub stats.',
      })
    } finally {
      setRefreshingStats(false)
    }
  }

  return (
    <Dialog
      visible={project != null}
      onClose={onClose}
      maxWidth={720}
      testID="project-detail-modal"
      backdropLabel="Close project details"
    >
      {active && (
        <>
          <View style={styles.panelHeader}>
            <Text style={styles.panelLabel}>Project</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close project details"
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={8}
            >
              <Text style={styles.closeButtonText}>×</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.ownerRow}>
              {active.owner.avatarUrl ? (
                <Image
                  source={{ uri: active.owner.avatarUrl }}
                  style={styles.ownerAvatar}
                  accessibilityLabel={`${ownerName} avatar`}
                />
              ) : (
                <View style={styles.ownerAvatarPlaceholder}>
                  <Text style={styles.ownerAvatarInitial}>{ownerInitial}</Text>
                </View>
              )}
              <View style={styles.ownerText}>
                <Text style={styles.ownerName} numberOfLines={1}>
                  {ownerName}
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => openLink(active.owner.profileUrl)}
                  hitSlop={8}
                >
                  <Text style={styles.ownerLogin}>@{active.owner.githubLogin}</Text>
                </Pressable>
              </View>
            </View>

            <Text style={styles.title}>{active.title}</Text>
            <Text style={styles.description}>{active.description}</Text>

            {active.images.length > 0 && (
              <View style={styles.imageList}>
                {active.images.map((image, index) => (
                  <Image
                    key={image.id}
                    source={{ uri: image.url }}
                    style={styles.image}
                    resizeMode="cover"
                    accessibilityLabel={`Project image ${index + 1}`}
                  />
                ))}
              </View>
            )}

            <View style={styles.tagList}>
              {active.tags.map((tag) => (
                <View
                  key={tag.name}
                  style={styles.tag}
                  accessibilityLabel={`${tag.label}${tag.description ? `: ${tag.description}` : ''}`}
                >
                  <Text style={styles.tagText}>{tag.label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.statsBlock}>
              {activity && (
                <Text testID="detail-activity-summary" style={styles.activityText}>
                  {activity.summary} · Measured on Elevate
                </Text>
              )}
              <View style={styles.externalRow}>
                <Text testID="detail-github-summary" style={styles.activityText}>
                  {githubStats
                    ? `${githubStats.summary} · External (GitHub)`
                    : 'GitHub stats unavailable · External (GitHub)'}
                </Text>
                {signedIn && (
                  <Pressable
                    testID="refresh-github-stats"
                    accessibilityRole="button"
                    accessibilityLabel="Refresh GitHub stats"
                    onPress={() => void handleRefreshGitHubStats()}
                    disabled={refreshingStats}
                    hitSlop={8}
                  >
                    <Text style={styles.refreshLink}>
                      {refreshingStats ? 'Refreshing…' : 'Refresh'}
                    </Text>
                  </Pressable>
                )}
              </View>
              {active.starsThisMonth > 0 && (
                <Text style={styles.activityText}>
                  {active.starsThisMonth} {active.starsThisMonth === 1 ? 'star' : 'stars'} gained
                  this month on GitHub
                </Text>
              )}
              {visibleStatsError && <Text style={styles.statsError}>{visibleStatsError}</Text>}
            </View>

            <View style={styles.linksBlock}>
              <View style={styles.links}>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => {
                    void recordProjectActivity(active.id, 'GITHUB_CLICK')
                    openLink(active.githubUrl)
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.link}>GitHub repository ↗</Text>
                </Pressable>
                {signedIn && (
                  <>
                    <Button
                      testID="star-toggle"
                      label={
                        supportPending === 'star'
                          ? 'Updating star…'
                          : viewerStarred
                            ? '★ Starred — click to unstar'
                            : '★ Star on GitHub'
                      }
                      variant={viewerStarred ? 'secondary' : 'primary'}
                      onPress={() => void handleToggleStar()}
                      disabled={supportPending !== null}
                    />
                    <Button
                      testID="watch-toggle"
                      label={
                        supportPending === 'watch'
                          ? 'Updating watch…'
                          : viewerWatching
                            ? 'Watching — click to unwatch'
                            : 'Watch on GitHub'
                      }
                      variant="secondary"
                      onPress={() => void handleToggleWatch()}
                      disabled={supportPending !== null}
                    />
                  </>
                )}
              </View>
              {visibleSupportError && (
                <Text style={styles.statsError}>{visibleSupportError}</Text>
              )}
            </View>
          </ScrollView>
        </>
      )}
    </Dialog>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    panelHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    panelLabel: {
      color: colors.muted,
      fontFamily: fontMono,
      fontSize: 10,
      letterSpacing: 1,
      textTransform: 'uppercase',
    },
    closeButton: {
      width: 26,
      height: 26,
      borderRadius: 5,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.lineStrong,
    },
    closeButtonText: {
      color: colors.fg,
      fontSize: 16,
      lineHeight: 18,
      fontWeight: '600',
    },
    scroll: {
      flexShrink: 1,
    },
    content: {
      padding: 20,
      gap: 13,
    },
    ownerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    ownerAvatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
    },
    ownerAvatarPlaceholder: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ownerAvatarInitial: {
      color: colors.muted,
      fontSize: 12,
      fontWeight: '600',
    },
    ownerText: {
      flexShrink: 1,
    },
    ownerName: {
      color: colors.fg,
      fontSize: 13,
      fontWeight: '600',
    },
    ownerLogin: {
      color: colors.muted,
      fontSize: 11.5,
    },
    title: {
      color: colors.fg,
      fontSize: 23,
      lineHeight: 28,
      fontWeight: '600',
      letterSpacing: -0.8,
    },
    description: {
      color: colors.muted,
      fontSize: 13.5,
      lineHeight: 21,
    },
    imageList: {
      gap: 10,
    },
    image: {
      width: '100%',
      aspectRatio: 16 / 9,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.subtle,
    },
    tagList: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 5,
    },
    tag: {
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 4,
      paddingVertical: 3,
      paddingHorizontal: 7,
    },
    tagText: {
      fontFamily: fontMono,
      fontSize: 10.5,
      color: colors.muted,
    },
    statsBlock: {
      gap: 4,
    },
    activityText: {
      color: colors.muted,
      fontSize: 12,
    },
    externalRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    refreshLink: {
      color: colors.fg,
      fontSize: 12,
      fontWeight: '600',
      borderBottomWidth: 1,
      borderBottomColor: colors.lineStrong,
    },
    statsError: {
      color: colors.danger,
      fontSize: 12,
      fontWeight: '600',
    },
    linksBlock: {
      gap: 8,
      paddingTop: 2,
    },
    links: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 12,
    },
    link: {
      color: colors.fg,
      fontSize: 13,
      borderBottomWidth: 1,
      borderBottomColor: colors.lineStrong,
      paddingBottom: 1,
    },
  })
}

export default ProjectDetailModal
