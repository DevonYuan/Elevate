import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native'
import Button from './Button'
import SpotlightCard from './reactbits/SpotlightCard'
import { activityLabels, githubStatsLabels } from '../activity'
import { recordProjectActivity } from '../api'
import { colors, fonts } from '../theme'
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

function plural(count: number, singular: string) {
  return count === 1 ? singular : `${singular}s`
}

function StatGroup({
  label,
  cells,
  accessibilityLabel,
}: {
  label: string
  cells: { value: number; label: string }[]
  accessibilityLabel: string
}) {
  return (
    <View style={styles.statGroup} accessibilityLabel={accessibilityLabel}>
      <Text style={styles.statGroupLabel}>{label}</Text>
      <View style={styles.statRow}>
        {cells.map((cell) => (
          <View key={cell.label} style={styles.statCell}>
            <Text style={styles.statValue}>{cell.value}</Text>
            <Text style={styles.statCaption}>{cell.label}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

function ProjectCard({
  project,
  onPress,
  onEdit,
  onDelete,
  deleting = false,
  showOwner = false,
}: Props) {
  const { width } = useWindowDimensions()
  const wide = width >= 820
  const githubUrl = project.githubUrl
  const owner = project.owner
  const ownerName = owner.displayName ?? owner.githubLogin
  const ownerInitial = ownerName.trim().charAt(0).toUpperCase() || '?'
  const hasActions = Boolean(onEdit || onDelete)
  const activity = activityLabels(project.activity)
  const githubStats = githubStatsLabels(project.githubStats)
  const visits = project.activity.visits
  const githubClicks = project.activity.githubClicks
  const [leadImage, ...extraImages] = project.images
  const titleSize = wide ? 46 : 32

  const titleNode = onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View details for ${project.title}`}
      onPress={onPress}
      style={({ pressed }) => [styles.titleButton, pressed && styles.pressed]}
    >
      <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.02 }]}>
        {project.title}
      </Text>
    </Pressable>
  ) : (
    <Text style={[styles.title, { fontSize: titleSize, lineHeight: titleSize * 1.02 }]}>
      {project.title}
    </Text>
  )

  const infoBody = (
    <>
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

      <View style={styles.titleRow}>
        {titleNode}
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

      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={onPress ? `View details for ${project.title}` : undefined}
        onPress={onPress}
        disabled={!onPress}
        style={({ pressed }) => [styles.copyBlock, pressed && onPress && styles.pressed]}
      >
        <Text style={styles.description}>{project.description}</Text>

        {project.tags.length > 0 && (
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
        )}
      </Pressable>

      <View style={styles.stats}>
        <StatGroup
          label="Measured on Elevate"
          accessibilityLabel={`${activity.summary} · Measured on Elevate`}
          cells={[
            { value: visits, label: plural(visits, 'visit') },
            { value: githubClicks, label: 'GitHub clicks' },
          ]}
        />
        {project.githubStats && githubStats && (
          <StatGroup
            label="External (GitHub)"
            accessibilityLabel={`${githubStats.summary} · External (GitHub)`}
            cells={[
              { value: project.githubStats.stars, label: plural(project.githubStats.stars, 'star') },
              { value: project.githubStats.forks, label: plural(project.githubStats.forks, 'fork') },
              {
                value: project.githubStats.watchers,
                label: plural(project.githubStats.watchers, 'watcher'),
              },
            ]}
          />
        )}
      </View>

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
    </>
  )

  const mediaNode = leadImage ? (
    <View style={[styles.media, wide ? styles.mediaWide : styles.mediaStacked]}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View details for ${project.title}`}
          onPress={onPress}
          style={({ pressed }) => [styles.mediaButton, pressed && styles.pressed]}
        >
          <Image
            source={{ uri: leadImage.url }}
            style={styles.leadImage}
            resizeMode="cover"
            accessibilityLabel={`${project.title} screenshot`}
          />
        </Pressable>
      ) : (
        <Image
          source={{ uri: leadImage.url }}
          style={styles.leadImage}
          resizeMode="cover"
          accessibilityLabel={`${project.title} screenshot`}
        />
      )}

      {extraImages.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbRow}
        >
          {extraImages.map((image, index) => (
            <Pressable
              key={image.id}
              accessibilityRole={onPress ? 'button' : undefined}
              accessibilityLabel={onPress ? `View details for ${project.title}` : undefined}
              onPress={onPress}
              disabled={!onPress}
            >
              <Image
                source={{ uri: image.url }}
                style={styles.thumb}
                accessibilityLabel={`Project image ${index + 2}`}
              />
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  ) : null

  return (
    <SpotlightCard style={[styles.card, wide ? styles.cardWide : styles.cardStacked]}>
      {mediaNode}
      <View style={[styles.info, wide ? styles.infoWide : styles.infoStacked]}>{infoBody}</View>
    </SpotlightCard>
  )
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    backgroundColor: colors.card,
    padding: 22,
  },
  cardWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 32,
    padding: 24,
  },
  cardStacked: {
    flexDirection: 'column',
    gap: 18,
    padding: 18,
  },
  media: {
    minWidth: 0,
  },
  mediaWide: {
    flex: 1.18,
  },
  mediaStacked: {
    width: '100%',
  },
  mediaButton: {
    width: '100%',
  },
  leadImage: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.subtleBackground,
  },
  thumbRow: {
    gap: 8,
    paddingTop: 8,
  },
  thumb: {
    width: 104,
    height: 66,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.subtleBackground,
  },
  info: {
    minWidth: 0,
  },
  infoWide: {
    flex: 1,
    gap: 14,
  },
  infoStacked: {
    gap: 12,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  ownerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  ownerAvatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    color: colors.onAccent,
    fontFamily: fonts.sans,
    fontSize: 16,
    fontWeight: '600',
  },
  ownerText: {
    flexShrink: 1,
  },
  ownerName: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    fontWeight: '600',
  },
  ownerLogin: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 13,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleButton: {
    flex: 1,
    alignItems: 'flex-start',
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  title: {
    flexShrink: 1,
    fontFamily: fonts.serif,
    fontWeight: '400',
    letterSpacing: -1,
    color: colors.ink,
    textAlign: 'left',
  },
  actions: {
    flexDirection: 'row',
    gap: 2,
    flexShrink: 0,
  },
  copyBlock: {
    gap: 12,
    backgroundColor: 'transparent',
    borderWidth: 0,
    padding: 0,
  },
  pressed: {
    opacity: 0.86,
  },
  description: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 24,
  },
  tagList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tag: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  tagText: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 13,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 20,
  },
  statGroup: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 168,
  },
  statGroupLabel: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  statRow: {
    flexDirection: 'row',
  },
  statCell: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderLeftWidth: 1,
    borderLeftColor: colors.line,
  },
  statValue: {
    color: colors.ink,
    fontFamily: fonts.serif,
    fontSize: 32,
    lineHeight: 34,
  },
  statCaption: {
    color: colors.muted,
    fontFamily: fonts.sans,
    fontSize: 12,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    paddingTop: 2,
  },
  link: {
    color: colors.ink,
    fontFamily: fonts.sans,
    fontSize: 14,
    fontWeight: '500',
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
})

export default ProjectCard
