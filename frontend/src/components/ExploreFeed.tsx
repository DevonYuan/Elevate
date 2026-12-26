import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { searchProjects } from '../api'
import Button from './Button'
import ProjectCard from './ProjectCard'
import TagPicker from './TagPicker'
import { colors } from '../theme'
import type { Project, Tag } from '../types'

const PAGE_SIZE = 10

type Props = {
  onSelectProject?: (project: Project) => void
}

function ExploreFeed({ onSelectProject }: Props) {
  const [query, setQuery] = useState('')
  const [selectedTags, setSelectedTags] = useState<Tag[]>([])
  const [items, setItems] = useState<Project[]>([])
  const [page, setPage] = useState(0)
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const requestVersion = useRef(0)

  const tagNames = useMemo(() => selectedTags.map((tag) => tag.name), [selectedTags])
  const hasFilters = query.trim().length > 0 || selectedTags.length > 0

  useEffect(() => {
    const controller = new AbortController()
    const version = ++requestVersion.current
    const timeout = setTimeout(() => {
      setLoading(true)
      setError(null)
      searchProjects({ q: query, tags: tagNames, page: 0, size: PAGE_SIZE }, controller.signal)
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
          setHasMore(false)
        })
        .finally(() => {
          if (!controller.signal.aborted && requestVersion.current === version) setLoading(false)
        })
    }, 250)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [query, tagNames, reloadKey])

  async function handleLoadMore() {
    if (loadingMore || !hasMore) return
    const version = requestVersion.current
    setLoadingMore(true)
    setError(null)
    try {
      const feed = await searchProjects({
        q: query,
        tags: tagNames,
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

  function clearFilters() {
    setQuery('')
    setSelectedTags([])
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.heading}>Explore projects</Text>
        <Text style={styles.subtitle}>
          Search by project, description, owner, or optionally filter by tags.
        </Text>
      </View>

      <TextInput
        accessibilityLabel="Search projects"
        value={query}
        onChangeText={setQuery}
        placeholder="Search projects…"
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />

      <TagPicker
        selected={selectedTags}
        onChange={setSelectedTags}
        placeholder="Filter by tags (optional — e.g. React, Python, machine learning)"
        hint={
          selectedTags.length > 0
            ? `${selectedTags.length} selected — projects must match every selected tag`
            : 'Tags are optional — no tag filter is applied'
        }
      />

      {hasFilters && <Button label="Clear filters" variant="secondary" onPress={clearFilters} />}

      {!loading && !error && (
        <Text style={styles.count}>
          {total === 0 ? 'No matching projects' : `${total} project${total === 1 ? '' : 's'}`}
        </Text>
      )}

      {loading && <Text style={styles.message}>Loading projects…</Text>}

      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{error}</Text>
          <Button
            label="Try again"
            variant="secondary"
            onPress={() => setReloadKey((key) => key + 1)}
          />
        </View>
      )}

      {!loading && !error && items.length === 0 && (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>
            {hasFilters ? 'No projects match these filters yet.' : 'No projects have been shared yet.'}
          </Text>
          {hasFilters && (
            <Text style={styles.emptySubtext}>
              Try a different search or remove a tag filter.
            </Text>
          )}
        </View>
      )}

      {!loading && items.length > 0 && (
        <View style={styles.list}>
          {items.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              showOwner
              onPress={onSelectProject ? () => onSelectProject(project) : undefined}
            />
          ))}
        </View>
      )}

      {!loading && hasMore && (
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

const styles = StyleSheet.create({
  container: {
    gap: 16,
  },
  header: {
    gap: 4,
  },
  heading: {
    fontSize: 21.6,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: colors.text,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13.6,
    lineHeight: 20,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 15,
  },
  count: {
    color: colors.muted,
    fontSize: 13.6,
  },
  message: {
    color: colors.muted,
    fontSize: 14,
  },
  errorBox: {
    gap: 8,
  },
  error: {
    color: colors.danger,
    fontSize: 14.4,
  },
  emptyState: {
    paddingVertical: 32,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: 12,
    alignItems: 'center',
    gap: 4,
  },
  emptyText: {
    color: colors.text,
    fontSize: 15,
    textAlign: 'center',
  },
  emptySubtext: {
    color: colors.muted,
    fontSize: 13.6,
    textAlign: 'center',
  },
  list: {
    gap: 16,
  },
  loadMore: {
    alignSelf: 'center',
  },
})

export default ExploreFeed
