import { useEffect, useMemo, useState } from 'react'
import { Image, Pressable, StyleSheet, Text, View } from 'react-native'
import {
  getProjectSupportStatus,
  getWeeklyStats,
  setProjectStarred,
} from '../api'
import { fontMono, useTheme } from '../theme'
import { webAttr } from '../web'
import type { Project, WeeklyProjectStats } from '../types'

type Props = {
  project: Project | null
  signedIn: boolean
  onOpenProject: (project: Project) => void
  onSignIn: () => void
}

const FALLBACK_DAYS = [
  { date: '', label: 'MON', count: 0 },
  { date: '', label: 'TUE', count: 0 },
  { date: '', label: 'WED', count: 0 },
  { date: '', label: 'THU', count: 0 },
  { date: '', label: 'FRI', count: 0 },
  { date: '', label: 'SAT', count: 0 },
  { date: '', label: 'SUN', count: 0 },
]

function DetailPanel({ project, signedIn, onOpenProject, onSignIn }: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const projectId = project?.id ?? null
  const [weekly, setWeekly] = useState<WeeklyProjectStats | null>(null)
  const [support, setSupport] = useState<{
    projectId: string
    starred: boolean | null
    stars: number
  } | null>(null)
  const [pending, setPending] = useState(false)
  const [supportError, setSupportError] = useState<{ projectId: string; message: string } | null>(
    null,
  )

  useEffect(() => {
    const controller = new AbortController()
    getWeeklyStats(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setWeekly(result)
      })
      .catch(() => {
        // Keep the weekly block at zero when stats are unavailable.
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    setSupportError(null)
    if (!signedIn || !projectId) {
      setSupport(null)
      return
    }
    const controller = new AbortController()
    let cancelled = false
    getProjectSupportStatus(projectId)
      .then((result) => {
        if (cancelled) return
        setSupport({
          projectId,
          starred: result.starred,
          stars: project?.githubStats?.stars ?? 0,
        })
      })
      .catch(() => {
        // Support status is optional; leave the button in its default state.
      })
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [signedIn, projectId, project?.githubStats?.stars])

  async function handleSupport() {
    if (!project) return
    if (!signedIn) {
      onSignIn()
      return
    }
    if (pending) return
    const current =
      support?.projectId === project.id
        ? support
        : {
            projectId: project.id,
            starred: null as boolean | null,
            stars: project.githubStats?.stars ?? 0,
          }
    const nextStarred = current.starred !== true
    setPending(true)
    setSupportError(null)
    try {
      const result = await setProjectStarred(project.id, nextStarred)
      if (result.starred === null) {
        throw new Error('GitHub did not confirm the star update. Please try again.')
      }
      const previous = current.starred
      const stars =
        previous === null
          ? current.stars
          : Math.max(0, current.stars + (result.starred ? 1 : -1))
      setSupport({ projectId: project.id, starred: result.starred, stars })
    } catch (err) {
      setSupportError({
        projectId: project.id,
        message: err instanceof Error ? err.message : 'Unable to update your support.',
      })
    } finally {
      setPending(false)
    }
  }

  const days = weekly?.days ?? FALLBACK_DAYS
  const maxCount = Math.max(1, ...days.map((day) => day.count))
  const starCount =
    project && support?.projectId === project.id
      ? support.stars
      : (project?.githubStats?.stars ?? 0)
  const starred = project && support?.projectId === project.id ? support.starred === true : false
  const visibleSupportError =
    project && supportError?.projectId === project.id ? supportError.message : null

  return (
    <View style={styles.container}>
      <View style={styles.detailHead}>
        <Text style={styles.label}>PROJECT VIEW</Text>
      </View>

      {project ? (
        <View style={styles.detailContent}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${project.title} details`}
            onPress={() => onOpenProject(project)}
            style={styles.detailCover}
          >
            {project.images[0] ? (
              <View {...webAttr('cover-img')} style={styles.detailCoverImageWrap}>
                <Image
                  source={{ uri: project.images[0].url }}
                  style={styles.detailCoverImage}
                  resizeMode="cover"
                  accessibilityLabel={`${project.title} cover image`}
                />
              </View>
            ) : (
              <View style={styles.detailCoverPlaceholder}>
                <Text style={styles.detailCoverInitial}>
                  {project.title.trim().charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${project.title} details`}
            onPress={() => onOpenProject(project)}
          >
            <Text testID="detail-panel-title" style={styles.detailName} numberOfLines={2}>
              {project.title}
            </Text>
          </Pressable>
          <View style={styles.detailAuthorRow}>
            <Text style={styles.detailAuthor} numberOfLines={1}>
              by {project.owner.displayName ?? project.owner.githubLogin}
            </Text>
            <Text style={styles.detailHandle} numberOfLines={1}>
              @{project.owner.githubLogin}
            </Text>
          </View>
          <Text style={styles.detailDescription} numberOfLines={4}>
            {project.description}
          </Text>

          <View style={styles.tags}>
            {project.tags.slice(0, 3).map((tag) => (
              <View key={tag.name} style={styles.tag}>
                <Text style={styles.tagText}>{tag.label}</Text>
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: starred }}
            onPress={() => void handleSupport()}
            disabled={pending}
            style={({ pressed }) => [
              styles.supportButton,
              starred && styles.supportButtonActive,
              pressed && styles.supportButtonPressed,
              pending && styles.supportButtonDisabled,
            ]}
          >
            <Text style={[styles.supportLabel, starred && styles.supportLabelActive]}>
              {pending
                ? 'Updating…'
                : starred
                  ? 'Supported'
                  : !signedIn
                    ? 'Sign in to support'
                    : 'Support project'}
            </Text>
          </Pressable>
          {visibleSupportError && <Text style={styles.supportError}>{visibleSupportError}</Text>}

          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Supporters</Text>
              <Text style={styles.metricValue}>{starCount}</Text>
            </View>
            <View style={styles.metric}>
              <Text style={styles.metricLabel}>Category</Text>
              <Text style={styles.metricValue} numberOfLines={1}>
                {project.tags[0]?.label ?? '—'}
              </Text>
            </View>
            <View style={[styles.metric, styles.metricLast]}>
              <Text style={styles.metricLabel}>Stars this month</Text>
              <Text style={styles.metricValue}>{project.starsThisMonth}</Text>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${project.title} details`}
            onPress={() => onOpenProject(project)}
            hitSlop={6}
          >
            <Text {...webAttr('link')} style={styles.openDetails}>
              Open full project view
            </Text>
          </Pressable>
        </View>
      ) : (
        <Text style={styles.placeholder}>Select a project to preview it here.</Text>
      )}

      <View style={styles.weekly}>
        <View style={styles.weekHeading}>
          <Text style={styles.weekHeadingText}>This week</Text>
        </View>
        <Text style={styles.big}>
          +{weekly?.newProjects ?? 0}{' '}
          <Text style={styles.bigSmall}>
            new {(weekly?.newProjects ?? 0) === 1 ? 'project' : 'projects'}
          </Text>
        </Text>
        <View style={styles.bars}>
          {days.map((day, index) => {
            const pct = day.count > 0 ? Math.max(8, Math.round((day.count / maxCount) * 100)) : 4
            return (
              <View
                key={day.date || index}
                {...webAttr('bar')}
                style={[styles.bar, { height: `${pct}%` }]}
              />
            )
          })}
        </View>
        <View style={styles.axis}>
          <Text style={styles.axisLabel}>{days[0]?.label ?? 'MON'}</Text>
          <Text style={styles.axisLabel}>{days[days.length - 1]?.label ?? 'SUN'}</Text>
        </View>
      </View>
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      flex: 1,
    },
    detailHead: {
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      marginBottom: 15,
    },
    label: {
      fontFamily: fontMono,
      fontSize: 10,
      letterSpacing: 1,
      color: colors.muted,
    },
    detailContent: {
      minWidth: 0,
    },
    detailCover: {
      width: '100%',
      aspectRatio: 1.5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.subtle,
      marginBottom: 15,
      overflow: 'hidden',
    },
    detailCoverImageWrap: {
      width: '100%',
      height: '100%',
    },
    detailCoverImage: {
      width: '100%',
      height: '100%',
    },
    detailCoverPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    detailCoverInitial: {
      fontFamily: fontMono,
      fontSize: 30,
      fontWeight: '600',
      color: colors.muted,
      opacity: 0.55,
    },
    detailName: {
      fontSize: 22,
      fontWeight: '600',
      letterSpacing: -0.8,
      color: colors.fg,
      marginTop: 2,
    },
    detailAuthorRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 5,
      marginTop: 2,
    },
    detailAuthor: {
      fontSize: 11,
      color: colors.muted,
    },
    detailHandle: {
      fontSize: 11,
      color: colors.muted,
    },
    detailDescription: {
      fontSize: 12.5,
      lineHeight: 20,
      color: colors.muted,
      marginTop: 14,
    },
    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 5,
      marginVertical: 12,
    },
    tag: {
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 4,
      paddingVertical: 3,
      paddingHorizontal: 6,
    },
    tagText: {
      fontFamily: fontMono,
      fontSize: 10,
      color: colors.muted,
    },
    supportButton: {
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.lineStrong,
      backgroundColor: colors.subtle,
      borderRadius: 6,
      paddingVertical: 9,
      paddingHorizontal: 10,
      marginBottom: 4,
    },
    supportButtonActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    supportButtonPressed: {
      opacity: 0.85,
    },
    supportButtonDisabled: {
      opacity: 0.6,
    },
    supportLabel: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.fg,
    },
    supportLabelActive: {
      color: colors.onAccent,
    },
    supportError: {
      color: colors.danger,
      fontSize: 11,
      marginBottom: 4,
    },
    metrics: {
      marginTop: 8,
    },
    metric: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingVertical: 11,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    metricLast: {
      borderBottomWidth: 1,
    },
    metricLabel: {
      fontSize: 12,
      color: colors.muted,
    },
    metricValue: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.fg,
      flexShrink: 1,
      textAlign: 'right',
    },
    openDetails: {
      alignSelf: 'flex-start',
      marginTop: 14,
      fontSize: 12,
      fontWeight: '500',
      color: colors.fg,
      borderBottomWidth: 1,
      borderBottomColor: colors.lineStrong,
      paddingBottom: 1,
    },
    placeholder: {
      fontSize: 12.5,
      color: colors.muted,
      lineHeight: 19,
    },
    weekly: {
      marginTop: 25,
    },
    weekHeading: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    weekHeadingText: {
      fontSize: 12,
      color: colors.muted,
    },
    big: {
      fontSize: 27,
      fontWeight: '500',
      letterSpacing: -1.1,
      color: colors.fg,
      marginTop: 4,
    },
    bigSmall: {
      fontSize: 11,
      fontWeight: '400',
      letterSpacing: 0,
      color: colors.muted,
    },
    bars: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      height: 60,
      gap: 7,
      marginTop: 10,
      marginBottom: 5,
    },
    bar: {
      flex: 1,
      backgroundColor: colors.graph,
      borderRadius: 2,
    },
    axis: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    axisLabel: {
      fontFamily: fontMono,
      fontSize: 10,
      color: colors.muted,
    },
  })
}

export default DetailPanel
