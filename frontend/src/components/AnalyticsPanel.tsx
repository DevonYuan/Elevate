import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { getMyAnalytics } from '../api'
import Button from './Button'
import { colors, fonts } from '../theme'
import type { DailyActivity, MemberAnalytics } from '../types'

const RANGE_OPTIONS = [7, 14, 30] as const
const DEFAULT_DAYS = 14
const CHART_HEIGHT = 84

type Props = {
  initialDays?: number
}

function ActivityChart({ daily, days }: { daily: DailyActivity[]; days: number }) {
  const maxValue = Math.max(1, ...daily.map((day) => Math.max(day.visits, day.githubClicks)))
  const labelEvery = Math.max(1, Math.ceil(days / 7))
  const totalVisits = daily.reduce((sum, day) => sum + day.visits, 0)
  const totalClicks = daily.reduce((sum, day) => sum + day.githubClicks, 0)

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Daily activity · last {days} days</Text>
      <View style={styles.legend}>
        <View style={[styles.legendDot, styles.barVisits]} />
        <Text style={styles.legendText}>Visits ({totalVisits})</Text>
        <View style={[styles.legendDot, styles.barClicks]} />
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
                    styles.barVisits,
                    { height: day.visits > 0 ? Math.max(2, visitsHeight) : 0 },
                  ]}
                />
                <View
                  style={[
                    styles.bar,
                    styles.barClicks,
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
        { label: 'Visits (all time)', value: data.totalVisits },
        { label: 'GitHub clicks (all time)', value: data.totalGithubClicks },
        { label: 'GitHub stars', value: data.totalStars },
        { label: 'GitHub forks', value: data.totalForks },
        { label: 'GitHub watchers', value: data.totalWatchers },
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
                <Text style={styles.statValue}>{card.value}</Text>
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
                <View key={project.id} style={styles.projectRow}>
                  <Text style={styles.projectTitle} numberOfLines={1}>
                    {project.title}
                  </Text>
                  <Text style={styles.projectMetric}>
                    {project.visits} {project.visits === 1 ? 'visit' : 'visits'} ·{' '}
                    {project.githubClicks} GitHub {project.githubClicks === 1 ? 'click' : 'clicks'}
                  </Text>
                  <Text style={styles.projectMetric}>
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

const styles = StyleSheet.create({
  container: {
    gap: 18,
  },
  header: {
    gap: 6,
  },
  heading: {
    fontFamily: fonts.serif,
    fontSize: 44,
    lineHeight: 48,
    fontWeight: '400',
    letterSpacing: -1.1,
    color: colors.ink,
  },
  subtitle: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 22,
    maxWidth: 720,
  },
  muted: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13.5,
  },
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rangeButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: 'transparent',
  },
  rangeButtonActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  rangeLabel: {
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: '500',
    color: colors.muted,
  },
  rangeLabelActive: {
    color: colors.accentForeground,
    fontWeight: '600',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statTile: {
    flexGrow: 1,
    flexBasis: 150,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.card,
    paddingVertical: 16,
    paddingHorizontal: 18,
    gap: 2,
  },
  statValue: {
    fontFamily: fonts.serif,
    fontSize: 38,
    lineHeight: 40,
    fontWeight: '400',
    color: colors.ink,
  },
  statLabel: {
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '500',
    color: colors.muted,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.card,
    paddingVertical: 20,
    paddingHorizontal: 22,
    gap: 14,
  },
  cardTitle: {
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
  },
  legendText: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 12.5,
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
  barVisits: {
    backgroundColor: colors.accent,
  },
  barClicks: {
    backgroundColor: colors.pine,
  },
  chartLabel: {
    fontFamily: fonts.sans,
    fontSize: 9.5,
    color: colors.muted,
  },
  projectRow: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 12,
    gap: 3,
  },
  projectTitle: {
    fontFamily: fonts.sans,
    fontSize: 14.5,
    fontWeight: '600',
    color: colors.ink,
  },
  projectMetric: {
    fontFamily: fonts.sans,
    fontSize: 13,
    color: colors.muted,
  },
  errorBox: {
    gap: 8,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.sans,
    fontSize: 14,
  },
})

export default AnalyticsPanel
