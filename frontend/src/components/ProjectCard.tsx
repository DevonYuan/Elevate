import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import Button from './Button'
import { activityLabels, githubStatsLabels } from '../activity'
import { recordProjectActivity } from '../api'
import { colors } from '../theme'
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
  const githubUrl = project.githubUrl
  const owner = project.owner
  const ownerName = owner.displayName ?? owner.githubLogin
  const ownerInitial = ownerName.trim().charAt(0).toUpperCase() || '?'
  const hasActions = Boolean(onEdit || onDelete)
  const activity = activityLabels(project.activity)
  const githubStats = githubStatsLabels(project.githubStats)

  const body = (
    <>
      <Text style={styles.description}>{project.description}</Text>

      {project.images.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.imageRow}
        >
          {project.images.map((image, index) => (
            <Image
              key={image.id}
              source={{ uri: image.url }}
              style={styles.projectImage}
              accessibilityLabel={`Project image ${index + 1}`}
            />
          ))}
        </ScrollView>
      )}

      <View style={styles.tagList}>
        {project.tags.map((tag) => (
          <View
            key={tag.name}
            style={styles.tag}
            accessibilityLabel={`${tag.label}${tag.description ? `: ${tag.description}` : ''}`}
          >
            <Text style={styles.tagText}>#{tag.label}</Text>
          </View>
        ))}
      </View>

      <Text testID={`project-${project.id}-activity`} style={styles.activityText}>
        {activity.summary} · Measured on Elevate
      </Text>
      {githubStats && (
        <Text testID={`project-${project.id}-github-stats`} style={styles.activityText}>
          {githubStats.summary} · External (GitHub)
        </Text>
      )}
    </>
  )

  return (
    <View style={styles.card}>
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
          <View style={styles.ownerText}>
            <Text style={styles.ownerName} numberOfLines={1}>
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
        </View>
      )}

      <View style={styles.cardHead}>
        {onPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View details for ${project.title}`}
            onPress={onPress}
            style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}
          >
            <Text style={styles.title}>{project.title}</Text>
          </Pressable>
        ) : (
          <Text style={styles.title}>{project.title}</Text>
        )}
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

      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View details for ${project.title}`}
          onPress={onPress}
          style={({ pressed }) => [styles.contentButton, pressed && styles.pressed]}
        >
          {body}
        </Pressable>
      ) : (
        body
      )}

      <View style={styles.links}>
        <Pressable
          accessibilityRole="link"
          onPress={() => {
            void recordProjectActivity(project.id, 'GITHUB_CLICK')
            openLink(githubUrl)
          }}
          hitSlop={8}
        >
          <Text style={styles.link}>GitHub repository ↗</Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    paddingVertical: 20,
    paddingHorizontal: 22,
    gap: 12,
  },
  titleButton: {
    flex: 1,
    alignItems: 'flex-start',
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  contentButton: {
    gap: 12,
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  pressed: {
    opacity: 0.9,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ownerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  ownerAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.chipBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    color: colors.chipText,
    fontSize: 13,
    fontWeight: '600',
  },
  ownerText: {
    flexShrink: 1,
  },
  ownerName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  ownerLogin: {
    color: colors.muted,
    fontSize: 12.5,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  title: {
    flexShrink: 1,
    fontSize: 17.6,
    fontWeight: '600',
    color: colors.text,
    textAlign: 'left',
  },
  actions: {
    flexDirection: 'row',
    gap: 4,
    flexShrink: 0,
  },
  description: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
  },
  imageRow: {
    gap: 8,
  },
  projectImage: {
    width: 220,
    height: 140,
    borderRadius: 8,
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
    paddingVertical: 2,
    paddingHorizontal: 9,
  },
  tagText: {
    color: colors.chipText,
    fontSize: 12.5,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  link: {
    color: colors.accent,
    fontSize: 14.4,
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
  activityText: {
    color: colors.muted,
    fontSize: 12.5,
  },
})

export default ProjectCard
