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
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BlurView } from 'expo-blur'
import { activityLabels, githubStatsLabels } from '../activity'
import {
  getProject,
  getProjectStarStatus,
  recordProjectActivity,
  refreshProjectGitHubStats,
} from '../api'
import { colors } from '../theme'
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

type StarStatusState = {
  projectId: string
  starred: boolean | null
}

function ProjectDetailModal({ project, onClose, signedIn = false }: Props) {
  const projectId = project?.id ?? null
  const [refreshed, setRefreshed] = useState<DetailRefresh | null>(null)
  const [refreshingStats, setRefreshingStats] = useState(false)
  const [statsError, setStatsError] = useState<DetailRefreshError | null>(null)
  const [starStatus, setStarStatus] = useState<StarStatusState | null>(null)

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

  // Signed-in viewers see whether they have starred the repository. This is an
  // informational indicator only and is not part of support metrics.
  useEffect(() => {
    if (!signedIn || !project) return
    let cancelled = false
    getProjectStarStatus(project.id)
      .then((result) => {
        if (!cancelled) setStarStatus({ projectId: project.id, starred: result.starred })
      })
      .catch(() => {
        // The star indicator is optional; hide it if the lookup fails.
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
  const viewerStarred = active && starStatus?.projectId === active.id ? starStatus.starred : null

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
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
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
                      <Text style={styles.tagText}>#{tag.label}</Text>
                    </View>
                  ))}
                </View>

                <View style={styles.statsBlock}>
                  {activity && (
                    <Text style={styles.activityText}>
                      {activity.summary} · Measured on Elevate
                    </Text>
                  )}
                  <View style={styles.externalRow}>
                    <Text style={styles.activityText}>
                      {githubStats
                        ? `${githubStats.summary} · External (GitHub)`
                        : 'GitHub stats unavailable · External (GitHub)'}
                    </Text>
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
                  {visibleStatsError && <Text style={styles.statsError}>{visibleStatsError}</Text>}
                </View>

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
                  {signedIn && viewerStarred !== null && (
                    <Text style={styles.starStatus}>
                      {viewerStarred ? '★ Starred by you' : '☆ Not starred by you'}
                    </Text>
                  )}
                </View>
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
  },
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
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
    maxWidth: 780,
    maxHeight: '100%',
    backgroundColor: colors.background,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  panelLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.subtleBackground,
  },
  closeButtonText: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '600',
  },
  content: {
    padding: 24,
    gap: 16,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ownerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  ownerAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.chipBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    color: colors.chipText,
    fontSize: 16,
    fontWeight: '600',
  },
  ownerText: {
    flexShrink: 1,
  },
  ownerName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  ownerLogin: {
    color: colors.muted,
    fontSize: 13,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  description: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 24,
  },
  imageList: {
    gap: 12,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
    backgroundColor: colors.chipBackground,
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    backgroundColor: colors.chipBackground,
    borderRadius: 999,
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  tagText: {
    color: colors.chipText,
    fontSize: 13,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    paddingTop: 4,
  },
  link: {
    color: colors.accent,
    fontSize: 15,
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
  activityText: {
    color: colors.muted,
    fontSize: 13.5,
  },
  statsBlock: {
    gap: 4,
  },
  externalRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  refreshLink: {
    color: colors.accent,
    fontSize: 13.5,
    fontWeight: '600',
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
  statsError: {
    color: colors.danger,
    fontSize: 12.5,
    fontWeight: '600',
  },
  starStatus: {
    color: colors.muted,
    fontSize: 13.5,
  },
})

export default ProjectDetailModal
