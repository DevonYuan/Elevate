import { Linking, Pressable, StyleSheet, Text, View } from 'react-native'
import Button from './Button'
import { colors } from '../theme'
import type { Project } from '../types'

type Props = {
  project: Project
  onEdit: () => void
  onDelete: () => void
  deleting?: boolean
}

function openLink(url: string) {
  void Linking.openURL(url).catch(() => {
    // Ignore failures opening external links.
  })
}

function ProjectCard({ project, onEdit, onDelete, deleting = false }: Props) {
  const githubUrl = project.githubUrl
  const instagramUrl = project.instagramUrl

  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <Text style={styles.title}>{project.title}</Text>
        <View style={styles.actions}>
          <Button label="Edit" variant="ghost" onPress={onEdit} disabled={deleting} />
          <Button
            label={deleting ? 'Deleting…' : 'Delete'}
            variant="ghostDanger"
            onPress={onDelete}
            disabled={deleting}
          />
        </View>
      </View>

      <Text style={styles.description}>{project.description}</Text>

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

      {(githubUrl || instagramUrl) && (
        <View style={styles.links}>
          {githubUrl && (
            <Pressable
              accessibilityRole="link"
              onPress={() => openLink(githubUrl)}
              hitSlop={8}
            >
              <Text style={styles.link}>GitHub repository ↗</Text>
            </Pressable>
          )}
          {instagramUrl && (
            <Pressable
              accessibilityRole="link"
              onPress={() => openLink(instagramUrl)}
              hitSlop={8}
            >
              <Text style={styles.link}>Instagram post ↗</Text>
            </Pressable>
          )}
        </View>
      )}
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
  cardHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 16,
  },
  title: {
    flex: 1,
    fontSize: 17.6,
    fontWeight: '600',
    color: colors.text,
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
})

export default ProjectCard
