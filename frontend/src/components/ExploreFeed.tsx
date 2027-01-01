import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native'
import { getProjectOfTheMonth, searchProjects, type ProjectFeedSort } from '../api'
import { activityLabels, githubStatsLabels } from '../activity'
import Button from './Button'
import HeroCanvas from './HeroCanvas'
import { fontMono, useTheme } from '../theme'
import { webAttr } from '../web'
import type { Project, ProjectOfTheMonth, Tag } from '../types'

const PAGE_SIZE = 50

export type GalleryLayout = 'swap' | 'flow' | 'fan' | 'film' | 'grid'

const LAYOUTS: { value: GalleryLayout; label: string }[] = [
  { value: 'swap', label: 'Card Swap' },
  { value: 'flow', label: '3D Cover Flow' },
  { value: 'fan', label: 'Fan Deck' },
  { value: 'film', label: 'Filmstrip' },
  { value: 'grid', label: 'Original grid' },
]

type Tab = 'explore' | 'trending' | 'recent'

const TABS: { value: Tab; label: string }[] = [
  { value: 'explore', label: 'Explore' },
  { value: 'trending', label: 'Trending' },
  { value: 'recent', label: 'Recent' },
]

type Props = {
  query: string
  category: Tag | null
  showPostButton: boolean
  onPostProject: () => void
  onOpenCategories: () => void
  selectedProjectId: string | null
  onSelectProject: (project: Project) => void
  onOpenProject: (project: Project) => void
}

function formatMonthLabel(month: string | null | undefined): string {
  if (!month) {
    const now = new Date()
    const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    return previous.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
  }
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  return new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function sortForTab(tab: Tab): ProjectFeedSort {
  if (tab === 'trending') return 'trending'
  if (tab === 'recent') return 'updated'
  return 'recent'
}

function pointerX(event: unknown): number | null {
  const candidate = event as {
    nativeEvent?: { pageX?: number; clientX?: number }
    pageX?: number
  }
  if (typeof candidate?.nativeEvent?.pageX === 'number') return candidate.nativeEvent.pageX
  if (typeof candidate?.nativeEvent?.clientX === 'number') return candidate.nativeEvent.clientX
  if (typeof candidate?.pageX === 'number') return candidate.pageX
  return null
}

type CardProps = {
  project: Project
  onPress: () => void
  showMonthly: boolean
  film?: boolean
  compactFilm?: boolean
}

function DiscoverCard({ project, onPress, showMonthly, film = false, compactFilm = false }: CardProps) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const cover = project.images[0] ?? null
  const ownerName = project.owner.displayName ?? project.owner.githubLogin
  const stars = project.githubStats?.stars ?? 0
  const activity = activityLabels(project.activity)
  const githubStats = githubStatsLabels(project.githubStats)

  return (
    <View {...webAttr('project')} style={styles.card}>
      <Text testID={`project-${project.id}-activity`} style={styles.srOnly}>
        {activity.summary} · Measured on Elevate
      </Text>
      {githubStats && (
        <Text testID={`project-${project.id}-github-stats`} style={styles.srOnly}>
          {githubStats.summary} · External (GitHub)
        </Text>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View details for ${project.title}`}
        onPress={onPress}
        style={({ pressed }) => [styles.cardPress, pressed && styles.cardPressed]}
      >
        <View {...webAttr('cover')} style={[styles.cover, film && styles.coverFilm]}>
          {cover ? (
            <View {...webAttr('cover-img')} style={styles.coverImageWrap}>
              <Image
                source={{ uri: cover.url }}
                style={styles.coverImage}
                resizeMode="cover"
                accessibilityLabel={`${project.title} cover image`}
              />
            </View>
          ) : (
            <View style={styles.coverPlaceholder}>
              <Text style={styles.coverInitial}>
                {project.title.trim().charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
        </View>

        <View style={[styles.cardMain, compactFilm && styles.cardMainCompact]}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {project.title}
          </Text>
          {!compactFilm && (
            <>
              <Text style={styles.author} numberOfLines={1}>
                {ownerName}
              </Text>
              <Text style={styles.description} numberOfLines={2}>
                {project.description}
              </Text>
            </>
          )}
        </View>
      </Pressable>

      {!compactFilm && (
        <View style={styles.cardBottom}>
          <View style={styles.tags}>
            {project.tags.slice(0, 2).map((tag) => (
              <View key={tag.name} style={styles.tag}>
                <Text style={styles.tagText} numberOfLines={1}>
                  {tag.label}
                </Text>
              </View>
            ))}
            {showMonthly && project.starsThisMonth > 0 && (
              <View style={[styles.tag, styles.trendTag]}>
                <Text style={[styles.tagText, styles.trendTagText]} numberOfLines={1}>
                  +{project.starsThisMonth} this month
                </Text>
              </View>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Support ${project.title}`}
            onPress={onPress}
            style={styles.starButton}
          >
            <Text style={styles.starSymbol}>★</Text>
            <Text style={styles.starCount}>{stars}</Text>
          </Pressable>
        </View>
      )}
    </View>
  )
}

