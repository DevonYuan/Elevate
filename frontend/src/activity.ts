import type { GitHubRepositoryStats, ProjectActivity } from './types'

export type ActivityLabels = {
  visits: string
  githubClicks: string
  summary: string
}

export type GitHubStatsLabels = {
  stars: string
  forks: string
  watchers: string
  summary: string
}

/**
 * Format on-platform (measured) activity for display. These counts come from
 * events recorded by the app (deduplicated per viewer, project and day) and are
 * separate from external metrics such as GitHub stars or forks.
 */
export function activityLabels(activity: ProjectActivity | undefined): ActivityLabels {
  const visits = activity?.visits ?? 0
  const githubClicks = activity?.githubClicks ?? 0
  const visitsLabel = `${visits} ${visits === 1 ? 'visit' : 'visits'}`
  const clicksLabel = `${githubClicks} GitHub ${githubClicks === 1 ? 'click' : 'clicks'}`
  return {
    visits: visitsLabel,
    githubClicks: clicksLabel,
    summary: `${visitsLabel} · ${clicksLabel}`,
  }
}

/**
 * Format cached GitHub repository stats (external metrics) for display.
 */
export function githubStatsLabels(
  stats: GitHubRepositoryStats | null | undefined,
): GitHubStatsLabels | null {
  if (!stats) return null
  const stars = `${stats.stars} ${stats.stars === 1 ? 'star' : 'stars'}`
  const forks = `${stats.forks} ${stats.forks === 1 ? 'fork' : 'forks'}`
  const watchers = `${stats.watchers} ${stats.watchers === 1 ? 'watcher' : 'watchers'}`
  return {
    stars,
    forks,
    watchers,
    summary: `${stars} · ${forks} · ${watchers}`,
  }
}
