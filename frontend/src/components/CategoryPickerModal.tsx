import { useEffect, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { searchTags } from '../api'
import Button from './Button'
import Dialog from './Dialog'
import { fontMono, useTheme } from '../theme'
import type { Tag } from '../types'

const MAX_FOLLOWED = 20

type Props = {
  visible: boolean
  onClose: () => void
  signedIn?: boolean
  onSignIn?: () => void
  followed: Tag[]
  onChange: (next: Tag[]) => void
  saving?: boolean
  error?: string | null
}

function CategoryPickerModal({
  visible,
  onClose,
  signedIn = false,
  onSignIn,
  followed,
  onChange,
  saving,
  error,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Tag[]>([])
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible || !signedIn) return
    const controller = new AbortController()
    setLoading(true)
    setSearchError(null)
    const timeout = setTimeout(() => {
      searchTags(query.trim(), controller.signal)
        .then((tags) => {
          if (!controller.signal.aborted) setResults(tags)
        })
        .catch((err) => {
          if (!controller.signal.aborted) {
            setSearchError(err instanceof Error ? err.message : 'Unable to search categories.')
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
  }, [query, signedIn, visible])

  const followedNames = new Set(followed.map((tag) => tag.name))
  const atLimit = followed.length >= MAX_FOLLOWED

  if (!signedIn) {
    return (
      <Dialog visible={visible} onClose={onClose} maxWidth={480} backdropLabel="Close categories">
        <View style={styles.content}>
          <View style={styles.headRow}>
            <Text style={styles.heading}>Follow categories</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close categories"
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={8}
            >
              <Text style={styles.closeButtonText}>×</Text>
            </Pressable>
          </View>
          <Text style={styles.subtitle}>
            Sign in to follow categories. Your followed categories are saved to your account and
            appear in the sidebar on every device.
          </Text>
          <View style={[styles.actions, styles.gateActions]}>
            <Button label="Sign in with GitHub" onPress={() => onSignIn?.()} />
          </View>
        </View>
      </Dialog>
    )
  }

  function toggle(tag: Tag) {
    if (followedNames.has(tag.name)) {
      onChange(followed.filter((item) => item.name !== tag.name))
      return
    }
    if (atLimit) return
    onChange([...followed, tag])
  }

  return (
    <Dialog visible={visible} onClose={onClose} maxWidth={540} backdropLabel="Close categories">
      <View style={styles.content}>
        <View style={styles.headRow}>
          <Text style={styles.heading}>Follow categories</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close categories"
            onPress={onClose}
            style={styles.closeButton}
            hitSlop={8}
          >
            <Text style={styles.closeButtonText}>×</Text>
          </Pressable>
        </View>
        <Text style={styles.subtitle}>
          Search the category library and follow the ones you want in your sidebar. Use
          &ldquo;All projects&rdquo; to browse everything.
        </Text>

        {followed.length > 0 && (
          <View style={styles.followedBlock}>
            <Text style={styles.label}>
              FOLLOWED ({followed.length}/{MAX_FOLLOWED})
            </Text>
            <View style={styles.chipRow}>
              {followed.map((tag) => (
                <View key={tag.name} style={styles.chip}>
                  <Text style={styles.chipText}>{tag.label}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Unfollow ${tag.label}`}
                    onPress={() => toggle(tag)}
                    hitSlop={8}
                  >
                    <Text style={styles.chipRemove}>×</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        )}

        <TextInput
          accessibilityLabel="Search categories"
          value={query}
          onChangeText={setQuery}
          placeholder="Search categories (e.g. React, machine learning)"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Text style={styles.hint}>
          {atLimit
            ? `You can follow up to ${MAX_FOLLOWED} categories. Unfollow one to add another.`
            : 'Category library is searchable — pick as many as you like.'}
        </Text>

        <View style={styles.results}>
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.resultsContent}
          >
            {loading && <Text style={styles.message}>Searching…</Text>}
            {searchError && <Text style={styles.error}>{searchError}</Text>}
            {!loading && !searchError && results.length === 0 && (
              <Text style={styles.message}>No matching categories.</Text>
            )}
            {!loading &&
              !searchError &&
              results.map((tag) => {
                const isFollowed = followedNames.has(tag.name)
                const disabled = !isFollowed && atLimit
                return (
                  <Pressable
                    key={tag.name}
                    accessibilityRole="button"
                    accessibilityLabel={`${tag.label}, ${tag.facet}${tag.description ? ` — ${tag.description}` : ''}`}
                    accessibilityState={{ selected: isFollowed, disabled }}
                    disabled={disabled}
                    onPress={() => toggle(tag)}
                    style={({ pressed }) => [
                      styles.option,
                      isFollowed && styles.optionFollowed,
                      pressed && !disabled && styles.optionPressed,
                      disabled && styles.optionDisabled,
                    ]}
                  >
                    <View style={styles.optionText}>
                      <Text style={styles.optionLabel}>{tag.label}</Text>
                      {tag.description ? (
                        <Text style={styles.optionDescription} numberOfLines={1}>
                          {tag.description}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.facet}>{tag.facet}</Text>
                    <Text style={[styles.optionAction, isFollowed && styles.optionActionActive]}>
                      {isFollowed ? 'Following' : 'Follow'}
                    </Text>
                  </Pressable>
                )
              })}
          </ScrollView>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.actions}>
          {saving ? <Text style={styles.hint}>Saving…</Text> : null}
          <Button label="Done" onPress={onClose} />
        </View>
      </View>
    </Dialog>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    content: {
      padding: 20,
      gap: 11,
      maxHeight: '100%',
    },
    headRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    heading: {
      fontSize: 20,
      fontWeight: '600',
      letterSpacing: -0.4,
      color: colors.fg,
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
    subtitle: {
      fontSize: 12.5,
      lineHeight: 19,
      color: colors.muted,
    },
    followedBlock: {
      gap: 6,
    },
    label: {
      fontFamily: fontMono,
      fontSize: 10,
      letterSpacing: 1,
      color: colors.muted,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 4,
      paddingVertical: 3,
      paddingHorizontal: 7,
    },
    chipText: {
      color: colors.fg,
      fontSize: 11.5,
    },
    chipRemove: {
      color: colors.muted,
      fontSize: 14,
      lineHeight: 15,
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
      maxHeight: 280,
    },
    resultsContent: {
      padding: 4,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: 5,
      paddingVertical: 8,
      paddingHorizontal: 8,
    },
    optionFollowed: {
      backgroundColor: colors.subtle,
    },
    optionPressed: {
      backgroundColor: colors.subtle,
    },
    optionDisabled: {
      opacity: 0.45,
    },
    optionText: {
      flex: 1,
      minWidth: 0,
    },
    optionLabel: {
      color: colors.fg,
      fontSize: 13,
    },
    optionDescription: {
      color: colors.muted,
      fontSize: 11,
      marginTop: 1,
    },
    facet: {
      fontFamily: fontMono,
      fontSize: 9.5,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      color: colors.muted,
    },
    optionAction: {
      fontSize: 11.5,
      fontWeight: '600',
      color: colors.muted,
      minWidth: 54,
      textAlign: 'right',
    },
    optionActionActive: {
      color: colors.fg,
    },
    message: {
      paddingVertical: 10,
      paddingHorizontal: 8,
      fontSize: 12.5,
      color: colors.muted,
    },
    error: {
      paddingHorizontal: 4,
      fontSize: 12.5,
      color: colors.danger,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 12,
      paddingTop: 2,
    },
    gateActions: {
      justifyContent: 'flex-start',
      paddingTop: 6,
    },
  })
}

export default CategoryPickerModal
