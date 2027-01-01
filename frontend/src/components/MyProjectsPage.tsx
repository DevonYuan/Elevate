import { useMemo, useState } from 'react'
import { StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native'
import Button from './Button'
import ProjectCard from './ProjectCard'
import { useTheme } from '../theme'
import { webAttr } from '../web'
import type { Project, UserProfile } from '../types'

type Props = {
  signedIn: boolean
  profile: UserProfile | null
  profileError: string | null
  actionError: string | null
  query: string
  canCreate: boolean
  deletingId: string | null
  showPostButton: boolean
  onPostProject: () => void
  onOpenProject: (project: Project) => void
  onEditProject: (project: Project) => void
  onDeleteProject: (id: string) => void
  onSignIn: () => void
}

function MyProjectsPage({
  signedIn,
  profile,
  profileError,
  actionError,
  query,
  canCreate,
  deletingId,
  showPostButton,
  onPostProject,
  onOpenProject,
  onEditProject,
  onDeleteProject,
  onSignIn,
}: Props) {
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { width: windowWidth } = useWindowDimensions()
  const [listWidth, setListWidth] = useState(0)

  function handleLayout(event: LayoutChangeEvent) {
    setListWidth(event.nativeEvent.layout.width)
  }

  if (!signedIn) {
    return (
      <View style={styles.container}>
        <View style={styles.headingRow}>
          <Text {...webAttr('page-heading')} style={styles.heading} accessibilityRole="header">
            My projects<Text style={styles.headingDot}>.</Text>
          </Text>
        </View>
        <View style={styles.gate}>
          <Text style={styles.gateTitle}>Sign in to manage your projects</Text>
          <Text style={styles.gateCopy}>
            Share what you build, track its GitHub stars, and measure the traffic it receives.
          </Text>
          <Button label="Sign in with GitHub" onPress={onSignIn} />
        </View>
      </View>
    )
  }

  const projects = profile?.projects ?? []
  const trimmedQuery = query.trim().toLowerCase()
  const visibleProjects = trimmedQuery
    ? projects.filter((project) =>
        [project.title, project.description, project.owner.githubLogin, project.owner.displayName ?? '', ...project.tags.map((tag) => tag.label)]
          .join(' ')
          .toLowerCase()
          .includes(trimmedQuery),
      )
    : projects

  const columns = windowWidth >= 1400 ? 3 : windowWidth >= 760 ? 2 : 1
  const gap = 13
  const cardWidth =
    listWidth > 0 ? Math.max(220, Math.floor((listWidth - gap * (columns - 1)) / columns)) : 300

  return (
    <View style={styles.container}>
      <View style={[styles.headingRow, styles.headingRowWithSubtitle]}>
        <Text {...webAttr('page-heading')} style={styles.heading} accessibilityRole="header">
          My projects<Text style={styles.headingDot}>.</Text>
        </Text>
        {showPostButton && <Button label="Post project" onPress={onPostProject} />}
      </View>
      <Text style={styles.subtitle}>
        Share something you built and let the community find it.
      </Text>

      {profileError && <Text style={styles.error}>{profileError}</Text>}
      {actionError && <Text style={styles.error}>{actionError}</Text>}
      {!profile && !profileError && <Text style={styles.muted}>Loading your profile…</Text>}

      {profile && (
        <>
          {projects.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>You haven&apos;t shared any projects yet.</Text>
              <Text style={styles.muted}>Add your GitHub repo so others can discover it.</Text>
            </View>
          )}

          {projects.length > 0 && visibleProjects.length === 0 && (
            <Text style={styles.muted}>No projects match your search.</Text>
          )}

          {visibleProjects.length > 0 && (
            <View style={styles.grid} onLayout={handleLayout}>
              {visibleProjects.map((project) => (
                <View key={project.id} style={{ width: cardWidth }}>
                  <ProjectCard
                    project={project}
                    showOwner
                    onPress={() => onOpenProject(project)}
                    deleting={deletingId === project.id}
                    onEdit={() => onEditProject(project)}
                    onDelete={() => onDeleteProject(project.id)}
                  />
                </View>
              ))}
            </View>
          )}

          {!canCreate && (
            <Text style={styles.limitNote}>
              Free accounts can share 1 project. Premium accounts will be able to share more soon.
            </Text>
          )}
        </>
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
      gap: 12,
      // 19px matches the shared page heading spacing on Discover and Insights.
      marginBottom: 19,
    },
    headingRowWithSubtitle: {
      marginBottom: 6,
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
    subtitle: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.muted,
      marginBottom: 18,
    },
    gate: {
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      backgroundColor: colors.surface,
      padding: 24,
      gap: 10,
      alignItems: 'flex-start',
      maxWidth: 480,
    },
    gateTitle: {
      fontSize: 17,
      fontWeight: '600',
      color: colors.fg,
    },
    gateCopy: {
      fontSize: 13,
      lineHeight: 20,
      color: colors.muted,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 13,
    },
    emptyState: {
      paddingVertical: 32,
      paddingHorizontal: 24,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.line,
      borderRadius: 8,
      alignItems: 'center',
      gap: 4,
      marginBottom: 12,
    },
    emptyText: {
      color: colors.fg,
      fontSize: 14,
      textAlign: 'center',
    },
    muted: {
      color: colors.muted,
      fontSize: 12.5,
    },
    error: {
      color: colors.danger,
      fontSize: 13,
      marginBottom: 8,
    },
    limitNote: {
      color: colors.muted,
      fontSize: 12.5,
      marginTop: 12,
    },
  })
}

export default MyProjectsPage
