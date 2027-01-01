import { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { getMyAnalytics } from '../api'
import Button from './Button'
import { fontMono, useTheme } from '../theme'
import type { DailyActivity, MemberAnalytics } from '../types'

const RANGE_OPTIONS = [7, 14, 30] as const
const DEFAULT_DAYS = 14
const CHART_HEIGHT = 84

type Props = {
  initialDays?: number
}

function ActivityChart({ daily, days }: { daily: DailyActivity[]; days: number }) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const maxValue = Math.max(1, ...daily.map((day) => Math.max(day.visits, day.githubClicks)))
  const labelEvery = Math.max(1, Math.ceil(days / 7))
  const totalVisits = daily.reduce((sum, day) => sum + day.visits, 0)
  const totalClicks = daily.reduce((sum, day) => sum + day.githubClicks, 0)

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Daily activity · last {days} days</Text>
      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: colors.graph }]} />
        <Text style={styles.legendText}>Visits ({totalVisits})</Text>
        <View style={[styles.legendDot, { backgroundColor: colors.graphLow }]} />
        <Text style={styles.legendText}>GitHub clicks ({totalClicks})</Text>
      </View>

      {totalVisits === 0 && totalClicks === 0 ? (
        <Text style={styles.muted}>No activity in this period yet.</Text>
      ) : null}

      <View style={styles.chartRow}>
        {daily.map((day, index) => {
          const visitsHeight = Math.round((day.visits / maxValue) * CHART_HEIGHT)
          const clicksHeight = Math.round((day.githubClicks / maxValue) * CHART_HEIGHT)
          const showLabel = index === 0 || index === daily.length - 1 || index % labelEvery === 0
          return (
            <View
              key={day.date}
              style={styles.chartColumn}
              accessibilityLabel={`${day.date}: ${day.visits} visits, ${day.githubClicks} GitHub clicks`}
            >
              <View style={styles.barPair}>
                <View
                  style={[
                    styles.bar,
                    { backgroundColor: colors.graph },
                    { height: day.visits > 0 ? Math.max(2, visitsHeight) : 0 },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    { backgroundColor: colors.graphLow },
                    { height: day.githubClicks > 0 ? Math.max(2, clicksHeight) : 0 },
                  ]}
                />
              </View>
              <Text style={styles.chartLabel} numberOfLines={1}>
                {showLabel ? day.date.slice(5) : ''}
              </Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

function AnalyticsPanel({ initialDays = DEFAULT_DAYS }: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [days, setDays] = useState<number>(initialDays)
  const [data, setData] = useState<MemberAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    getMyAnalytics(days)
      .then((result) => {
        if (cancelled) return
        setData(result)
        setError(null)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Unable to load your analytics.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [days, reloadKey])

  function changeDays(nextDays: number) {
    if (nextDays === days) return
    setData(null)
    setLoading(true)
    setError(null)
    setDays(nextDays)
  }

  function retry() {
    setLoading(true)
    setError(null)
    setReloadKey((key) => key + 1)
  }

  const summaryCards = data
    ? [
        { key: 'visits', label: 'Visits (all time)', value: data.totalVisits },
        { key: 'githubClicks', label: 'GitHub clicks (all time)', value: data.totalGithubClicks },
        { key: 'stars', label: 'GitHub stars', value: data.totalStars },
        { key: 'forks', label: 'GitHub forks', value: data.totalForks },
        { key: 'watchers', label: 'GitHub watchers', value: data.totalWatchers },
      ]
    : []

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>Your analytics</Text>
        <Text style={styles.subtitle}>
          On-platform activity (deduplicated visits and GitHub link clicks) and external GitHub
          repository stats (stars, forks and watchers received) are shown separately.
        </Text>
      </View>

      <View style={styles.rangeRow}>
        {RANGE_OPTIONS.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: option === days }}
            onPress={() => changeDays(option)}
            style={[styles.rangeButton, option === days && styles.rangeButtonActive]}
          >
            <Text style={[styles.rangeLabel, option === days && styles.rangeLabelActive]}>
              {option} days
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && !data && <Text style={styles.muted}>Loading analytics…</Text>}

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{error}</Text>
          <Button label="Try again" variant="secondary" onPress={retry} />
        </View>
      )}

      {data && !error && (
        <>
          <View style={styles.statsGrid}>
            {summaryCards.map((card) => (
              <View key={card.label} style={styles.statTile}>
                <Text testID={`analytics-total-${card.key}`} style={styles.statValue}>
                  {card.value}
                </Text>
                <Text style={styles.statLabel}>{card.label}</Text>
              </View>
            ))}
          </View>

          <ActivityChart daily={data.daily} days={data.days} />

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Projects</Text>
            {data.projects.length === 0 ? (
              <Text style={styles.muted}>Share a project to start collecting analytics.</Text>
            ) : (
              data.projects.map((project) => (
                <View
                  key={project.id}
                  testID={`analytics-project-${project.id}`}
                  style={styles.projectRow}
                >
                  <Text style={styles.projectTitle} numberOfLines={1}>
                    {project.title}
                  </Text>
                  <Text
                    testID={`analytics-project-${project.id}-activity`}
                    style={styles.projectMetric}
                  >
                    {project.visits} {project.visits === 1 ? 'visit' : 'visits'} ·{' '}
                    {project.githubClicks} GitHub{' '}
                    {project.githubClicks === 1 ? 'click' : 'clicks'}
                  </Text>
                  <Text
                    testID={`analytics-project-${project.id}-github`}
                    style={styles.projectMetric}
                  >
                    {project.stars !== null && project.forks !== null && project.watchers !== null
                      ? `${project.stars} ${project.stars === 1 ? 'star' : 'stars'} · ${project.forks} ${
                          project.forks === 1 ? 'fork' : 'forks'
                        } · ${project.watchers} ${
                          project.watchers === 1 ? 'watcher' : 'watchers'
                        } on GitHub`
                      : 'GitHub stats unavailable'}
                  </Text>
                </View>
              ))
            )}
          </View>
        </>
      )}
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      gap: 16,
    },
    header: {
      gap: 4,
    },
    heading: {
      fontSize: 20,
      fontWeight: '600',
      letterSpacing: -0.4,
      color: colors.fg,
    },
    subtitle: {
      color: colors.muted,
      fontSize: 12.5,
      lineHeight: 19,
    },
    muted: {
      color: colors.muted,
      fontSize: 12.5,
    },
    rangeRow: {
      flexDirection: 'row',
      gap: 6,
    },
    rangeButton: {
      paddingVertical: 6,
      paddingHorizontal: 11,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    rangeButtonActive: {
      backgroundColor: colors.subtle,
      borderColor: colors.lineStrong,
    },
    rangeLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.muted,
    },
    rangeLabelActive: {
      color: colors.fg,
      fontWeight: '600',
    },
    statsGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
    },
    statTile: {
      flexGrow: 1,
      flexBasis: 140,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      backgroundColor: colors.surface,
      paddingVertical: 13,
      paddingHorizontal: 14,
      gap: 2,
    },
    statValue: {
      fontSize: 22,
      fontWeight: '600',
      color: colors.fg,
    },
    statLabel: {
      fontFamily: fontMono,
      fontSize: 10,
      letterSpacing: 0.4,
      color: colors.muted,
    },
    card: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      backgroundColor: colors.surface,
      paddingVertical: 15,
      paddingHorizontal: 16,
      gap: 11,
    },
    cardTitle: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.fg,
    },
    legend: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
    },
    legendDot: {
      width: 9,
      height: 9,
      borderRadius: 2,
    },
    legendText: {
      color: colors.muted,
      fontSize: 11.5,
    },
    chartRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 2,
    },
    chartColumn: {
      flex: 1,
      alignItems: 'center',
      gap: 4,
    },
    barPair: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'center',
      gap: 2,
      height: CHART_HEIGHT,
    },
    bar: {
      width: 4,
      borderRadius: 2,
    },
    chartLabel: {
      fontSize: 9,
      color: colors.muted,
    },
    projectRow: {
      borderTopWidth: 1,
      borderTopColor: colors.line,
      paddingTop: 9,
      gap: 2,
    },
    projectTitle: {
      fontSize: 13,
      fontWeight: '600',
      color: colors.fg,
    },
    projectMetric: {
      fontSize: 12,
      color: colors.muted,
    },
    errorBox: {
      gap: 8,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
    },
  })
}

export default AnalyticsPanel
