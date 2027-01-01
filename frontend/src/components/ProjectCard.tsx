import { useMemo } from 'react'
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Button from './Button'
import { activityLabels, githubStatsLabels } from '../activity'
import { recordProjectActivity } from '../api'
import { fontMono, useTheme } from '../theme'
import { webAttr } from '../web'
import type { Project } from '../types'

type Props = {
  project: Project
  onPress?: () => void
  onEdit?: () => void
  onDelete?: () => void
  deleting?: boolean
  showOwner?: boolean
}

function openLink(url: string) {
  void Linking.openURL(url).catch(() => {
    // Ignore failures opening external links.
  })
}

function ProjectCard({
  project,
  onPress,
  onEdit,
  onDelete,
  deleting = false,
  showOwner = false,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const owner = project.owner
  const ownerName = owner.displayName ?? owner.githubLogin
  const ownerInitial = ownerName.trim().charAt(0).toUpperCase() || '?'
  const hasActions = Boolean(onEdit || onDelete)
  const activity = activityLabels(project.activity)
  const githubStats = githubStatsLabels(project.githubStats)
  const cover = project.images[0] ?? null

  const content = (
    <>
      <View {...webAttr('cover')} style={styles.cover}>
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
            <Text style={styles.coverInitial}>{project.title.trim().charAt(0).toUpperCase()}</Text>
          </View>
        )}
      </View>

      <View style={styles.body}>
        <View style={styles.headRow}>
          <Text style={styles.title} numberOfLines={1}>
            {project.title}
          </Text>
        </View>

        {showOwner && (
          <View style={styles.ownerRow}>
            {owner.avatarUrl ? (
              <Image
                source={{ uri: owner.avatarUrl }}
                style={styles.ownerAvatar}
                accessibilityLabel={`${ownerName} avatar`}
              />
            ) : (
              <View style={styles.ownerAvatarPlaceholder}>
                <Text style={styles.ownerAvatarInitial}>{ownerInitial}</Text>
              </View>
            )}
            <Text style={styles.author} numberOfLines={1}>
              {ownerName}
            </Text>
            <Pressable
              accessibilityRole="link"
              onPress={() => openLink(owner.profileUrl)}
              hitSlop={8}
            >
              <Text style={styles.ownerLogin}>@{owner.githubLogin}</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.description} numberOfLines={3}>
          {project.description}
        </Text>

        <View style={styles.tagList}>
          {project.tags.map((tag) => (
            <View
              key={tag.name}
              style={styles.tag}
              accessibilityLabel={`${tag.label}${tag.description ? `: ${tag.description}` : ''}`}
            >
              <Text style={styles.tagText}>{tag.label}</Text>
            </View>
          ))}
        </View>

        <Text testID={`project-${project.id}-activity`} style={styles.metricText}>
          {activity.summary} · Measured on Elevate
        </Text>
        {githubStats && (
          <Text testID={`project-${project.id}-github-stats`} style={styles.metricText}>
            {githubStats.summary} · External (GitHub)
          </Text>
        )}
      </View>
    </>
  )

  return (
    <View {...webAttr('project')} style={styles.card}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View details for ${project.title}`}
          onPress={onPress}
          style={({ pressed }) => [styles.mainPress, pressed && styles.pressed]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.mainPress}>{content}</View>
      )}

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="link"
          onPress={() => {
            void recordProjectActivity(project.id, 'GITHUB_CLICK')
            openLink(project.githubUrl)
          }}
          hitSlop={8}
        >
          <Text {...webAttr('link')} style={styles.link}>
            GitHub repository ↗
          </Text>
        </Pressable>
        {hasActions && (
          <View style={styles.actions}>
            {onEdit && <Button label="Edit" variant="ghost" onPress={onEdit} disabled={deleting} />}
            {onDelete && (
              <Button
                label={deleting ? 'Deleting…' : 'Delete'}
                variant="ghostDanger"
                onPress={onDelete}
                disabled={deleting}
              />
            )}
          </View>
        )}
      </View>
    </View>
  )
}

function createStyles(colors: ReturnType<typeof useTheme>['colors']) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      overflow: 'hidden',
      minWidth: 0,
    },
    mainPress: {
      backgroundColor: 'transparent',
    },
    pressed: {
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
      opacity: 0.6,
    },
    body: {
      paddingTop: 12,
      paddingHorizontal: 13,
      paddingBottom: 8,
      gap: 4,
    },
    headRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      flexShrink: 1,
      fontSize: 15,
      fontWeight: '600',
      color: colors.fg,
    },
    ownerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 2,
    },
    ownerAvatar: {
      width: 18,
      height: 18,
      borderRadius: 9,
    },
    ownerAvatarPlaceholder: {
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: colors.subtle,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ownerAvatarInitial: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: '600',
    },
    author: {
      fontSize: 11,
      color: colors.muted,
      flexShrink: 1,
    },
    ownerLogin: {
      fontSize: 11,
      color: colors.muted,
    },
    description: {
      fontSize: 12.5,
      lineHeight: 19,
      color: colors.muted,
      marginTop: 5,
    },
    tagList: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 5,
      marginTop: 7,
    },
    tag: {
      backgroundColor: colors.subtle,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 4,
      paddingVertical: 2,
      paddingHorizontal: 6,
    },
    tagText: {
      fontFamily: fontMono,
      fontSize: 10,
      color: colors.muted,
    },
    metricText: {
      fontSize: 11,
      color: colors.muted,
      marginTop: 4,
    },
    footer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: 8,
      paddingHorizontal: 13,
      paddingBottom: 11,
    },
    link: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.fg,
      borderBottomWidth: 1,
      borderBottomColor: colors.lineStrong,
      paddingBottom: 1,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
    },
  })
}

export default ProjectCard
