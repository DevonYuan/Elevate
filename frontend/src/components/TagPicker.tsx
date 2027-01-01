import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { searchTags } from '../api'
import { useTheme } from '../theme'
import type { Tag } from '../types'

type Props = {
  selected: Tag[]
  onChange: (tags: Tag[]) => void
  max?: number
  placeholder?: string
  hint?: string
}

function TagPicker({
  selected,
  onChange,
  max = 5,
  placeholder = 'Search predefined tags (e.g. React, Python, machine learning)',
  hint,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Tag[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      const trimmed = query.trim()
      if (!trimmed) {
        setResults([])
        setLoading(false)
        setError(null)
        return
      }
      setLoading(true)
      setError(null)
      searchTags(trimmed, controller.signal)
        .then((tags) => {
          if (!controller.signal.aborted) setResults(tags)
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : 'Unable to search tags.')
            setResults([])
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, 200)

    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [query])

  const selectedNames = new Set(selected.map((tag) => tag.name))
  const available = results.filter((tag) => !selectedNames.has(tag.name))
  const atLimit = selected.length >= max

  function addTag(tag: Tag) {
    if (atLimit || selectedNames.has(tag.name)) return
    onChange([...selected, tag])
    setQuery('')
  }

  function removeTag(name: string) {
    onChange(selected.filter((tag) => tag.name !== name))
  }

  const showResults = query.trim().length > 0

  return (
    <View style={styles.picker}>
      {selected.length > 0 && (
        <View style={styles.selectedRow}>
          {selected.map((tag) => (
            <View key={tag.name} style={styles.tag}>
              <Text style={styles.tagText}>{tag.label}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${tag.label}`}
                onPress={() => removeTag(tag.name)}
                hitSlop={8}
              >
                <Text style={styles.tagRemove}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      <TextInput
        accessibilityLabel={placeholder}
        value={query}
        onChangeText={setQuery}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.input}
      />
      <Text style={styles.hint}>
        {hint ?? `${selected.length}/${max} selected — pick tags from the predefined taxonomy library`}
      </Text>

      {showResults && (
        <View style={styles.results}>
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.resultsContent}
          >
            {loading && <Text style={styles.message}>Searching…</Text>}
            {error && <Text style={styles.error}>{error}</Text>}
            {!loading && !error && available.length === 0 && (
              <Text style={styles.message}>No matching tags.</Text>
            )}
            {!loading &&
              !error &&
              available.map((tag) => (
                <Pressable
                  key={tag.name}
                  accessibilityRole="button"
                  accessibilityLabel={`${tag.label}, ${tag.facet}${tag.description ? ` — ${tag.description}` : ''}`}
                  accessibilityState={{ disabled: atLimit }}
                  disabled={atLimit}
                  onPress={() => addTag(tag)}
                  style={({ pressed }) => [
                    styles.option,
                    pressed && !atLimit && styles.optionPressed,
                    atLimit && styles.optionDisabled,
                  ]}
                >
                  <Text style={styles.optionLabel}>{tag.label}</Text>
                  <Text style={styles.facet}>{tag.facet}</Text>
                </Pressable>
              ))}
          </ScrollView>
        </View>
      )}
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    picker: {
      gap: 6,
    },
    selectedRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 4,
      paddingVertical: 2,
      paddingHorizontal: 7,
    },
    tagText: {
      color: colors.muted,
      fontSize: 11.5,
    },
    tagRemove: {
      color: colors.muted,
      fontSize: 14,
      lineHeight: 16,
    },
    input: {
      borderWidth: 1,
      borderColor: colors.lineStrong,
      borderRadius: 6,
      paddingVertical: 8,
      paddingHorizontal: 9,
      backgroundColor: colors.bg,
      color: colors.fg,
      fontSize: 13,
    },
    hint: {
      fontSize: 11.5,
      color: colors.muted,
    },
    results: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 6,
      backgroundColor: colors.surface,
      maxHeight: 220,
    },
    resultsContent: {
      padding: 4,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 16,
      borderRadius: 5,
      paddingVertical: 7,
      paddingHorizontal: 8,
    },
    optionPressed: {
      backgroundColor: colors.subtle,
    },
    optionDisabled: {
      opacity: 0.5,
    },
    optionLabel: {
      flexShrink: 1,
      color: colors.fg,
      fontSize: 13,
    },
    facet: {
      color: colors.muted,
      fontSize: 10,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    message: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      fontSize: 12.5,
      color: colors.muted,
    },
    error: {
      paddingVertical: 8,
      paddingHorizontal: 10,
      fontSize: 13,
      color: colors.danger,
    },
  })
}

export default TagPicker