type LayoutSelectProps = {
  value: GalleryLayout
  onChange: (layout: GalleryLayout) => void
  compact: boolean
}

function LayoutSelect({ value, onChange, compact }: LayoutSelectProps) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [open, setOpen] = useState(false)
  const current = LAYOUTS.find((option) => option.value === value) ?? LAYOUTS[0]
  const { width } = useWindowDimensions()

  return (
    <View style={styles.layoutSelect}>
      {width > 1210 && !compact && <Text style={styles.layoutLabel}>Layout</Text>}
      <View style={styles.layoutControlWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Project gallery layout"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((currentOpen) => !currentOpen)}
          style={styles.layoutButton}
        >
          <Text style={styles.layoutButtonText} numberOfLines={1}>
            {current.label}
          </Text>
          <Text style={styles.layoutCaret}>▾</Text>
        </Pressable>
        {open && (
          <View style={styles.layoutMenu}>
            {LAYOUTS.map((option) => {
              const active = option.value === value
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    onChange(option.value)
                    setOpen(false)
                  }}
                  style={({ pressed }) => [
                    styles.layoutMenuItem,
                    active && styles.layoutMenuItemActive,
                    pressed && styles.layoutMenuItemPressed,
                  ]}
                >
                  <Text style={[styles.layoutMenuText, active && styles.layoutMenuTextActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        )}
      </View>
    </View>
  )
}

function ExploreFeed({
  query,
  category,
  showPostButton,
  onPostProject,
  onOpenCategories,
  selectedProjectId,
  onSelectProject,
  onOpenProject,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { width: windowWidth } = useWindowDimensions()
  const compact = windowWidth <= 600

  const [featured, setFeatured] = useState<ProjectOfTheMonth | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('explore')
  const [layout, setLayout] = useState<GalleryLayout>('swap')
  const [items, setItems] = useState<Project[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestVersion = useRef(0)
  const [containerWidth, setContainerWidth] = useState(0)
  const [cardHeights, setCardHeights] = useState<Record<string, number>>({})
  const [dragStartX, setDragStartX] = useState<number | null>(null)

  const categoryName = category?.name ?? ''

  useEffect(() => {
    const controller = new AbortController()
    getProjectOfTheMonth(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setFeatured(result)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFeatured(null)
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const version = ++requestVersion.current
    setLoading(true)
    setError(null)
    const timeout = setTimeout(() => {
      searchProjects(
        {
          q: query,
          tags: categoryName ? [categoryName] : [],
          sort: sortForTab(tab),
          page: 0,
          size: PAGE_SIZE,
        },
        controller.signal,
      )
        .then((feed) => {
          if (controller.signal.aborted || requestVersion.current !== version) return
          setItems(feed.items)
          setPage(feed.page)
          setTotal(feed.total)
          setHasMore(feed.hasMore)
        })
        .catch((err) => {
          if (controller.signal.aborted || requestVersion.current !== version) return
          setError(err instanceof Error ? err.message : 'Unable to load projects.')
          setItems([])
          setTotal(0)
          setPage(0)
          setHasMore(false)
        })
        .finally(() => {
          if (!controller.signal.aborted && requestVersion.current === version) setLoading(false)
        })
    }, 220)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [query, categoryName, tab, reloadKey])

  // Keep the selected project (used by the right-hand detail panel) in sync.
  useEffect(() => {
    if (items.length === 0) return
    const match = items.find((item) => item.id === selectedProjectId) ?? items[0]
    if (match && match.id !== selectedProjectId) onSelectProject(match)
  }, [items, selectedProjectId, onSelectProject])

  async function handleLoadMore() {
    if (loadingMore || !hasMore) return
    const version = requestVersion.current
    setLoadingMore(true)
    setError(null)
    try {
      const feed = await searchProjects({
        q: query,
        tags: categoryName ? [categoryName] : [],
        sort: sortForTab(tab),
        page: page + 1,
        size: PAGE_SIZE,
      })
      if (requestVersion.current !== version) return
      setItems((current) => [...current, ...feed.items])
      setPage(feed.page)
      setTotal(feed.total)
      setHasMore(feed.hasMore)
    } catch (err) {
      if (requestVersion.current !== version) return
      setError(err instanceof Error ? err.message : 'Unable to load more projects.')
    } finally {
      if (requestVersion.current === version) setLoadingMore(false)
    }
  }

  function handleGalleryLayout(event: LayoutChangeEvent) {
    setContainerWidth(event.nativeEvent.layout.width)
  }

  const featuredProject = featured?.project ?? null
  const featuredMonth = formatMonthLabel(featured?.month)
  const featuredStars = featured?.starsReceived ?? 0

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === selectedProjectId),
  )

  function moveSelection(step: number) {
    if (items.length < 2) return
    const nextIndex = (activeIndex + step + items.length) % items.length
    onSelectProject(items[nextIndex])
  }

  function cardStyleFor(index: number): { style: ViewStyle; hidden: boolean } {
    const n = items.length
    if (n === 0) return { style: {}, hidden: false }
    const pos = (index - activeIndex + n) % n
    const offset = pos > n / 2 ? pos - n : pos
    const abs = Math.abs(offset)

    if (layout === 'grid') {
      const columns = windowWidth >= 1400 ? 3 : windowWidth <= 370 ? 1 : 2
      const gap = 13
      const width =
        containerWidth > 0
          ? Math.max(140, Math.floor((containerWidth - gap * (columns - 1)) / columns))
          : 300
      return { style: { width }, hidden: false }
    }

    const cardWidth = Math.min(compact ? 280 : 310, Math.max(210, containerWidth * 0.7))

    if (layout === 'film') {
      const hidden = pos > 3
      return {
        hidden,
        style: {
          flexGrow: pos === 0 ? 4 : 1,
          flexShrink: 1,
          flexBasis: 0,
          minWidth: 0,
          opacity: pos === 0 ? 1 : 0.65,
          zIndex: pos === 0 ? 5 : 1,
        },
      }
    }

    const base: ViewStyle = {
      position: 'absolute',
      left: '50%',
      marginLeft: -cardWidth / 2,
      width: cardWidth,
    }

    if (layout === 'swap') {
      const hidden = pos > 3
      const galleryHeight = compact ? 340 : 385
      const scaleFor = (position: number) => Math.max(0.82, 1 - position * 0.03)
      const xStep = compact ? 17 : 25
      const xBase = compact ? -14 : -24
      const yStep = compact ? -15 : -21
      const fallbackHeight = compact ? 280 : 310
      const visibleCount = Math.min(n, 4)

      // Measure the bounding box of the whole visible stack so it can be
      // centered in the gallery regardless of how many cards are shown.
      let minVertical = Infinity
      let maxVertical = -Infinity
      let minHorizontal = Infinity
      let maxHorizontal = -Infinity
      for (let position = 0; position < visibleCount; position += 1) {
        const scale = scaleFor(position)
        const item = items[(activeIndex + position) % n]
        const measured = item ? cardHeights[item.id] : undefined
        const height = measured && measured > 0 ? measured : fallbackHeight
        const dx = position * xStep + xBase
        minVertical = Math.min(minVertical, position * yStep - (height * scale) / 2)
        maxVertical = Math.max(maxVertical, position * yStep + (height * scale) / 2)
        minHorizontal = Math.min(minHorizontal, dx - (cardWidth * scale) / 2)
        maxHorizontal = Math.max(maxHorizontal, dx + (cardWidth * scale) / 2)
      }
      const centerY = galleryHeight / 2 - (minVertical + maxVertical) / 2
      const shiftX = -(minHorizontal + maxHorizontal) / 2
      const scale = scaleFor(pos)
      const cardHeight = cardHeights[items[index]?.id ?? ''] ?? fallbackHeight
      const translateX = pos * xStep + xBase + shiftX
      const translateY = centerY + pos * yStep - cardHeight / 2
      return {
        hidden,
        style: {
          ...base,
          top: 0,
          zIndex: 20 - pos,
          opacity: hidden ? 0 : 1,
          transform: [{ translateX }, { translateY }, { scale }],
        },
      }
    }

    const hidden = abs > 2
    if (layout === 'flow') {
      const spacing = containerWidth < 700 ? (compact ? 71 : 78) : 104
      return {
        hidden,
        style: {
          ...base,
          top: compact ? 57 : 60,
          zIndex: 20 - abs,
          opacity: hidden ? 0 : Math.max(0.25, 1 - abs * 0.16),
          transform: [{ translateX: offset * spacing }, { scale: 1 - abs * 0.08 }],
        },
      }
    }

    const spacing = containerWidth < 700 ? (compact ? 65 : 72) : 98
    return {
      hidden,
      style: {
        ...base,
        top: compact ? 57 : 60,
        zIndex: 20 - abs,
        opacity: hidden ? 0 : 1,
        transform: [
          { translateX: offset * spacing },
          { translateY: abs * 14 + (pos === 0 ? -12 : 0) },
          { scale: 1 - abs * 0.09 },
        ],
      },
    }
  }

  const isGallery = layout !== 'grid'
  const hasProjects = items.length > 0

  return (
    <View style={styles.container}>
      <View style={styles.headingRow}>
        <Text {...webAttr('page-heading')} style={styles.heading} accessibilityRole="header">
          Discover<Text style={styles.headingDot}>.</Text>
        </Text>
        <View style={styles.headingActions}>
          {compact && <Button label="Categories" variant="secondary" onPress={onOpenCategories} />}
          {showPostButton && <Button label="Post project" onPress={onPostProject} />}
        </View>
      </View>

      <View
        {...webAttr('hero')}
        style={[styles.hero, compact && styles.heroCompact]}
        testID="project-of-the-month"
      >
        <HeroCanvas />
        <View
          {...webAttr('hero-fade')}
          style={[StyleSheet.absoluteFill, styles.heroFade]}
          pointerEvents="none"
        />
        <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
          <Text style={styles.featureLabel}>
            PROJECT OF THE MONTH{featured ? ` · ${featuredMonth.toUpperCase()}` : ''}
          </Text>
          <Text
            style={[styles.heroTitle, compact && styles.heroTitleCompact]}
            accessibilityRole="header"
          >
            Build together.{'\n'}
            <Text {...webAttr('hero-shine')} style={styles.heroTitleShine}>
              Go further.
            </Text>
          </Text>
          {featuredProject ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${featuredProject.title} project`}
              onPress={() => onOpenProject(featuredProject)}
              style={({ pressed }) => [styles.featureRow, pressed && styles.featureRowPressed]}
            >
              <View style={styles.featureText}>
                <Text
                  testID="project-of-the-month-title"
                  style={styles.featureTitle}
                  numberOfLines={1}
                >
                  {featuredProject.title}
                </Text>
                <Text
                  testID="project-of-the-month-stars"
                  style={styles.featureSmall}
                  numberOfLines={1}
                >
                  {featuredStars} {featuredStars === 1 ? 'star' : 'stars'} in {featuredMonth} ·{' '}
                  {featuredProject.description}
                </Text>
              </View>
              <Text {...webAttr('link')} style={styles.featureView}>
                View project
              </Text>
            </Pressable>
          ) : (
            <Text testID="project-of-the-month-empty" style={styles.featureSmall}>
              {featured === undefined
                ? 'Loading the most supported project…'
                : `No GitHub stars were recorded in ${featuredMonth} yet.`}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.tools}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {TABS.map((option) => {
            const selected = option.value === tab
            return (
              <Pressable
                key={option.value}
                {...webAttr('tab')}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setTab(option.value)}
                style={[styles.tab, selected && styles.tabActive]}
              >
                <Text style={[styles.tabLabel, selected && styles.tabLabelActive]}>
                  {option.label}
                </Text>
              </Pressable>
            )
          })}
        </View>
        <View style={styles.toolRight}>
          {!loading && !error && (
            <Text style={styles.count} accessibilityLiveRegion="polite">
              {total} project{total === 1 ? '' : 's'}
            </Text>
          )}
          <LayoutSelect value={layout} onChange={setLayout} compact={compact} />
        </View>
      </View>

      <View
        style={[
          styles.gallery,
          layout === 'grid' && styles.galleryGrid,
          layout === 'film' && styles.galleryFilm,
          isGallery && layout !== 'film' && [styles.galleryStack, { height: compact ? 340 : 385 }],
        ]}
        onLayout={handleGalleryLayout}
        onPointerDown={isGallery ? (event: unknown) => setDragStartX(pointerX(event)) : undefined}
        onPointerUp={
          isGallery
            ? (event: unknown) => {
                if (dragStartX === null) return
                const end = pointerX(event)
                setDragStartX(null)
                if (end === null) return
                const distance = end - dragStartX
                if (Math.abs(distance) > 40) moveSelection(distance < 0 ? 1 : -1)
              }
            : undefined
        }
        onPointerCancel={isGallery ? () => setDragStartX(null) : undefined}
      >
        {loading && !hasProjects && (
          <View style={styles.galleryMessage}>
            <Text style={styles.message}>Loading projects…</Text>
          </View>
        )}

        {error && (
          <View style={[styles.galleryMessage, styles.errorBox]}>
            <Text style={styles.error}>{error}</Text>
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => setReloadKey((key) => key + 1)}
            />
          </View>
        )}

        {!loading && !error && !hasProjects && (
          <View style={styles.galleryMessage}>
            <Text style={styles.emptyText}>
              {query.trim() || category
                ? 'No projects match these filters yet.'
                : 'No projects have been shared yet.'}
            </Text>
          </View>
        )}

        {hasProjects &&
          items.map((project, index) => {
            const { style, hidden } = cardStyleFor(index)
            const isActive = layout === 'grid' || index === activeIndex
            const handlePress = () => {
              if (isActive) {
                onSelectProject(project)
                onOpenProject(project)
              } else {
                onSelectProject(project)
              }
            }
            return (
              <View
                key={project.id}
                {...webAttr(isGallery && layout !== 'film' ? 'gallery-card' : 'gallery-item')}
                style={[style, layout === 'film' && hidden && styles.hiddenFilm]}
                pointerEvents={hidden ? 'none' : 'auto'}
                onLayout={(event) => {
                  if (layout !== 'swap') return
                  const height = event.nativeEvent.layout.height
                  if (height <= 0) return
                  setCardHeights((current) => {
                    const previous = current[project.id]
                    if (previous !== undefined && Math.abs(previous - height) < 0.5) {
                      return current
                    }
                    return { ...current, [project.id]: height }
                  })
                }}
              >
                <DiscoverCard
                  project={project}
                  onPress={handlePress}
                  showMonthly={tab === 'trending'}
                  film={layout === 'film'}
                  compactFilm={layout === 'film' && !isActive}
                />
              </View>
            )
          })}
      </View>

      {isGallery && hasProjects && (
        <View style={styles.galleryControls}>
          <Button
            label="Previous"
            variant="secondary"
            onPress={() => moveSelection(-1)}
            disabled={items.length < 2}
            style={styles.galleryControlButton}
          />
          <Text style={styles.galleryPosition} accessibilityLiveRegion="polite">
            {activeIndex + 1} of {items.length}
          </Text>
          <Button
            label="Next project"
            variant="secondary"
            onPress={() => moveSelection(1)}
            disabled={items.length < 2}
            style={styles.galleryControlButton}
          />
        </View>
      )}

      {hasMore && (
        <Button
          label={loadingMore ? 'Loading…' : 'Load more'}
          variant="secondary"
          onPress={() => void handleLoadMore()}
          disabled={loadingMore}
          style={styles.loadMore}
        />
      )}
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    container: {
      width: '100%',
    },
    headingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 12,
      marginBottom: 19,
    },
    heading: {
      fontSize: 33,
      lineHeight: 36,
      fontWeight: '600',
      letterSpacing: -1.5,
      color: colors.fg,
    },
    headingDot: {
      color: colors.muted,
    },
    headingActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
    },
    hero: {
      height: 195,
      position: 'relative',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: 9,
      backgroundColor: colors.hero,
    },
    heroCompact: {
      height: 175,
    },
    heroFade: {
      zIndex: -1,
    },
    heroCopy: {
      paddingVertical: 21,
      paddingHorizontal: 22,
      position: 'relative',
    },
    heroCopyCompact: {
      paddingVertical: 17,
      paddingHorizontal: 15,
    },
    featureLabel: {
      fontFamily: fontMono,
      fontSize: 10,
      letterSpacing: 0.9,
      color: colors.muted,
    },
    heroTitle: {
      marginTop: 9,
      marginBottom: 16,
      fontSize: 30,
      lineHeight: 33,
      fontWeight: '600',
      letterSpacing: -1.1,
      color: colors.fg,
    },
    heroTitleCompact: {
      fontSize: 25,
      lineHeight: 28,
    },
    heroTitleShine: {
      color: colors.fg,
      fontWeight: '600',
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 22,
      maxWidth: '100%',
      alignSelf: 'flex-start',
    },
    featureRowPressed: {
      opacity: 0.8,
    },
    featureText: {
      flexShrink: 1,
      minWidth: 0,
    },
    featureTitle: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.fg,
    },
    featureSmall: {
      fontSize: 11.5,
      color: colors.muted,
    },
    featureView: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.fg,
      borderBottomWidth: 1,
      borderBottomColor: colors.lineStrong,
      paddingVertical: 2,
    },
    tools: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 10,
      marginTop: 23,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      zIndex: 30,
    },
    tabs: {
      flexDirection: 'row',
      gap: 22,
    },
    tab: {
      borderBottomWidth: 2,
      borderBottomColor: 'transparent',
      paddingTop: 7,
      paddingBottom: 11,
    },
    tabActive: {
      borderBottomColor: colors.fg,
    },
    tabLabel: {
      fontSize: 13.5,
      color: colors.muted,
    },
    tabLabelActive: {
      color: colors.fg,
    },
    toolRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingBottom: 6,
    },
    count: {
      fontFamily: fontMono,
      fontSize: 11,
      color: colors.muted,
    },
    layoutSelect: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    layoutLabel: {
      color: colors.muted,
      fontSize: 12,
    },
    layoutControlWrap: {
      position: 'relative',
      zIndex: 40,
    },
    layoutButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 5,
      paddingVertical: 5,
      paddingHorizontal: 7,
      maxWidth: 145,
    },
    layoutButtonText: {
      fontSize: 12,
      color: colors.fg,
    },
    layoutCaret: {
      fontSize: 10,
      color: colors.muted,
    },
    layoutMenu: {
      position: 'absolute',
      top: '100%',
      right: 0,
      marginTop: 4,
      minWidth: 150,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 6,
      padding: 4,
      shadowColor: '#000000',
      shadowOpacity: 0.35,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
      zIndex: 60,
    },
    layoutMenuItem: {
      borderRadius: 4,
      paddingVertical: 7,
      paddingHorizontal: 8,
    },
    layoutMenuItemActive: {
      backgroundColor: colors.subtle,
    },
    layoutMenuItemPressed: {
      backgroundColor: colors.subtle,
    },
    layoutMenuText: {
      fontSize: 12.5,
      color: colors.muted,
    },
    layoutMenuTextActive: {
      color: colors.fg,
      fontWeight: '500',
    },
    gallery: {
      position: 'relative',
      width: '100%',
    },
    galleryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 13,
      paddingTop: 14,
      minHeight: 160,
    },
    galleryFilm: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      height: 360,
      overflow: 'hidden',
      paddingVertical: 8,
    },
    galleryStack: {
      overflow: 'hidden',
      paddingTop: 0,
    },
    hiddenFilm: {
      display: 'none',
    },
    galleryMessage: {
      width: '100%',
      paddingVertical: 40,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    errorBox: {
      gap: 10,
    },
    message: {
      color: colors.muted,
      fontSize: 13,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
    },
    emptyText: {
      color: colors.muted,
      fontSize: 13,
    },
    galleryControls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginTop: 9,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.line,
    },
    galleryControlButton: {
      paddingVertical: 7,
      paddingHorizontal: 13,
      borderRadius: 5,
    },
    galleryPosition: {
      fontSize: 12,
      color: colors.muted,
      textAlign: 'center',
      flexShrink: 1,
    },
    loadMore: {
      alignSelf: 'center',
      marginTop: 14,
    },
    card: {
      position: 'relative',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      overflow: 'hidden',
      minWidth: 0,
      width: '100%',
    },
    cardPress: {
      backgroundColor: 'transparent',
    },
    cardPressed: {
      opacity: 0.94,
    },
    cover: {
      width: '100%',
      aspectRatio: 1.73,
      backgroundColor: colors.subtle,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
      overflow: 'hidden',
    },
    coverFilm: {
      aspectRatio: undefined,
      height: 160,
    },
    coverImageWrap: {
      width: '100%',
      height: '100%',
    },
    coverImage: {
      width: '100%',
      height: '100%',
    },
    coverPlaceholder: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    coverInitial: {
      fontFamily: fontMono,
      fontSize: 34,
      fontWeight: '600',
      color: colors.muted,
      opacity: 0.55,
    },
    cardMain: {
      paddingTop: 13,
      paddingHorizontal: 13,
      paddingBottom: 7,
      minHeight: 85,
    },
    cardMainCompact: {
      paddingTop: 9,
      paddingHorizontal: 6,
      paddingBottom: 8,
      minHeight: 0,
    },
    cardTitle: {
      fontSize: 15,
      fontWeight: '600',
      color: colors.fg,
    },
    author: {
      fontSize: 11,
      color: colors.muted,
      marginTop: 1,
    },
    description: {
      fontSize: 12.5,
      lineHeight: 19,
      color: colors.muted,
      marginTop: 9,
      marginBottom: 3,
      minHeight: 35,
    },
    cardBottom: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      paddingHorizontal: 13,
      paddingBottom: 12,
    },
    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 5,
      flexShrink: 1,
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
    trendTag: {
      borderColor: colors.lineStrong,
    },
    trendTagText: {
      color: colors.fg,
    },
    starButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 5,
      paddingHorizontal: 3,
    },
    starSymbol: {
      fontSize: 15,
      lineHeight: 17,
      color: colors.muted,
    },
    starCount: {
      fontSize: 11.5,
      color: colors.muted,
    },
    srOnly: {
      display: 'none',
    },
  })
}

export default ExploreFeed
