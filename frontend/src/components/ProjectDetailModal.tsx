import { useEffect, useState } from 'react'
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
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
import { colors, fonts } from '../theme'
import type { Project } from '../types'

const BACKDROP_IMAGE = require('../../assets/hero-mountains.jpg')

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
  const { width } = useWindowDimensions()
  const wide = width >= 900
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

  // Show the feed/dashboard data immediately, then refresh it so the modal also
  // picks up newer cached GitHub statistics.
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

  function applySupportError(projectIdValue: string, err: unknown, action: SupportAction, fallback: string) {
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
    <Modal
      visible={project != null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Image
          source={BACKDROP_IMAGE}
          style={styles.backdropImage}
          resizeMode="cover"
          accessibilityLabel=""
        />
        <View style={styles.backdropTint} />
        <Pressable
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close project details"
        />
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} pointerEvents="box-none">
          {active && (
            <View style={styles.panel} accessibilityViewIsModal>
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
                contentContainerStyle={[
                  styles.content,
                  wide ? styles.contentWide : styles.contentStacked,
                ]}
                keyboardShouldPersistTaps="handled"
              >
                <View style={[styles.infoColumn, wide ? styles.infoColumnWide : null]}>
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

                  <Text
                    style={[
                      styles.title,
                      { fontSize: wide ? 64 : 40, lineHeight: wide ? 64 : 44 },
                    ]}
                  >
                    {active.title}
                  </Text>
                  <Text style={styles.description}>{active.description}</Text>

                  {active.tags.length > 0 && (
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
                  )}

                  <View style={styles.statsBlock}>
                    <View style={styles.statGroup}>
                      <Text style={styles.statGroupLabel}>Measured on Elevate</Text>
                      <View
                        style={styles.statRow}
                        accessibilityLabel={`${activity?.summary ?? ''} · Measured on Elevate`}
                      >
                        <View style={[styles.statCell, styles.statCellFirst]}>
                          <Text style={styles.statValue}>{active.activity.visits}</Text>
                          <Text style={styles.statCaption}>
                            {active.activity.visits === 1 ? 'visit' : 'visits'}
                          </Text>
                        </View>
                        <View style={styles.statCell}>
                          <Text style={styles.statValue}>{active.activity.githubClicks}</Text>
                          <Text style={styles.statCaption}>GitHub clicks</Text>
                        </View>
                      </View>
                    </View>

                    <View style={styles.statGroup}>
                      <View style={styles.statGroupHead}>
                        <Text style={styles.statGroupLabel}>External (GitHub)</Text>
                        {signedIn && (
                          <Pressable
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
                      {active.githubStats ? (
                        <View
                          style={styles.statRow}
                          accessibilityLabel={`${githubStats?.summary ?? ''} · External (GitHub)`}
                        >
                          <View style={[styles.statCell, styles.statCellFirst]}>
                            <Text style={styles.statValue}>{active.githubStats.stars}</Text>
                            <Text style={styles.statCaption}>
                              {active.githubStats.stars === 1 ? 'star' : 'stars'}
                            </Text>
                          </View>
                          <View style={styles.statCell}>
                            <Text style={styles.statValue}>{active.githubStats.forks}</Text>
                            <Text style={styles.statCaption}>
                              {active.githubStats.forks === 1 ? 'fork' : 'forks'}
                            </Text>
                          </View>
                          <View style={styles.statCell}>
                            <Text style={styles.statValue}>{active.githubStats.watchers}</Text>
                            <Text style={styles.statCaption}>
                              {active.githubStats.watchers === 1 ? 'watcher' : 'watchers'}
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <Text style={styles.statsMissing}>
                          GitHub stats unavailable · External (GitHub)
                        </Text>
                      )}
                    </View>
                    {visibleStatsError && (
                      <Text style={styles.statsError}>{visibleStatsError}</Text>
                    )}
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
                </View>

                {active.images.length > 0 && (
                  <View style={[styles.mediaColumn, wide ? styles.mediaColumnWide : null]}>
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
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
  },
  backdropImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
    opacity: 0.78,
  },
  backdropTint: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(19, 40, 37, 0.62)',
  },
  backdrop: {
    backgroundColor: 'transparent',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  panel: {
    width: '100%',
    maxWidth: 1180,
    maxHeight: '100%',
    backgroundColor: colors.paper,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(183, 201, 200, 0.85)',
    shadowColor: '#132825',
    shadowOpacity: 0.34,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 10,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.paper,
  },
  panelLabel: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.paper,
  },
  closeButtonText: {
    color: colors.ink,
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '400',
  },
  content: {
    padding: 32,
    gap: 28,
  },
  contentWide: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 40,
    paddingVertical: 34,
    gap: 36,
  },
  contentStacked: {
    flexDirection: 'column',
    paddingHorizontal: 22,
    paddingVertical: 24,
    gap: 24,
  },
  infoColumn: {
    gap: 18,
    minWidth: 0,
  },
  infoColumnWide: {
    flex: 1,
    maxWidth: 500,
  },
  mediaColumn: {
    gap: 12,
    minWidth: 0,
  },
  mediaColumnWide: {
    flex: 1.3,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ownerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  ownerAvatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    color: colors.onAccent,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '600',
  },
  ownerText: {
    flexShrink: 1,
  },
  ownerName: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '600',
  },
  ownerLogin: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.serif,
    fontWeight: '400',
    letterSpacing: -1.4,
  },
  description: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 26,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.subtleBackground,
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  tagText: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 13,
  },
  statsBlock: {
    gap: 16,
  },
  statGroup: {
    gap: 6,
  },
  statGroupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  statGroupLabel: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '600',
  },
  statRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 8,
  },
  statCell: {
    flexGrow: 1,
    flexBasis: 90,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderLeftWidth: 1,
    borderLeftColor: colors.line,
  },
  statCellFirst: {
    borderLeftWidth: 0,
    paddingLeft: 0,
  },
  statValue: {
    color: colors.ink,
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 36,
  },
  statCaption: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 12,
  },
  statsMissing: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13,
  },
  refreshLink: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '600',
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
  linksBlock: {
    gap: 10,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 16,
    paddingTop: 4,
  },
  link: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '500',
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
  statsError: {
    color: colors.danger,
    fontFamily: fonts.sans,
    fontSize: 12.5,
    fontWeight: '600',
  },
})

export default ProjectDetailModal
