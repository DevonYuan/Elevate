import { useEffect } from 'react'
import {
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BlurView } from 'expo-blur'
import { colors } from '../theme'
import type { Project } from '../types'

type Props = {
  project: Project | null
  onClose: () => void
}

function openLink(url: string) {
  void Linking.openURL(url).catch(() => {
    // Ignore failures opening external links.
  })
}

function ProjectDetailModal({ project, onClose }: Props) {
  useEffect(() => {
    if (!project || Platform.OS !== 'web' || typeof window === 'undefined') return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [project, onClose])

  const ownerName = project ? (project.owner.displayName ?? project.owner.githubLogin) : ''
  const ownerInitial = ownerName.trim().charAt(0).toUpperCase() || '?'

  return (
    <Modal
      visible={project != null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close project details"
        />
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']} pointerEvents="box-none">
          {project && (
            <View style={styles.panel} accessibilityViewIsModal>
              <View style={styles.panelHeader}>
                <Text style={styles.panelLabel}>Project</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close project details"
                  onPress={onClose}
                  style={styles.closeButton}
                  hitSlop={8}
                >
                  <Text style={styles.closeButtonText}>×</Text>
                </Pressable>
              </View>

              <ScrollView
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.ownerRow}>
                  {project.owner.avatarUrl ? (
                    <Image
                      source={{ uri: project.owner.avatarUrl }}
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
                      onPress={() => openLink(project.owner.profileUrl)}
                      hitSlop={8}
                    >
                      <Text style={styles.ownerLogin}>@{project.owner.githubLogin}</Text>
                    </Pressable>
                  </View>
                </View>

                <Text style={styles.title}>{project.title}</Text>
                <Text style={styles.description}>{project.description}</Text>

                {project.images.length > 0 && (
                  <View style={styles.imageList}>
                    {project.images.map((image, index) => (
                      <Image
                        key={image.id}
                        source={{ uri: image.url }}
                        style={styles.image}
                        resizeMode="cover"
                        accessibilityLabel={`Project image ${index + 1}`}
                      />
                    ))}
                  </View>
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

                <View style={styles.links}>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => openLink(project.githubUrl)}
                    hitSlop={8}
                  >
                    <Text style={styles.link}>GitHub repository ↗</Text>
                  </Pressable>
                </View>
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  safeArea: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  panel: {
    width: '100%',
    maxWidth: 780,
    maxHeight: '100%',
    backgroundColor: colors.background,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  panelLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.subtleBackground,
  },
  closeButtonText: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: '600',
  },
  content: {
    padding: 24,
    gap: 16,
  },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  ownerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  ownerAvatarPlaceholder: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.chipBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ownerAvatarInitial: {
    color: colors.chipText,
    fontSize: 16,
    fontWeight: '600',
  },
  ownerText: {
    flexShrink: 1,
  },
  ownerName: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  ownerLogin: {
    color: colors.muted,
    fontSize: 13,
  },
  title: {
    color: colors.text,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  description: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 24,
  },
  imageList: {
    gap: 12,
  },
  image: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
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
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  tagText: {
    color: colors.chipText,
    fontSize: 13,
  },
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    paddingTop: 4,
  },
  link: {
    color: colors.accent,
    fontSize: 15,
    borderBottomWidth: 1,
    borderBottomColor: colors.linkUnderline,
  },
})

export default ProjectDetailModal
